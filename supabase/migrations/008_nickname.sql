-- Il nickname degli ospiti, facoltativo: si mostra fra parentesi accanto al nome. Non è unico e non serve a
-- riconoscere la persona, che resta nome e cognome. Lo vede chi vede nome e cognome.
-- Errori: non_autorizzato, dati_non_validi.
-- Chi non conosce il nickname continua a chiamare entra() e rinomina_persona() senza: resta quello che c'è.

-- Da 1 a 20 caratteri, già ripuliti. Vietati quelli di controllo e gli invisibili che spostano o girano il testo
-- intorno; permesso \u200d, che unisce le emoji composte. Senza nickname il risultato è null, che non vieta nulla.
create function private.nickname_valido(p_nickname text) returns boolean
language sql immutable set search_path = '' as $$
  select char_length(p_nickname) between 1 and 20
     and p_nickname !~ '[\u0001-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff]'
$$;

-- La lettura è concessa sull'intera tabella e la regola la policy: vale già anche per questa colonna.
alter table public.persone add column nickname text check (private.nickname_valido(nickname));

-- Scrittura -------------------------------------------------------------

-- Cambia la firma, quindi si ricrea: con due versioni PostgREST non saprebbe quale chiamare.
-- Come nella 001, con in più il nickname: si salva solo entrando, e vuoto o assente non cancella quello che c'è.
drop function public.entra(text, text, text, text);
create function public.entra(
  p_codice text, p_nome text, p_cognome text, p_pin text default null, p_nickname text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_chiave text := private.chiave_nome(p_nome, p_cognome);
  v_nickname text := nullif(private.pulisci(p_nickname), '');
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
     or p_pin !~ '^[0-9]{4}$' or not private.nickname_valido(v_nickname) then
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

  if v_nickname is not null then
    update public.persone set nickname = v_nickname where id = v_persona;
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

-- Il proprio; vuoto lo toglie.
create function public.imposta_nickname(p_nickname text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_persona uuid := private.mia_persona();
  v_nickname text := nullif(private.pulisci(p_nickname), '');
begin
  if v_persona is null then raise exception 'non_autorizzato'; end if;
  if not private.nickname_valido(v_nickname) then raise exception 'dati_non_validi'; end if;
  update public.persone set nickname = v_nickname where id = v_persona;
end $$;

-- Come nella 001, con in più il nickname: vuoto lo toglie, assente lo lascia com'è.
drop function public.rinomina_persona(uuid, text, text);
create function public.rinomina_persona(p_persona uuid, p_nome text, p_cognome text, p_nickname text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_nickname text := nullif(private.pulisci(p_nickname), '');
begin
  perform private.esigi_host();
  if not (private.nome_valido(p_nome) and private.nome_valido(p_cognome)) or not private.nickname_valido(v_nickname) then
    raise exception 'dati_non_validi';
  end if;
  update public.persone
     set nome = private.pulisci(p_nome),
         cognome = private.pulisci(p_cognome),
         chiave = private.chiave_nome(p_nome, p_cognome),
         nickname = case when p_nickname is null then nickname else v_nickname end
   where id = p_persona;
  if not found then raise exception 'dati_non_validi'; end if;
exception when unique_violation then
  raise exception 'nome_gia_presente';
end $$;

-- Letture: come prima, con in più `nickname` accanto a nome e cognome -------

-- Dalla 002.
create or replace function public.stato_serata(p_edizione uuid) returns jsonb[]
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.esigi_host();
  if not exists (select 1 from public.edizioni where id = p_edizione) then
    raise exception 'dati_non_validi';
  end if;
  return array(
    select jsonb_build_object(
             'persona', p.id, 'nome', p.nome, 'cognome', p.cognome, 'nickname', p.nickname,
             'foto', p.foto, 'presente', pa.presente,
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

-- Dalla 003: ogni persona dello show passa da qui.
create or replace function private.mini(p_edizione uuid, p public.persone) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'nome', p.nome, 'cognome', p.cognome, 'nickname', p.nickname, 'foto', p.foto,
    'presente', (select pa.presente from public.partecipazioni pa
                  where pa.edizione = p_edizione and pa.persona = p.id))
$$;

-- Dalla 004.
create or replace function public.classifica_generale() returns jsonb[]
language plpgsql stable security definer set search_path = '' as $$
declare
  v_host boolean := private.sono_host();
begin
  if not v_host and not exists (
    select 1 from public.partecipazioni pa where pa.persona = private.mia_persona()) then
    raise exception 'non_autorizzato';
  end if;
  return array(
    with punteggi as materialized (select * from private.punteggi()),
    ultimi as (
      select distinct on (s.persona) s.persona,
             round(s.punteggio)::int as punteggio,
             (round(s.punteggio) - round(s.punteggio - s.variazione))::int as variazione
        from punteggi s order by s.persona, s.anno desc)
    select jsonb_build_object(
             'persona', p.id, 'nome', p.nome, 'cognome', p.cognome, 'nickname', p.nickname,
             'punteggio', u.punteggio, 'variazione', u.variazione,
             'posto', rank() over (order by u.punteggio desc),
             'anni', (
               select coalesce(jsonb_agg(jsonb_build_object(
                        'anno', s.anno, 'posto_top5', r.posto_top5, 'punteggio', round(s.punteggio)::int)
                        order by s.anno), '[]')
                 from punteggi s
                 join public.edizioni e on e.anno = s.anno and not e.prova
                 join public.risultati r on r.edizione = e.id and r.persona = s.persona
                where s.persona = u.persona and (v_host or private.partecipo(e.id))))
      from ultimi u join public.persone p on p.id = u.persona
     order by u.punteggio desc, p.cognome, p.nome, p.id);
end $$;

-- Dalla 004.
create or replace function public.copia_serata(p_edizione uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v public.edizioni;
  v_risultato uuid[];
begin
  perform private.esigi_host();
  select * into v from public.edizioni where id = p_edizione;
  if not found then raise exception 'dati_non_validi'; end if;
  if v.stato <> 'conclusa' then raise exception 'edizione_non_conclusa'; end if;
  select risultato into v_risultato from public.edizioni_segreti where edizione = p_edizione;

  return jsonb_build_object(
    'edizione', jsonb_build_object(
      'id', v.id, 'anno', v.anno, 'prova', v.prova,
      'top5_esclusa', v.top5_esclusa, 'piatti_esclusa', v.piatti_esclusa),
    'risultato', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'posto', u.posto, 'paese', c.paese, 'artista', c.artista, 'titolo', c.titolo)
               order by u.posto), '[]')
        from unnest(v_risultato) with ordinality as u(canzone, posto)
        join public.canzoni c on c.id = u.canzone),
    'persone', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'persona', p.id, 'nome', p.nome, 'cognome', p.cognome, 'nickname', p.nickname,
               'presente', r.presente,
               'punti_top5', r.punti_top5, 'posto_top5', r.posto_top5,
               'punti_gioco2', r.punti_gioco2, 'nome_gioco2', r.nome_gioco2,
               'totale', r.totale, 'posto', r.posto)
               order by p.cognome, p.nome, p.id), '[]')
        from public.risultati r join public.persone p on p.id = r.persona
       where r.edizione = p_edizione),
    'voti_top5', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'persona', p.id, 'posto', t.posto,
               'paese', c.paese, 'artista', c.artista, 'titolo', c.titolo,
               'punti', private.punti_posto(t.posto, t.canzone, v_risultato))
               order by p.cognome, p.nome, p.id, t.posto), '[]')
        from public.voti_top5 t
        join public.persone p on p.id = t.persona
        join public.canzoni c on c.id = t.canzone
       where t.edizione = p_edizione),
    'voti_piatti', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'persona', p.id, 'piatto', pi.nome, 'risposta', o.testo, 'giusta', o.id = s.opzione)
               order by p.cognome, p.nome, p.id, pi.ordine), '[]')
        from public.voti_piatti t
        join public.persone p on p.id = t.persona
        join public.piatti pi on pi.id = t.piatto
        join public.piatti_opzioni o on o.id = t.opzione
        join public.piatti_segreti s on s.piatto = t.piatto
       where t.edizione = p_edizione),
    'foto', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', f.id, 'autore', f.autore, 'percorso', f.percorso, 'miniatura', f.miniatura,
               'creata', f.creata)
               order by f.creata, f.id), '[]')
        from public.foto f where f.edizione = p_edizione));
end $$;

-- Accessi ---------------------------------------------------------------

revoke execute on function private.nickname_valido(text) from public, anon, authenticated;

revoke execute on function
  public.entra(text, text, text, text, text),
  public.imposta_nickname(text),
  public.rinomina_persona(uuid, text, text, text)
  from public, anon;
grant execute on function
  public.entra(text, text, text, text, text),
  public.imposta_nickname(text),
  public.rinomina_persona(uuid, text, text, text)
  to authenticated;
