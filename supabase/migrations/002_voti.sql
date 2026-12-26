-- Canzoni, piatti e voti dei due giochi.
-- Errori: non_autorizzato, dati_non_validi, edizione_conclusa, votazione_chiusa, voto_gia_chiuso,
-- voto_incompleto, canzone_gia_scelta, canzone_votata, canzone_nel_risultato,
-- ingrediente_gia_dichiarato, piatti_gia_votati.

-- Tabelle ---------------------------------------------------------------

alter table public.edizioni_segreti add column risultato uuid[];

create table public.canzoni (
  id uuid primary key default gen_random_uuid(),
  edizione uuid not null references public.edizioni on delete cascade,
  ordine int not null check (ordine > 0),
  paese text not null check (paese <> ''),
  artista text not null check (artista <> ''),
  titolo text not null check (titolo <> ''),
  unique (edizione, id),
  -- Rimandabile: così si controlla a fine istruzione e due canzoni possono scambiarsi il posto.
  unique (edizione, ordine) deferrable
);

create table public.voti_top5 (
  edizione uuid not null,
  persona uuid not null,
  posto int not null check (posto between 1 and 5),
  canzone uuid not null,
  primary key (edizione, persona, posto),
  unique (edizione, persona, canzone),
  foreign key (edizione, persona) references public.partecipazioni on delete cascade,
  foreign key (edizione, canzone) references public.canzoni (edizione, id)
);

-- Al massimo dieci piatti: dieci posti, ciascuno una volta sola.
create table public.piatti (
  id uuid primary key default gen_random_uuid(),
  edizione uuid not null references public.edizioni on delete cascade,
  ordine int not null check (ordine between 1 and 10),
  nome text not null check (nome <> ''),
  ingredienti text[] not null,
  allergeni text not null check (allergeni <> ''),
  immagine text,
  unique (edizione, id),
  unique (edizione, ordine)
);

create table public.piatti_opzioni (
  id uuid primary key default gen_random_uuid(),
  piatto uuid not null references public.piatti on delete cascade,
  testo text not null check (testo <> ''),
  ordine int not null,
  unique (piatto, id),
  unique (piatto, ordine)
);

create table public.piatti_segreti (
  piatto uuid primary key references public.piatti on delete cascade,
  opzione uuid not null,
  foreign key (piatto, opzione) references public.piatti_opzioni (piatto, id)
);

create table public.voti_piatti (
  edizione uuid not null,
  persona uuid not null,
  piatto uuid not null,
  opzione uuid not null,
  primary key (edizione, persona, piatto),
  foreign key (edizione, persona) references public.partecipazioni on delete cascade,
  foreign key (edizione, piatto) references public.piatti (edizione, id),
  foreign key (piatto, opzione) references public.piatti_opzioni (piatto, id)
);

-- Voto ------------------------------------------------------------------

-- Restituisce la persona che chiama, se in questo momento può votare a quel gioco.
-- I due blocchi, sempre nell'ordine edizione → persona, impediscono che un voto arrivi dopo la
-- chiusura della regia o dello stesso ospite da un altro telefono. Non toglierli: PGlite ha un
-- solo collegamento e nessun test se ne accorgerebbe.
create function private.esigi_voto_aperto(p_edizione uuid, p_gioco text) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_edizione public.edizioni;
  v_mia public.partecipazioni;
begin
  select * into v_edizione from public.edizioni where id = p_edizione for share;
  select * into v_mia from public.partecipazioni
   where edizione = p_edizione and persona = private.mia_persona() for update;
  if not found then raise exception 'non_autorizzato'; end if;
  if v_edizione.stato <> 'in_corso'
     or not (case p_gioco when 'top5' then v_edizione.top5_aperta else v_edizione.piatti_aperta end) then
    raise exception 'votazione_chiusa';
  end if;
  if (case p_gioco when 'top5' then v_mia.top5_chiuso else v_mia.piatti_chiuso end) then
    raise exception 'voto_gia_chiuso';
  end if;
  return v_mia.persona;
end $$;

create function public.vota_top5(p_edizione uuid, p_posto int, p_canzone uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_persona uuid := private.esigi_voto_aperto(p_edizione, 'top5');
begin
  if p_posto is null or p_posto not between 1 and 5 then raise exception 'dati_non_validi'; end if;
  if p_canzone is null then
    delete from public.voti_top5 where edizione = p_edizione and persona = v_persona and posto = p_posto;
    return;
  end if;
  if not exists (select 1 from public.canzoni where edizione = p_edizione and id = p_canzone) then
    raise exception 'non_autorizzato';
  end if;
  insert into public.voti_top5 (edizione, persona, posto, canzone)
  values (p_edizione, v_persona, p_posto, p_canzone)
  on conflict (edizione, persona, posto) do update set canzone = excluded.canzone;
exception when unique_violation then
  raise exception 'canzone_gia_scelta';
end $$;

create function public.vota_piatto(p_piatto uuid, p_opzione uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_edizione uuid := (select edizione from public.piatti where id = p_piatto);
  v_persona uuid := private.esigi_voto_aperto(v_edizione, 'piatti');
begin
  if p_opzione is null then
    delete from public.voti_piatti
     where edizione = v_edizione and persona = v_persona and piatto = p_piatto;
    return;
  end if;
  if not exists (select 1 from public.piatti_opzioni where piatto = p_piatto and id = p_opzione) then
    raise exception 'non_autorizzato';
  end if;
  insert into public.voti_piatti (edizione, persona, piatto, opzione)
  values (v_edizione, v_persona, p_piatto, p_opzione)
  on conflict (edizione, persona, piatto) do update set opzione = excluded.opzione;
end $$;

create function public.chiudi_voto(p_edizione uuid, p_gioco text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_persona uuid;
  v_scelte int;
  v_attese int;
begin
  if p_gioco is null or p_gioco not in ('top5', 'piatti') then raise exception 'dati_non_validi'; end if;
  v_persona := private.esigi_voto_aperto(p_edizione, p_gioco);
  if p_gioco = 'top5' then
    v_attese := 5;
    select count(*) into v_scelte from public.voti_top5 where edizione = p_edizione and persona = v_persona;
  else
    select count(*) into v_attese from public.piatti where edizione = p_edizione;
    select count(*) into v_scelte from public.voti_piatti where edizione = p_edizione and persona = v_persona;
  end if;
  if v_attese = 0 or v_scelte <> v_attese then raise exception 'voto_incompleto'; end if;
  update public.partecipazioni
     set top5_chiuso = top5_chiuso or p_gioco = 'top5',
         piatti_chiuso = piatti_chiuso or p_gioco = 'piatti'
   where edizione = p_edizione and persona = v_persona;
end $$;

-- Regia -----------------------------------------------------------------

-- Sostituisce l'elenco: le righe con id restano le stesse canzoni, quelle assenti si tolgono.
create function public.imposta_canzoni(p_edizione uuid, p_righe jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_tolte uuid[];
  v_aggiornate int;
begin
  perform private.esigi_host();
  perform private.edizione_da_cambiare(p_edizione);
  -- Senza questo controllo un elenco mancante varrebbe come elenco vuoto.
  if p_righe is null then raise exception 'dati_non_validi'; end if;

  v_tolte := array(
    select c.id from public.canzoni c
     where c.edizione = p_edizione
       and not exists (select 1 from jsonb_to_recordset(p_righe) as r(id uuid) where r.id = c.id));
  if exists (select 1 from public.voti_top5 where edizione = p_edizione and canzone = any (v_tolte)) then
    raise exception 'canzone_votata';
  end if;
  if exists (select 1 from public.edizioni_segreti where edizione = p_edizione and risultato && v_tolte) then
    raise exception 'canzone_nel_risultato';
  end if;
  delete from public.canzoni where id = any (v_tolte);

  update public.canzoni c
     set ordine = r.ordine,
         paese = private.pulisci(r.paese),
         artista = private.pulisci(r.artista),
         titolo = private.pulisci(r.titolo)
    from jsonb_to_recordset(p_righe) as r(id uuid, ordine int, paese text, artista text, titolo text)
   where c.id = r.id and c.edizione = p_edizione;
  get diagnostics v_aggiornate = row_count;
  -- Diverso se un id è ripetuto o non è di questa edizione.
  if v_aggiornate <> (select count(r.id) from jsonb_to_recordset(p_righe) as r(id uuid)) then
    raise exception 'dati_non_validi';
  end if;

  insert into public.canzoni (edizione, ordine, paese, artista, titolo)
  select p_edizione, r.ordine, private.pulisci(r.paese), private.pulisci(r.artista), private.pulisci(r.titolo)
    from jsonb_to_recordset(p_righe) as r(id uuid, ordine int, paese text, artista text, titolo text)
   where r.id is null;
exception when data_exception or not_null_violation or check_violation or unique_violation then
  raise exception 'dati_non_validi';
end $$;

create function public.imposta_risultato(p_edizione uuid, p_canzoni uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.esigi_host();
  -- Anche a edizione conclusa, per correggere: quindi non edizione_da_cambiare().
  perform 1 from public.edizioni where id = p_edizione for update;
  -- Cinque valori che corrispondono a cinque canzoni: nessuno ripetuto, nullo o di altre edizioni.
  if array_ndims(p_canzoni) is distinct from 1 or cardinality(p_canzoni) <> 5
     or (select count(*) from public.canzoni where edizione = p_edizione and id = any (p_canzoni)) <> 5 then
    raise exception 'dati_non_validi';
  end if;
  update public.edizioni_segreti set risultato = p_canzoni where edizione = p_edizione;
end $$;

-- Vero quando possibilità, risposte ed elenco dei piatti non si possono più cambiare.
create function private.piatti_bloccati(p_edizione uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.voti_piatti where edizione = p_edizione)
$$;

create function public.salva_piatto(p_edizione uuid, p_piatto jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_id uuid;
  v_misterioso text;
  v_ingredienti text[];
  v_possibili text[];
  v_bloccati boolean;
  v_stesse boolean;
begin
  perform private.esigi_host();
  perform private.edizione_da_cambiare(p_edizione);

  select * into r from jsonb_to_record(p_piatto) as x(
    id uuid, ordine int, nome text, ingredienti text[], allergeni text, misterioso text, sbagliate text[]);
  v_misterioso := private.pulisci(r.misterioso);
  v_ingredienti := array(
    select private.pulisci(t) from unnest(r.ingredienti) with ordinality as i(t, n) order by n);
  v_possibili := array(
    select private.pulisci(t) from unnest(array_append(r.sbagliate, r.misterioso)) as t);

  -- chiave_nome() ignora maiuscole, accenti e spazi: vale anche per gli ingredienti.
  if cardinality(v_ingredienti) = 0
     or cardinality(v_possibili) not in (5, 6)
     or (select count(distinct private.chiave_nome(t, '')) from unnest(v_possibili) as t)
        <> cardinality(v_possibili)
     or exists (select 1 from unnest(v_possibili || v_ingredienti) as t
                 where coalesce(private.chiave_nome(t, ''), '') = '') then
    raise exception 'dati_non_validi';
  end if;
  -- Nemmeno le sbagliate: chi legge gli ingredienti le scarterebbe subito.
  if exists (select 1 from unnest(v_ingredienti) as i, unnest(v_possibili) as t
              where private.chiave_nome(i, '') = private.chiave_nome(t, '')) then
    raise exception 'ingrediente_gia_dichiarato';
  end if;

  v_bloccati := private.piatti_bloccati(p_edizione);
  if r.id is null then
    if v_bloccati then raise exception 'piatti_gia_votati'; end if;
    insert into public.piatti (edizione, ordine, nome, ingredienti, allergeni)
    values (p_edizione, r.ordine, private.pulisci(r.nome), v_ingredienti, private.pulisci(r.allergeni))
    returning id into v_id;
  else
    update public.piatti
       set ordine = r.ordine,
           nome = private.pulisci(r.nome),
           ingredienti = v_ingredienti,
           allergeni = private.pulisci(r.allergeni)
     where id = r.id and edizione = p_edizione
    returning id into v_id;
    if not found then raise exception 'dati_non_validi'; end if;
  end if;

  v_stesse := array(select testo from public.piatti_opzioni where piatto = v_id order by testo)
            = array(select t from unnest(v_possibili) as t order by t);
  if v_bloccati and not (v_stesse and exists (
    select 1 from public.piatti_segreti s join public.piatti_opzioni o on o.id = s.opzione
     where s.piatto = v_id and o.testo = v_misterioso)) then
    raise exception 'piatti_gia_votati';
  end if;

  -- Si mescola solo se le possibilità cambiano: se cambia la sola risposta, un ordine nuovo lo direbbe.
  -- Le righe si scrivono già mescolate, così nemmeno l'ordine di inserimento dice qualcosa.
  if not v_stesse then
    delete from public.piatti_segreti where piatto = v_id;
    delete from public.piatti_opzioni where piatto = v_id;
    insert into public.piatti_opzioni (piatto, testo, ordine)
    select v_id, t, row_number() over (order by random()) from unnest(v_possibili) as t;
  end if;
  insert into public.piatti_segreti (piatto, opzione)
  select v_id, id from public.piatti_opzioni where piatto = v_id and testo = v_misterioso
  on conflict (piatto) do update set opzione = excluded.opzione;
  return v_id;
exception when data_exception or not_null_violation or check_violation or unique_violation then
  raise exception 'dati_non_validi';
end $$;

create function public.elimina_piatto(p_piatto uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_edizione uuid;
begin
  perform private.esigi_host();
  select edizione into v_edizione from public.piatti where id = p_piatto;
  perform private.edizione_da_cambiare(v_edizione);
  if private.piatti_bloccati(v_edizione) then
    raise exception 'piatti_gia_votati';
  end if;
  delete from public.piatti where id = p_piatto;
end $$;

-- Solo conteggi e chiusure: la regia può anche giocare e non deve vedere le scelte degli altri.
create function public.stato_serata(p_edizione uuid) returns jsonb[]
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.esigi_host();
  if not exists (select 1 from public.edizioni where id = p_edizione) then
    raise exception 'dati_non_validi';
  end if;
  return array(
    select jsonb_build_object(
             'persona', p.id, 'nome', p.nome, 'cognome', p.cognome, 'foto', p.foto,
             'presente', pa.presente,
             'top5_scelti', (select count(*) from public.voti_top5 v
                              where v.edizione = pa.edizione and v.persona = pa.persona),
             'top5_chiuso', pa.top5_chiuso,
             'piatti_scelti', (select count(*) from public.voti_piatti v
                                where v.edizione = pa.edizione and v.persona = pa.persona),
             'piatti_chiuso', pa.piatti_chiuso)
      from public.partecipazioni pa join public.persone p on p.id = pa.persona
     where pa.edizione = p_edizione
     order by p.cognome, p.nome, p.id);
end $$;

-- Accessi ---------------------------------------------------------------

alter table public.canzoni enable row level security;
alter table public.voti_top5 enable row level security;
alter table public.piatti enable row level security;
alter table public.piatti_opzioni enable row level security;
alter table public.piatti_segreti enable row level security;
alter table public.voti_piatti enable row level security;

create policy leggi on public.canzoni for select to authenticated
  using ((select private.sono_host()) or private.partecipo(edizione));
create policy leggi on public.piatti for select to authenticated
  using ((select private.sono_host()) or private.partecipo(edizione));
-- Vale la policy di piatti: si vedono le possibilità dei piatti che si vedono.
create policy leggi on public.piatti_opzioni for select to authenticated
  using (exists (select 1 from public.piatti p where p.id = piatto));
create policy leggi on public.piatti_segreti for select to authenticated
  using ((select private.sono_host()) or exists (
    select 1 from public.piatti p join public.edizioni e on e.id = p.edizione
     where p.id = piatto and e.piatti_svelati and private.partecipo(e.id)));
create policy leggi on public.voti_top5 for select to authenticated
  using (persona = (select private.mia_persona()));
create policy leggi on public.voti_piatti for select to authenticated
  using (persona = (select private.mia_persona()));

revoke all on public.canzoni, public.voti_top5, public.piatti, public.piatti_opzioni,
  public.piatti_segreti, public.voti_piatti from anon, authenticated;
grant select on public.voti_top5, public.piatti_segreti, public.voti_piatti to authenticated;
-- Per colonne, mai sull'intera tabella: la riga a cui punta una chiave esterna (la risposta giusta,
-- le scelte altrui) resta segnata nella colonna di sistema xmax, che così non si può leggere.
grant select (id, edizione, ordine, paese, artista, titolo) on public.canzoni to authenticated;
grant select (id, edizione, ordine, nome, ingredienti, allergeni, immagine) on public.piatti to authenticated;
grant select (id, piatto, testo, ordine) on public.piatti_opzioni to authenticated;

revoke execute on function private.esigi_voto_aperto(uuid, text), private.piatti_bloccati(uuid)
  from public, anon, authenticated;

revoke execute on function
  public.vota_top5(uuid, int, uuid),
  public.vota_piatto(uuid, uuid),
  public.chiudi_voto(uuid, text),
  public.imposta_canzoni(uuid, jsonb),
  public.imposta_risultato(uuid, uuid[]),
  public.salva_piatto(uuid, jsonb),
  public.elimina_piatto(uuid),
  public.stato_serata(uuid)
  from public, anon;
grant execute on function
  public.vota_top5(uuid, int, uuid),
  public.vota_piatto(uuid, uuid),
  public.chiudi_voto(uuid, text),
  public.imposta_canzoni(uuid, jsonb),
  public.imposta_risultato(uuid, uuid[]),
  public.salva_piatto(uuid, jsonb),
  public.elimina_piatto(uuid),
  public.stato_serata(uuid)
  to authenticated;
