-- Ogni ospite ha un nickname obbligatorio e unico: è l'unico nome che si vede e, con il PIN, ciò con cui rientra.
-- Nome e cognome non ci sono più.
-- Errori: non_autorizzato, dati_non_validi, nickname_occupato.

-- Chi c'era prima entrava con nome e cognome, e due persone potevano avere lo stesso nickname: si parte solo da un
-- archivio senza persone.
alter table public.persone add constraint solo_da_vuota check (false);
alter table public.persone drop constraint solo_da_vuota;

-- `nome` è il nickname, come l'ha scritto la persona. `chiave` è lo stesso senza maiuscole, accenti e spazi in più: chi
-- rientra può scriverlo un po' diverso, e due che si confonderebbero non possono esserci.
alter table public.persone drop column cognome, drop column nickname;
alter table public.persone add check (private.nickname_valido(nome));

create or replace function private.nome_valido(p_nome text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(private.chiave_nome(p_nome, '') <> '' and private.nickname_valido(private.pulisci(p_nome)), false)
$$;

-- Scrittura -------------------------------------------------------------

-- Come nella 001, con il nickname al posto di nome e cognome.
drop function public.entra(text, text, text, text, text);
create function public.entra(p_codice text, p_nickname text, p_pin text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_chiave text := private.chiave_nome(p_nickname, '');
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
  elsif not private.nome_valido(p_nickname) or p_pin !~ '^[0-9]{4}$' then
    v_esito := 'dati_non_validi';
  elsif v_edizione.stato = 'preparazione' then
    v_esito := 'serata_chiusa';
  else
    if v_edizione.stato = 'in_corso' and p_pin is not null then
      insert into public.persone (nome, chiave)
      values (private.pulisci(p_nickname), v_chiave)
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
      -- v_persona manca se la persona ha cambiato nickname in questo istante.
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

create function private.cambia_nickname(p_persona uuid, p_nickname text) returns void
language plpgsql set search_path = '' as $$
begin
  if not private.nome_valido(p_nickname) then raise exception 'dati_non_validi'; end if;
  update public.persone set nome = private.pulisci(p_nickname), chiave = private.chiave_nome(p_nickname, '')
   where id = p_persona;
  if not found then raise exception 'dati_non_validi'; end if;
exception when unique_violation then
  raise exception 'nickname_occupato';
end $$;

-- Il proprio: poi si rientra con quello nuovo.
create or replace function public.imposta_nickname(p_nickname text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_persona uuid := private.mia_persona();
begin
  if v_persona is null then raise exception 'non_autorizzato'; end if;
  perform private.cambia_nickname(v_persona, p_nickname);
end $$;

drop function public.rinomina_persona(uuid, text, text, text);
create function public.rinomina_persona(p_persona uuid, p_nickname text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.esigi_host();
  perform private.cambia_nickname(p_persona, p_nickname);
end $$;

-- Letture: come prima, senza cognome e nickname, perché `nome` basta ------

create or replace function public.stato_serata(p_edizione uuid) returns jsonb[]
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.esigi_host();
  if not exists (select 1 from public.edizioni where id = p_edizione) then
    raise exception 'dati_non_validi';
  end if;
  return array(
    select jsonb_build_object(
             'persona', p.id, 'nome', p.nome,
             'foto', p.foto, 'presente', pa.presente,
             'top5_scelti', (select count(*) from public.voti_top5 v
                              where v.edizione = pa.edizione and v.persona = pa.persona),
             'top5_chiuso', pa.top5_chiuso,
             'piatti_scelti', (select count(*) from public.voti_piatti v
                                where v.edizione = pa.edizione and v.persona = pa.persona),
             'piatti_chiuso', pa.piatti_chiuso)
      from public.partecipazioni pa join public.persone p on p.id = pa.persona
     where pa.edizione = p_edizione
     order by p.nome, p.id);
end $$;

create or replace function private.mini(p_edizione uuid, p public.persone) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'nome', p.nome, 'foto', p.foto,
    'presente', (select pa.presente from public.partecipazioni pa
                  where pa.edizione = p_edizione and pa.persona = p.id))
$$;

create or replace function private.vista_top5(p_edizione uuid, p_passi jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_corrente uuid := (
    select (x ->> 'persona')::uuid from jsonb_array_elements(p_passi) with ordinality as e(x, n)
     where x ->> 'azione' = 'scegli' order by n desc limit 1);
  v_svelati uuid[] := array(
    select (x ->> 'persona')::uuid from jsonb_array_elements(p_passi) as e(x) where x ->> 'azione' = 'mostra');
  v_svelato boolean := coalesce(v_corrente = any (v_svelati), false);
begin
  return jsonb_build_object(
    'corrente', (
      select private.mini(p_edizione, p) || jsonb_build_object(
               'pronostici', (
                 select jsonb_agg(jsonb_build_object(
                          'posto', v.posto,
                          'paese', c.paese,
                          'punti', case when v_svelato
                                     then private.punti_posto(v.posto, v.canzone, s.risultato) end)
                          order by v.posto)
                   from public.voti_top5 v
                   join public.canzoni c on c.id = v.canzone
                   join public.edizioni_segreti s on s.edizione = v.edizione
                  where v.edizione = p_edizione and v.persona = p.id),
               'totale', case when v_svelato then
                 (select t.punti from private.punti_top5(p_edizione) t where t.persona = p.id) end)
        from public.persone p where p.id = v_corrente),
    'classifica', (
      select coalesce(jsonb_agg(
               private.mini(p_edizione, p) || jsonb_build_object('posto', r.posto, 'punti', r.punti)
               order by r.posto, p.nome, p.id), '[]')
        -- Il posto è fra i soli svelati: quello vero direbbe quanti altri stanno sopra.
        from (select t.persona, t.punti, rank() over (order by t.posto) as posto
                from private.classifica_top5(p_edizione) t where t.persona = any (v_svelati)) r
        join public.persone p on p.id = r.persona),
    'restanti', (
      select coalesce(jsonb_agg(private.mini(p_edizione, p) order by p.nome, p.id), '[]')
        from private.punti_top5(p_edizione) t join public.persone p on p.id = t.persona
       where t.persona <> all (v_svelati) and t.persona is distinct from v_corrente));
end $$;

create or replace function private.vista_piatti(p_edizione uuid, p_passi jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_mostrati uuid[] := array(
    select (x ->> 'piatto')::uuid from jsonb_array_elements(p_passi) with ordinality as e(x, n)
     where x ->> 'azione' = 'piatto' order by n);
  v_svelati uuid[] := array(
    select (x ->> 'piatto')::uuid from jsonb_array_elements(p_passi) as e(x) where x ->> 'azione' = 'svela');
  v_numero int := cardinality(v_mostrati);
  v_piatto uuid := v_mostrati[v_numero];
  v_svelato boolean := coalesce(v_piatto = any (v_svelati), false);
begin
  return jsonb_build_object(
    'numero', v_numero,
    'totale', (select count(*) from public.piatti p where p.edizione = p_edizione),
    'nome', coalesce((select p.nome from public.piatti p where p.id = v_piatto), ''),
    'opzioni', (
      select coalesce(jsonb_agg(o.testo order by o.ordine), '[]')
        from public.piatti_opzioni o where o.piatto = v_piatto),
    'misterioso', (
      select o.testo from public.piatti_segreti s join public.piatti_opzioni o on o.id = s.opzione
       where s.piatto = v_piatto and v_svelato),
    'indovinato', (
      select coalesce(jsonb_agg(private.mini(p_edizione, p) order by p.nome, p.id), '[]')
        from private.risposte_valide(p_edizione) r join public.persone p on p.id = r.persona
       where r.piatto = v_piatto and r.giusta and v_svelato),
    'classifica', (
      select coalesce(jsonb_agg(
               private.mini(p_edizione, p) || jsonb_build_object('posto', c.posto, 'punti', c.punti)
               order by c.posto, p.nome, p.id), '[]')
        from (select r.persona,
                     count(*) filter (where r.giusta) * e.punti_piatto as punti,
                     rank() over (order by count(*) filter (where r.giusta) desc) as posto
                from private.risposte_valide(p_edizione) r join public.edizioni e on e.id = p_edizione
               where r.piatto = any (v_svelati)
               group by r.persona, e.punti_piatto) c
        join public.persone p on p.id = c.persona));
end $$;

create or replace function private.vista_finale(p_edizione uuid, p_passi jsonb) returns jsonb
language sql stable set search_path = '' as $$
  with righe as (
    -- Ogni «prossimo» svela un totale, dal più basso: i pari merito stanno sullo stesso gradino.
    -- A edizione conclusa si vede tutto, anche se una correzione del risultato crea posti nuovi.
    select c.*, private.mini(p_edizione, p) as mini, p.nome,
           e.stato = 'conclusa' or dense_rank() over (order by c.totale)
             <= jsonb_array_length(private.passi_di(p_passi, '{finale}')) - 1 as svelato
      from private.classifica(p_edizione) c
      join public.persone p on p.id = c.persona
      join public.edizioni e on e.id = p_edizione)
  select jsonb_build_object(
    'svelati', coalesce(jsonb_agg(
      mini || jsonb_build_object('posto', posto, 'punti', totale,
                                 'puntiTop5', punti_top5, 'puntiGioco2', punti_gioco2)
      order by posto, nome, persona) filter (where svelato), '[]'),
    'mancanti', count(*) filter (where not svelato),
    'vincitori', coalesce(jsonb_agg(mini order by nome, persona)
      filter (where svelato and posto = 1), '[]'))
    from righe
$$;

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
             'persona', p.id, 'nome', p.nome,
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
     order by u.punteggio desc, p.nome, p.id);
end $$;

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
               'persona', p.id, 'nome', p.nome,
               'presente', r.presente,
               'punti_top5', r.punti_top5, 'posto_top5', r.posto_top5,
               'punti_gioco2', r.punti_gioco2, 'nome_gioco2', r.nome_gioco2,
               'totale', r.totale, 'posto', r.posto)
               order by p.nome, p.id), '[]')
        from public.risultati r join public.persone p on p.id = r.persona
       where r.edizione = p_edizione),
    'voti_top5', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'persona', p.id, 'posto', t.posto,
               'paese', c.paese, 'artista', c.artista, 'titolo', c.titolo,
               'punti', private.punti_posto(t.posto, t.canzone, v_risultato))
               order by p.nome, p.id, t.posto), '[]')
        from public.voti_top5 t
        join public.persone p on p.id = t.persona
        join public.canzoni c on c.id = t.canzone
       where t.edizione = p_edizione),
    'voti_piatti', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'persona', p.id, 'piatto', pi.nome, 'risposta', o.testo, 'giusta', o.id = s.opzione)
               order by p.nome, p.id, pi.ordine), '[]')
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

revoke execute on function private.cambia_nickname(uuid, text) from public, anon, authenticated;

revoke execute on function public.entra(text, text, text), public.rinomina_persona(uuid, text) from public, anon;
grant execute on function public.entra(text, text, text), public.rinomina_persona(uuid, text) to authenticated;
