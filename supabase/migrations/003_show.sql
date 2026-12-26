-- Punteggi e show. La posizione dello show è l'elenco dei passi fatti: tutto il resto si ricava da lì.
-- Errori nuovi: show_iniziato, azione_non_permessa.

-- Passi: {gioco, azione, persona?, piatto?}, in ordine. Qui non si scrivono punti né voti: la regia
-- può anche giocare. Persona e piatto stanno nel jsonb e non in chiavi esterne, che lascerebbero
-- un segno (xmax) sulle righe che gli ospiti leggono.
-- I passi di un gioco stanno sempre di seguito e quelli del gioco a metà per ultimi. I passi di un
-- gioco escluso restano, ma non contano: servono a non riaprire quel voto e a riprendere da lì.
create table public.show (
  edizione uuid primary key references public.edizioni on delete cascade,
  versione int not null default 0,
  passi jsonb not null default '[]'
);

-- Punteggi --------------------------------------------------------------

create function private.punti_posto(p_posto int, p_canzone uuid, p_risultato uuid[]) returns int
language sql immutable set search_path = '' as $$
  select case when p_canzone = p_risultato[p_posto] then (array[12, 10, 8, 7, 6])[p_posto] else 0 end
$$;

-- Solo voti completi, chiusi o no dall'ospite.
create function private.punti_top5(p_edizione uuid) returns table (persona uuid, punti int)
language sql stable set search_path = '' as $$
  select v.persona, sum(private.punti_posto(v.posto, v.canzone, s.risultato))::int
    from public.voti_top5 v join public.edizioni_segreti s on s.edizione = v.edizione
   where v.edizione = p_edizione
   group by v.persona
  having count(*) = 5
$$;

-- Tutti i voti validi, presenti e da casa. Non guarda se il gioco è escluso.
create function private.classifica_top5(p_edizione uuid) returns table (persona uuid, punti int, posto int)
language sql stable set search_path = '' as $$
  select t.persona, t.punti, rank() over (order by t.punti desc)::int
    from private.punti_top5(p_edizione) t
$$;

-- Le risposte di chi ha risposto a tutti i piatti.
create function private.risposte_valide(p_edizione uuid)
returns table (persona uuid, piatto uuid, giusta boolean)
language sql stable set search_path = '' as $$
  select v.persona, v.piatto, v.opzione = s.opzione
    from public.voti_piatti v join public.piatti_segreti s on s.piatto = v.piatto
   where v.edizione = p_edizione
     and (select count(*) from public.voti_piatti w where w.edizione = v.edizione and w.persona = v.persona)
       = (select count(*) from public.piatti p where p.edizione = v.edizione)
$$;

create function private.punti_piatti(p_edizione uuid) returns table (persona uuid, punti int)
language sql stable set search_path = '' as $$
  select r.persona, (count(*) filter (where r.giusta) * e.punti_piatto)::int
    from private.risposte_valide(p_edizione) r join public.edizioni e on e.id = p_edizione
   group by r.persona, e.punti_piatto
$$;

-- Gioco non fatto: 0. Gioco escluso: null. Chi non ha giocato a nessuno dei due non c'è.
create function private.classifica(p_edizione uuid)
returns table (persona uuid, punti_top5 int, punti_gioco2 int, totale int, posto int)
language sql stable set search_path = '' as $$
  select x.persona, x.uno, x.due, x.totale, rank() over (order by x.totale desc)::int
    from (
      select coalesce(t.persona, g.persona) as persona,
             case when not e.top5_esclusa then coalesce(t.punti, 0) end as uno,
             case when not e.piatti_esclusa then coalesce(g.punti, 0) end as due,
             coalesce(t.punti, 0) + coalesce(g.punti, 0) as totale
        from (select p.* from private.punti_top5(p_edizione) p
               where not (select top5_esclusa from public.edizioni where id = p_edizione)) t
        full join (select p.* from private.punti_piatti(p_edizione) p
                    where not (select piatti_esclusa from public.edizioni where id = p_edizione)) g
          on g.persona = t.persona
        join public.edizioni e on e.id = p_edizione) x
$$;

-- Stato -----------------------------------------------------------------

-- Conta che il passo ci sia, non a che punto è lo show: vale anche a gioco finito o escluso.
create function private.show_iniziato(p_edizione uuid, p_azione text) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.show s
     where s.edizione = p_edizione
       and s.passi @> jsonb_build_array(jsonb_build_object('azione', p_azione)))
$$;

create function private.passi_di(p_passi jsonb, p_giochi text[]) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(x order by n), '[]')
    from jsonb_array_elements(p_passi) with ordinality as e(x, n)
   where x ->> 'gioco' = any (p_giochi)
$$;

-- a_meta è il gioco avviato, non finito e non escluso: al massimo uno.
create function private.stato_show(
  p_edizione uuid,
  out versione int, out passi jsonb, out fase text, out a_meta text,
  out top5_finito boolean, out piatti_finito boolean, out azioni text[])
language plpgsql stable set search_path = '' as $$
declare
  v public.edizioni;
  v_ultimo text;
  v_top5 boolean;
  v_piatti boolean;
  v_libero boolean;
begin
  select * into v from public.edizioni e where e.id = p_edizione;
  if not found then raise exception 'dati_non_validi'; end if;
  select s.versione, s.passi into versione, passi from public.show s where s.edizione = p_edizione;
  versione := coalesce(versione, 0);
  passi := coalesce(passi, '[]');
  v_ultimo := passi -> -1 ->> 'azione';

  v_top5 := passi @> '[{"azione": "avvia_top5"}]';
  v_piatti := passi @> '[{"azione": "avvia_piatti"}]';
  top5_finito := v_top5 and not exists (
    select 1 from private.punti_top5(p_edizione) t
     where not passi @> jsonb_build_array(jsonb_build_object('azione', 'mostra', 'persona', t.persona)));
  piatti_finito := v_piatti and not exists (
    select 1 from public.piatti p
     where p.edizione = p_edizione
       and not passi @> jsonb_build_array(jsonb_build_object('azione', 'svela', 'piatto', p.id)));

  a_meta := case
    when v_top5 and not top5_finito and not v.top5_esclusa then 'top5'
    when v_piatti and not piatti_finito and not v.piatti_esclusa then 'piatti' end;
  -- A gioco finito la fase resta quella: la TV tiene l'ultima schermata.
  fase := coalesce(passi -> -1 ->> 'gioco', 'fermo');
  if (fase = 'top5' and v.top5_esclusa) or (fase = 'piatti' and v.piatti_esclusa) then
    fase := 'fermo';
  end if;

  -- Si avvia solo a serata in corso; ciò che è già avviato prosegue anche se la regia la rimette in preparazione.
  v_libero := v.stato = 'in_corso' and a_meta is null and fase <> 'finale';
  azioni := array(
    select a.nome from (values
      (1, 'avvia_top5', v_libero and not v_top5 and not v.top5_esclusa
        and exists (select 1 from private.punti_top5(p_edizione))
        and exists (select 1 from public.edizioni_segreti s
                     where s.edizione = p_edizione and s.risultato is not null)),
      (2, 'scegli', a_meta = 'top5' and v_ultimo <> 'scegli'),
      (3, 'mostra', a_meta = 'top5' and v_ultimo = 'scegli'),
      -- Un voto valido comporta almeno un piatto, e salva_piatto() scrive solo piatti completi.
      (4, 'avvia_piatti', v_libero and not v_piatti and not v.piatti_esclusa
        and exists (select 1 from private.punti_piatti(p_edizione))),
      (5, 'piatto', a_meta = 'piatti' and v_ultimo <> 'piatto'),
      (6, 'svela', a_meta = 'piatti' and v_ultimo = 'piatto'),
      -- Il finale somma i due giochi: senza quello dell'anno la serata finisce con la top 5.
      (7, 'avvia_finale', v_libero and not v.piatti_esclusa and piatti_finito
        and (v.top5_esclusa or top5_finito)),
      (8, 'prossimo', fase = 'finale' and
        (select count(distinct c.totale) from private.classifica(p_edizione) c)
          > jsonb_array_length(private.passi_di(passi, '{finale}')) - 1),
      (9, 'indietro', fase <> 'fermo' or (v_top5 and not v.top5_esclusa) or (v_piatti and not v.piatti_esclusa)),
      (10, 'ricomincia', a_meta is not null)
    ) as a(n, nome, permessa)
    where a.permessa and v.stato <> 'conclusa'
    order by a.n);
end $$;

-- Salva i passi e aggiorna ciò che vedono i telefoni. Va chiamata con l'edizione già bloccata.
create function private.scrivi_show(p_edizione uuid, p_passi jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  s record;
  v_rivelazione text;
begin
  insert into public.show as sh (edizione, versione, passi) values (p_edizione, 1, p_passi)
  on conflict (edizione) do update set versione = sh.versione + 1, passi = excluded.passi;

  select * into s from private.stato_show(p_edizione);
  v_rivelazione := case when s.fase = 'finale' then 'finale' else s.a_meta end;
  -- Solo se cambia qualcosa: gli ospiti non devono accorgersi di ogni passo.
  update public.edizioni e
     set in_rivelazione = v_rivelazione, piatti_svelati = s.piatti_finito
   where e.id = p_edizione
     and (e.in_rivelazione, e.piatti_svelati) is distinct from (v_rivelazione, s.piatti_finito);
end $$;

-- Vista -----------------------------------------------------------------

create function private.mini(p_edizione uuid, p public.persone) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'nome', p.nome, 'cognome', p.cognome, 'foto', p.foto,
    'presente', (select pa.presente from public.partecipazioni pa
                  where pa.edizione = p_edizione and pa.persona = p.id))
$$;

create function private.vista_top5(p_edizione uuid, p_passi jsonb) returns jsonb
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
               order by r.posto, p.cognome, p.nome, p.id), '[]')
        -- Il posto è fra i soli svelati: quello vero direbbe quanti altri stanno sopra.
        from (select t.persona, t.punti, rank() over (order by t.posto) as posto
                from private.classifica_top5(p_edizione) t where t.persona = any (v_svelati)) r
        join public.persone p on p.id = r.persona),
    'restanti', (
      select coalesce(jsonb_agg(private.mini(p_edizione, p) order by p.cognome, p.nome, p.id), '[]')
        from private.punti_top5(p_edizione) t join public.persone p on p.id = t.persona
       where t.persona <> all (v_svelati) and t.persona is distinct from v_corrente));
end $$;

create function private.vista_piatti(p_edizione uuid, p_passi jsonb) returns jsonb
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
      select coalesce(jsonb_agg(private.mini(p_edizione, p) order by p.cognome, p.nome, p.id), '[]')
        from private.risposte_valide(p_edizione) r join public.persone p on p.id = r.persona
       where r.piatto = v_piatto and r.giusta and v_svelato),
    'classifica', (
      select coalesce(jsonb_agg(
               private.mini(p_edizione, p) || jsonb_build_object('posto', c.posto, 'punti', c.punti)
               order by c.posto, p.cognome, p.nome, p.id), '[]')
        from (select r.persona,
                     count(*) filter (where r.giusta) * e.punti_piatto as punti,
                     rank() over (order by count(*) filter (where r.giusta) desc) as posto
                from private.risposte_valide(p_edizione) r join public.edizioni e on e.id = p_edizione
               where r.piatto = any (v_svelati)
               group by r.persona, e.punti_piatto) c
        join public.persone p on p.id = c.persona));
end $$;

create function private.vista_finale(p_edizione uuid, p_passi jsonb) returns jsonb
language sql stable set search_path = '' as $$
  with righe as (
    -- Ogni «prossimo» svela un totale, dal più basso: i pari merito stanno sullo stesso gradino.
    -- A edizione conclusa si vede tutto, anche se una correzione del risultato crea posti nuovi.
    select c.*, private.mini(p_edizione, p) as mini, p.cognome, p.nome,
           e.stato = 'conclusa' or dense_rank() over (order by c.totale)
             <= jsonb_array_length(private.passi_di(p_passi, '{finale}')) - 1 as svelato
      from private.classifica(p_edizione) c
      join public.persone p on p.id = c.persona
      join public.edizioni e on e.id = p_edizione)
  select jsonb_build_object(
    'svelati', coalesce(jsonb_agg(
      mini || jsonb_build_object('posto', posto, 'punti', totale,
                                 'puntiTop5', punti_top5, 'puntiGioco2', punti_gioco2)
      order by posto, cognome, nome, persona) filter (where svelato), '[]'),
    'mancanti', count(*) filter (where not svelato),
    'vincitori', coalesce(jsonb_agg(mini order by cognome, nome, persona)
      filter (where svelato and posto = 1), '[]'))
    from righe
$$;

create function private.vista_show(p_edizione uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  s record;
begin
  select * into s from private.stato_show(p_edizione);
  return jsonb_build_object(
      'versione', s.versione, 'fase', s.fase, 'azioni', s.azioni,
      'top5Finito', s.top5_finito, 'piattiFinito', s.piatti_finito)
    || case s.fase
         when 'top5' then jsonb_build_object('top5', private.vista_top5(p_edizione, s.passi))
         when 'piatti' then jsonb_build_object('piatti', private.vista_piatti(p_edizione, s.passi))
         when 'finale' then jsonb_build_object('finale', private.vista_finale(p_edizione, s.passi))
         else '{}' end;
end $$;

-- La regia (telecomando e TV) e chi partecipa a quell'edizione, che segue lo show dal telefono.
-- A chi partecipa non arriva ciò che serve solo al telecomando: le azioni e i concorrenti ancora da
-- svelare, che direbbero in anticipo chi ha votato. Il resto della vista è già solo ciò che è svelato.
create function public.show_vista(p_edizione uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.sono_host() then return private.vista_show(p_edizione); end if;
  if not private.partecipo(p_edizione) then raise exception 'non_autorizzato'; end if;
  -- Fuori dalla fase top5 jsonb_set non aggiunge nulla.
  return jsonb_set(private.vista_show(p_edizione) || '{"azioni": []}', '{top5,restanti}', '[]');
end $$;

-- Azioni ----------------------------------------------------------------

create function public.show_azione(p_edizione uuid, p_versione int, p_azione text, p_persona uuid default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v public.edizioni;
  s record;
  v_gioco text;
  v_esclusi text[];
  v_passi jsonb;
  v_persona uuid;
  v_piatto uuid;
begin
  perform private.esigi_host();
  -- Il blocco sull'edizione mette in fila due tocchi insieme: il secondo trova la versione già
  -- cambiata. Non toglierlo: PGlite ha un solo collegamento e nessun test se ne accorgerebbe.
  v := private.edizione_da_cambiare(p_edizione);
  select * into s from private.stato_show(p_edizione);
  if p_versione is distinct from s.versione then return private.vista_show(p_edizione); end if;

  v_gioco := case
    when p_azione in ('avvia_top5', 'scegli', 'mostra') then 'top5'
    when p_azione in ('avvia_piatti', 'piatto', 'svela') then 'piatti'
    when p_azione in ('avvia_finale', 'prossimo') then 'finale'
    when p_azione in ('indietro', 'ricomincia') then s.a_meta
    else 'nessuno' end;
  if v_gioco = 'nessuno' then raise exception 'dati_non_validi'; end if;
  if p_azione <> all (s.azioni) then raise exception 'azione_non_permessa'; end if;

  -- I passi dei giochi esclusi vanno in testa: così l'ultimo passo è sempre uno che conta.
  v_esclusi := array_remove(array[
    case when v.top5_esclusa then 'top5' end, case when v.piatti_esclusa then 'piatti' end], null);
  v_passi := private.passi_di(s.passi, array(
    select g from unnest(array['top5', 'piatti', 'finale']) as g where g <> all (v_esclusi)));

  if p_azione = 'indietro' then
    v_passi := v_passi - (-1);
  elsif p_azione = 'ricomincia' then
    v_passi := (
      select jsonb_agg(x order by n) from jsonb_array_elements(v_passi) with ordinality as e(x, n)
       where x ->> 'gioco' <> v_gioco or x ->> 'azione' = 'avvia_' || v_gioco);
  else
    if p_azione = 'scegli' then
      select t.persona into v_persona from private.punti_top5(p_edizione) t
       where t.persona = p_persona
         and not s.passi @> jsonb_build_array(jsonb_build_object('azione', 'mostra', 'persona', t.persona));
      if not found then raise exception 'dati_non_validi'; end if;
    elsif p_azione = 'mostra' then
      v_persona := (s.passi -> -1 ->> 'persona')::uuid;
    elsif p_azione = 'piatto' then
      -- Si annota quale piatto è: se la regia ne cambia l'ordine, quelli già visti restano quelli.
      select p.id into v_piatto from public.piatti p
       where p.edizione = p_edizione
         and not s.passi @> jsonb_build_array(jsonb_build_object('azione', 'svela', 'piatto', p.id))
       order by p.ordine limit 1;
    elsif p_azione = 'svela' then
      v_piatto := (s.passi -> -1 ->> 'piatto')::uuid;
    elsif p_azione = 'avvia_top5' then
      update public.edizioni set top5_aperta = false where id = p_edizione;
    elsif p_azione = 'avvia_piatti' then
      update public.edizioni set piatti_aperta = false where id = p_edizione;
    end if;
    v_passi := v_passi || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'gioco', v_gioco, 'azione', p_azione, 'persona', v_persona, 'piatto', v_piatto)));
  end if;

  perform private.scrivi_show(p_edizione, private.passi_di(s.passi, v_esclusi) || v_passi);
  return private.vista_show(p_edizione);
end $$;

-- Funzioni già definite, con i controlli dello show ----------------------

-- Dal finale in poi chi era già entrato da casa non diventa più presente. Chi entra per la prima volta
-- con il codice della festa è comunque presente: lo decide entra().
create or replace function private.presenza_modificabile(p_edizione uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.edizioni where id = p_edizione and stato = 'in_corso')
     and not private.show_iniziato(p_edizione, 'avvia_finale')
$$;

-- Con il gioco avviato i piatti restano quelli, anche se chi aveva votato è stato rimosso.
create or replace function private.piatti_bloccati(p_edizione uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.voti_piatti where edizione = p_edizione)
      or private.show_iniziato(p_edizione, 'avvia_piatti')
$$;

create or replace function public.imposta_votazione(p_edizione uuid, p_gioco text, p_aperta boolean) returns void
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
  -- Niente voti dopo aver visto le risposte.
  if p_aperta and private.show_iniziato(p_edizione, 'avvia_' || p_gioco) then
    raise exception 'show_iniziato';
  end if;
  update public.edizioni
     set top5_aperta = case when p_gioco = 'top5' then p_aperta else top5_aperta end,
         piatti_aperta = case when p_gioco = 'piatti' then p_aperta else piatti_aperta end
   where id = p_edizione;
end $$;

-- In entrambi i versi la votazione del gioco resta chiusa: si riapre a mano. Se il gioco è già così, nessun
-- effetto; ma da avvia_finale in poi risponde show_iniziato anche in quel caso.
create or replace function public.escludi_gioco(p_edizione uuid, p_gioco text, p_escluso boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.edizioni;
  s record;
begin
  perform private.esigi_host();
  if p_gioco is null or p_gioco not in ('top5', 'piatti') or p_escluso is null then
    raise exception 'dati_non_validi';
  end if;
  v := private.edizione_da_cambiare(p_edizione);
  -- Cambierebbe totali già svelati.
  if private.show_iniziato(p_edizione, 'avvia_finale') then raise exception 'show_iniziato'; end if;
  if p_escluso = (case p_gioco when 'top5' then v.top5_esclusa else v.piatti_esclusa end) then return; end if;
  select * into s from private.stato_show(p_edizione);

  if p_gioco = 'top5' then
    update public.edizioni set top5_esclusa = p_escluso, top5_aperta = false where id = p_edizione;
  else
    update public.edizioni set piatti_esclusa = p_escluso, piatti_aperta = false where id = p_edizione;
  end if;
  if s.passi = '[]' then return; end if;

  -- Un gioco escluso a metà, se riammesso, riprende da dov'era: i suoi passi tornano in fondo.
  if not p_escluso
     and s.passi @> jsonb_build_array(jsonb_build_object('gioco', p_gioco))
     and not (case p_gioco when 'top5' then s.top5_finito else s.piatti_finito end) then
    if s.a_meta is not null then raise exception 'show_iniziato'; end if;
    s.passi := private.passi_di(s.passi, array_remove('{top5,piatti}', p_gioco))
            || private.passi_di(s.passi, array[p_gioco]);
  end if;
  perform private.scrivi_show(p_edizione, s.passi);
end $$;

create or replace function public.imposta_punti_piatto(p_edizione uuid, p_punti int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.esigi_host();
  if p_punti is null or p_punti not between 1 and 100 then raise exception 'dati_non_validi'; end if;
  perform private.edizione_da_cambiare(p_edizione);
  if private.show_iniziato(p_edizione, 'avvia_piatti') then raise exception 'show_iniziato'; end if;
  update public.edizioni set punti_piatto = p_punti where id = p_edizione;
end $$;

create or replace function public.imposta_risultato(p_edizione uuid, p_canzoni uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_stato text;
begin
  perform private.esigi_host();
  -- Anche a edizione conclusa, per correggere: quindi non edizione_da_cambiare().
  select stato into v_stato from public.edizioni where id = p_edizione for update;
  -- A show in corso cambierebbe punti già svelati.
  if v_stato <> 'conclusa' and private.show_iniziato(p_edizione, 'avvia_top5') then
    raise exception 'show_iniziato';
  end if;
  -- Cinque valori che corrispondono a cinque canzoni: nessuno ripetuto, nullo o di altre edizioni.
  if array_ndims(p_canzoni) is distinct from 1 or cardinality(p_canzoni) <> 5
     or (select count(*) from public.canzoni where edizione = p_edizione and id = any (p_canzoni)) <> 5 then
    raise exception 'dati_non_validi';
  end if;
  update public.edizioni_segreti set risultato = p_canzoni where edizione = p_edizione;
end $$;

create or replace function public.rimuovi_partecipante(p_edizione uuid, p_persona uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_passi jsonb;
begin
  perform private.esigi_host();
  perform private.edizione_da_cambiare(p_edizione);
  -- Cambierebbe posti già svelati.
  if private.show_iniziato(p_edizione, 'avvia_finale') then raise exception 'show_iniziato'; end if;
  delete from public.partecipazioni where edizione = p_edizione and persona = p_persona;
  if not found then raise exception 'dati_non_validi'; end if;

  -- I suoi passi se ne vanno con i suoi voti; se era l'ultimo da svelare, il gioco è finito.
  select jsonb_agg(x order by n) into v_passi
    from public.show s, jsonb_array_elements(s.passi) with ordinality as e(x, n)
   where s.edizione = p_edizione and x ->> 'persona' is distinct from p_persona::text;
  if v_passi is not null then perform private.scrivi_show(p_edizione, v_passi); end if;
end $$;

-- Accessi ---------------------------------------------------------------

alter table public.show enable row level security;
create policy leggi on public.show for select to authenticated
  using ((select private.sono_host()));
revoke all on public.show from anon, authenticated;
grant select on public.show to authenticated;

revoke execute on function
  private.punti_posto(int, uuid, uuid[]),
  private.punti_top5(uuid),
  private.classifica_top5(uuid),
  private.risposte_valide(uuid),
  private.punti_piatti(uuid),
  private.classifica(uuid),
  private.show_iniziato(uuid, text),
  private.passi_di(jsonb, text[]),
  private.stato_show(uuid),
  private.scrivi_show(uuid, jsonb),
  private.mini(uuid, public.persone),
  private.vista_top5(uuid, jsonb),
  private.vista_piatti(uuid, jsonb),
  private.vista_finale(uuid, jsonb),
  private.vista_show(uuid)
  from public, anon, authenticated;

revoke execute on function
  public.show_vista(uuid),
  public.show_azione(uuid, int, text, uuid)
  from public, anon;
grant execute on function
  public.show_vista(uuid),
  public.show_azione(uuid, int, text, uuid)
  to authenticated;
