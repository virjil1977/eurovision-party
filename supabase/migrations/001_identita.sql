-- Persone, edizioni e ingresso con PIN e uno dei due codici: quello della festa o quello per chi è da casa.
-- Errori delle funzioni della regia: non_autorizzato, dati_non_validi, anno_gia_presente,
-- altra_serata_in_corso, edizione_conclusa, nome_gia_presente, gioco_escluso.

create schema private;

-- Tabelle ---------------------------------------------------------------

create table public.persone (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  cognome text not null,
  chiave text not null unique,
  foto text
);

create table public.edizioni (
  id uuid primary key default gen_random_uuid(),
  anno int not null check (anno between 2000 and 2100),
  prova boolean not null default false,
  stato text not null default 'preparazione' check (stato in ('preparazione', 'in_corso', 'conclusa')),
  top5_aperta boolean not null default false,
  piatti_aperta boolean not null default false,
  top5_esclusa boolean not null default false,
  -- Il gioco dell'anno si aggiunge, non si toglie: lo riammette escludi_gioco().
  piatti_esclusa boolean not null default true,
  foto_aperte boolean not null default true,
  punti_piatto int not null default 4 check (punti_piatto between 1 and 100),
  in_rivelazione text check (in_rivelazione in ('top5', 'piatti', 'finale')),
  piatti_svelati boolean not null default false,
  nome_gioco2 text not null default 'Ingrediente misterioso'
);
create unique index edizioni_una_in_corso on public.edizioni (stato) where stato = 'in_corso';
create unique index edizioni_anno_unico on public.edizioni (anno) where not prova;

create table public.edizioni_segreti (
  edizione uuid primary key references public.edizioni on delete cascade,
  -- codice: il QR esposto alla festa, fa entrare come presente. codice_casa: il link inviato, da casa.
  codice text not null unique,
  codice_casa text not null unique,
  check (codice <> codice_casa)
);

create table public.partecipazioni (
  edizione uuid not null references public.edizioni on delete cascade,
  persona uuid not null references public.persone on delete cascade,
  top5_chiuso boolean not null default false,
  piatti_chiuso boolean not null default false,
  presente boolean not null,
  primary key (edizione, persona)
);
create index partecipazioni_persona on public.partecipazioni (persona);

create table private.host (
  uid uuid primary key references auth.users on delete cascade
);

create table private.persone_pin (
  persona uuid primary key references public.persone on delete cascade,
  impronta text not null,
  tentativi int not null default 0,
  bloccato_fino timestamptz
);

create table private.dispositivi (
  uid uuid primary key references auth.users on delete cascade,
  persona uuid not null references public.persone on delete cascade
);
create index dispositivi_persona on private.dispositivi (persona);

-- Funzioni interne ------------------------------------------------------

create function private.pulisci(p_testo text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(p_testo, '[\s\u00a0]+', ' ', 'g'))
$$;

create function private.chiave_nome(nome text, cognome text) returns text
language sql immutable set search_path = '' as $$
  -- Prima si tolgono gli accenti, poi lower(): così non dipende dalla lingua del database.
  -- Gli apostrofi tipografici valgono come quello dritto: dipende dalla tastiera del telefono.
  select private.pulisci(lower(translate(
    regexp_replace(normalize(nome || ' ' || cognome, nfd), '[\u0300-\u036f]', '', 'g'),
    '’‘ʼ`´′', '''''''''''''')))
$$;

create function private.nome_valido(p_nome text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(private.chiave_nome(p_nome, '') <> '' and length(p_nome) <= 60, false)
$$;

create function private.genera_codice() returns text
language sql volatile set search_path = '' as $$
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', get_byte(b, i) % 31 + 1, 1), '')
    from (select extensions.gen_random_bytes(8) as b) casuali, generate_series(0, 7) i
$$;

-- Due codici nuovi, diversi fra loro e da ogni codice esistente dei due tipi: entra() deve sapere
-- senza dubbi quale edizione è e se chi entra è presente o da casa.
create function private.genera_codici(out codice text, out codice_casa text)
language plpgsql volatile set search_path = '' as $$
begin
  loop
    codice := private.genera_codice();
    codice_casa := private.genera_codice();
    exit when codice <> codice_casa and not exists (
      select 1 from public.edizioni_segreti s
       where s.codice in (genera_codici.codice, genera_codici.codice_casa)
          or s.codice_casa in (genera_codici.codice, genera_codici.codice_casa));
  end loop;
end $$;

create function private.sono_host() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.host where uid = (select auth.uid()))
$$;

create function private.mia_persona() returns uuid
language sql stable security definer set search_path = '' as $$
  select persona from private.dispositivi where uid = (select auth.uid())
$$;

create function private.partecipo(edizione uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.partecipazioni p
     where p.edizione = partecipo.edizione and p.persona = private.mia_persona())
$$;

create function private.stessa_edizione(p_persona uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.partecipazioni mia
      join public.partecipazioni sua using (edizione)
     where mia.persona = private.mia_persona() and sua.persona = p_persona)
$$;

create function private.esigi_host() returns void
language plpgsql stable set search_path = '' as $$
begin
  if not private.sono_host() then raise exception 'non_autorizzato'; end if;
end $$;

-- Blocca la riga dell'edizione e la restituisce, se si può ancora cambiare.
create function private.edizione_da_cambiare(p_edizione uuid) returns public.edizioni
language plpgsql set search_path = '' as $$
declare
  v public.edizioni;
begin
  select * into v from public.edizioni where id = p_edizione for update;
  if not found then raise exception 'dati_non_validi'; end if;
  if v.stato = 'conclusa' then raise exception 'edizione_conclusa'; end if;
  return v;
end $$;

-- Vero finché chi era entrato da casa può diventare presente con il codice della festa.
create function private.presenza_modificabile(p_edizione uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.edizioni where id = p_edizione and stato = 'in_corso')
$$;

-- Ingresso --------------------------------------------------------------

create function public.entra(p_codice text, p_nome text, p_cognome text, p_pin text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_chiave text := private.chiave_nome(p_nome, p_cognome);
  v_id uuid;
  v_presente boolean;
  v_edizione public.edizioni;
  v_persona uuid;
  v_pin private.persone_pin;
  v_esito text;
begin
  -- Quale dei due codici è si legge insieme all'edizione: la regia può rigenerarli in questo istante.
  select s.edizione, s.codice = upper(btrim(p_codice)) into v_id, v_presente
    from public.edizioni_segreti s
   where upper(btrim(p_codice)) in (s.codice, s.codice_casa);
  -- Il blocco sull'edizione evita che si concluda mentre qualcuno sta entrando.
  select * into v_edizione from public.edizioni where id = v_id for share;

  if not found then
    v_esito := 'codice_errato';
  elsif not (private.nome_valido(p_nome) and private.nome_valido(p_cognome))
     or p_pin !~ '^[0-9]{4}$' then
    v_esito := 'dati_non_validi';
  elsif v_edizione.stato = 'preparazione' then
    v_esito := 'serata_chiusa';
  else
    if v_edizione.stato = 'in_corso' and p_pin is not null then
      insert into public.persone (nome, cognome, chiave)
      values (private.pulisci(p_nome), private.pulisci(p_cognome), v_chiave)
      on conflict (chiave) do nothing;
    end if;

    -- Un tentativo alla volta per persona: senza blocco, molte richieste insieme
    -- leggerebbero lo stesso conteggio e supererebbero i cinque errori.
    -- Non togliere «for update»: PGlite ha un solo collegamento e nessun test se ne accorgerebbe.
    select id into v_persona from public.persone where chiave = v_chiave for update;
    select * into v_pin from private.persone_pin where persona = v_persona;

    if v_edizione.stato = 'conclusa' and not exists (
      select 1 from public.partecipazioni where edizione = v_edizione.id and persona = v_persona
    ) then
      v_esito := 'serata_chiusa';
    elsif v_pin.persona is null and (p_pin is null or v_persona is null) then
      -- v_persona manca se la regia ha rinominato la persona in questo istante.
      v_esito := 'pin_da_creare';
    elsif v_pin.persona is null then
      insert into private.persone_pin (persona, impronta)
      values (v_persona, extensions.crypt(p_pin, extensions.gen_salt('bf')));
      v_esito := 'ok';
    elsif v_pin.bloccato_fino > clock_timestamp() then
      v_esito := 'bloccato';
    elsif p_pin is null then
      v_esito := 'pin_richiesto';
    elsif extensions.crypt(p_pin, v_pin.impronta) = v_pin.impronta then
      update private.persone_pin set tentativi = 0, bloccato_fino = null where persona = v_persona;
      v_esito := 'ok';
    else
      -- Al quinto errore scatta il blocco e il conteggio riparte da zero.
      update private.persone_pin
         set tentativi = (tentativi + 1) % 5,
             bloccato_fino = case when tentativi = 4 then clock_timestamp() + interval '10 minutes' end
       where persona = v_persona;
      v_esito := 'pin_errato';
    end if;
  end if;

  if v_esito <> 'ok' then
    return jsonb_build_object('esito', v_esito, 'persona', null, 'edizione', null);
  end if;

  insert into private.dispositivi (uid, persona) values ((select auth.uid()), v_persona)
  on conflict (uid) do update set persona = excluded.persona;
  insert into public.partecipazioni (edizione, persona, presente)
  values (v_edizione.id, v_persona, v_presente)
  -- Chi era da casa e inquadra il QR diventa presente; il contrario non succede mai.
  on conflict (edizione, persona) do update set presente = true
    where excluded.presente and not partecipazioni.presente
      and private.presenza_modificabile(excluded.edizione);
  return jsonb_build_object('esito', 'ok', 'persona', v_persona, 'edizione', v_edizione.id);
end $$;

-- Regia -----------------------------------------------------------------

create function public.crea_edizione(p_anno int, p_prova boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform private.esigi_host();
  if p_anno is null or p_prova is null or p_anno not between 2000 and 2100 then
    raise exception 'dati_non_validi';
  end if;
  begin
    insert into public.edizioni (anno, prova) values (p_anno, p_prova) returning id into v_id;
  exception when unique_violation then
    raise exception 'anno_gia_presente';
  end;
  insert into public.edizioni_segreti (edizione, codice, codice_casa)
  select v_id, c.codice, c.codice_casa from private.genera_codici() c;
  return v_id;
end $$;

create function public.imposta_stato(p_edizione uuid, p_stato text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.esigi_host();
  if p_stato is null or p_stato not in ('preparazione', 'in_corso') then
    raise exception 'dati_non_validi';
  end if;
  perform private.edizione_da_cambiare(p_edizione);
  update public.edizioni set stato = p_stato where id = p_edizione;
exception when unique_violation then
  raise exception 'altra_serata_in_corso';
end $$;

-- Rigenera tutti e due i codici e li restituisce: {codice, codice_casa}.
create function public.rigenera_codice(p_edizione uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v record;
begin
  perform private.esigi_host();
  select * into v from private.genera_codici();
  update public.edizioni_segreti set codice = v.codice, codice_casa = v.codice_casa
   where edizione = p_edizione;
  if not found then raise exception 'dati_non_validi'; end if;
  return to_jsonb(v);
end $$;

create function public.azzera_pin(p_persona uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.esigi_host();
  -- Stesso blocco di entra(): un ingresso in corso non può ricollegare il telefono dopo.
  perform 1 from public.persone where id = p_persona for update;
  if not found then raise exception 'dati_non_validi'; end if;
  delete from private.persone_pin where persona = p_persona;
  delete from private.dispositivi where persona = p_persona;
end $$;

create function public.rinomina_persona(p_persona uuid, p_nome text, p_cognome text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.esigi_host();
  if not (private.nome_valido(p_nome) and private.nome_valido(p_cognome)) then
    raise exception 'dati_non_validi';
  end if;
  update public.persone
     set nome = private.pulisci(p_nome),
         cognome = private.pulisci(p_cognome),
         chiave = private.chiave_nome(p_nome, p_cognome)
   where id = p_persona;
  if not found then raise exception 'dati_non_validi'; end if;
exception when unique_violation then
  raise exception 'nome_gia_presente';
end $$;

create function public.rimuovi_partecipante(p_edizione uuid, p_persona uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.esigi_host();
  perform private.edizione_da_cambiare(p_edizione);
  delete from public.partecipazioni where edizione = p_edizione and persona = p_persona;
  if not found then raise exception 'dati_non_validi'; end if;
end $$;

create function public.imposta_votazione(p_edizione uuid, p_gioco text, p_aperta boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.edizioni;
begin
  perform private.esigi_host();
  if p_gioco is null or p_gioco not in ('top5', 'piatti') or p_aperta is null then
    raise exception 'dati_non_validi';
  end if;
  v := private.edizione_da_cambiare(p_edizione);
  if p_aperta and ((p_gioco = 'top5' and v.top5_esclusa) or (p_gioco = 'piatti' and v.piatti_esclusa)) then
    raise exception 'gioco_escluso';
  end if;
  update public.edizioni
     set top5_aperta = case when p_gioco = 'top5' then p_aperta else top5_aperta end,
         piatti_aperta = case when p_gioco = 'piatti' then p_aperta else piatti_aperta end
   where id = p_edizione;
end $$;

-- In entrambi i versi la votazione del gioco resta chiusa: si riapre a mano.
create function public.escludi_gioco(p_edizione uuid, p_gioco text, p_escluso boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.esigi_host();
  if p_gioco is null or p_gioco not in ('top5', 'piatti') or p_escluso is null then
    raise exception 'dati_non_validi';
  end if;
  perform private.edizione_da_cambiare(p_edizione);
  if p_gioco = 'top5' then
    update public.edizioni set top5_esclusa = p_escluso, top5_aperta = false where id = p_edizione;
  else
    update public.edizioni set piatti_esclusa = p_escluso, piatti_aperta = false where id = p_edizione;
  end if;
end $$;

create function public.imposta_punti_piatto(p_edizione uuid, p_punti int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.esigi_host();
  if p_punti is null or p_punti not between 1 and 100 then raise exception 'dati_non_validi'; end if;
  perform private.edizione_da_cambiare(p_edizione);
  update public.edizioni set punti_piatto = p_punti where id = p_edizione;
end $$;

-- Accessi ---------------------------------------------------------------

alter table public.persone enable row level security;
alter table public.edizioni enable row level security;
alter table public.edizioni_segreti enable row level security;
alter table public.partecipazioni enable row level security;
alter table private.host enable row level security;
alter table private.persone_pin enable row level security;
alter table private.dispositivi enable row level security;

create policy leggi on public.persone for select to authenticated
  using ((select private.sono_host()) or private.stessa_edizione(id));
create policy leggi on public.edizioni for select to authenticated
  using ((select private.sono_host()) or private.partecipo(id));
create policy leggi on public.edizioni_segreti for select to authenticated
  using ((select private.sono_host()));
create policy leggi on public.partecipazioni for select to authenticated
  using ((select private.sono_host()) or persona = (select private.mia_persona()));

-- I permessi predefiniti comprendono truncate, che salta la RLS.
revoke all on public.persone, public.edizioni, public.edizioni_segreti, public.partecipazioni
  from anon, authenticated;
grant select on public.persone, public.edizioni, public.edizioni_segreti, public.partecipazioni
  to authenticated;

-- Le policy eseguono le funzioni con i permessi di chi legge, ma non richiedono usage sullo schema.
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.sono_host(), private.mia_persona(), private.partecipo(uuid),
  private.stessa_edizione(uuid) to authenticated;

revoke execute on function
  public.entra(text, text, text, text),
  public.crea_edizione(int, boolean),
  public.imposta_stato(uuid, text),
  public.rigenera_codice(uuid),
  public.azzera_pin(uuid),
  public.rinomina_persona(uuid, text, text),
  public.rimuovi_partecipante(uuid, uuid),
  public.imposta_votazione(uuid, text, boolean),
  public.escludi_gioco(uuid, text, boolean),
  public.imposta_punti_piatto(uuid, int)
  from public, anon;
grant execute on function
  public.entra(text, text, text, text),
  public.crea_edizione(int, boolean),
  public.imposta_stato(uuid, text),
  public.rigenera_codice(uuid),
  public.azzera_pin(uuid),
  public.rinomina_persona(uuid, text, text),
  public.rimuovi_partecipante(uuid, uuid),
  public.imposta_votazione(uuid, text, boolean),
  public.escludi_gioco(uuid, text, boolean),
  public.imposta_punti_piatto(uuid, int)
  to authenticated;
