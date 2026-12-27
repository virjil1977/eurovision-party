-- Il gioco dei piatti: risponde solo chi è alla festa, la regia prepara i piatti uno per uno e il gran finale
-- unisce le classifiche dei due giochi una persona alla volta.
-- Errori: solo_alla_festa (nuovo), non_autorizzato, dati_non_validi, edizione_conclusa, show_iniziato,
-- ingrediente_gia_dichiarato, piatti_gia_votati, votazione_chiusa, voto_gia_chiuso.

-- Tabelle ---------------------------------------------------------------

-- Rimandabile come in canzoni: i piatti si scambiano il posto e si controlla a fine istruzione.
alter table public.piatti drop constraint piatti_edizione_ordine_key;
alter table public.piatti add constraint piatti_edizione_ordine_key unique (edizione, ordine) deferrable;

-- Un punto a piatto, non più quattro. Dove il gioco è già partito, o la serata è salvata, i punti restano quelli.
alter table public.edizioni alter column punti_piatto set default 1;
update public.edizioni e set punti_piatto = 1
 where e.punti_piatto = 4 and e.stato <> 'conclusa' and not private.show_iniziato(e.id, 'avvia_piatti');

-- Voto ------------------------------------------------------------------

-- Come nella 002, con in più il controllo sulla presenza: ai piatti si gioca solo alla festa.
-- Restituisce la persona che chiama, se in questo momento può votare a quel gioco.
-- I due blocchi, sempre nell'ordine edizione → persona, impediscono che un voto arrivi dopo la
-- chiusura della regia o dello stesso ospite da un altro telefono. Non toglierli: PGlite ha un
-- solo collegamento e nessun test se ne accorgerebbe.
create or replace function private.esigi_voto_aperto(p_edizione uuid, p_gioco text) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_edizione public.edizioni;
  v_mia public.partecipazioni;
begin
  select * into v_edizione from public.edizioni where id = p_edizione for share;
  select * into v_mia from public.partecipazioni
   where edizione = p_edizione and persona = private.mia_persona() for update;
  if not found then raise exception 'non_autorizzato'; end if;
  if p_gioco = 'piatti' and not v_mia.presente then raise exception 'solo_alla_festa'; end if;
  if v_edizione.stato <> 'in_corso'
     or not (case p_gioco when 'top5' then v_edizione.top5_aperta else v_edizione.piatti_aperta end) then
    raise exception 'votazione_chiusa';
  end if;
  if (case p_gioco when 'top5' then v_mia.top5_chiuso else v_mia.piatti_chiuso end) then
    raise exception 'voto_gia_chiuso';
  end if;
  return v_mia.persona;
end $$;

-- Regia -----------------------------------------------------------------

-- Come nella 002, ma le possibilità sono sempre cinque e il blocco vale piatto per piatto: contano le risposte a
-- quello, non a tutti. Piatti nuovi finché il gioco non parte.
create or replace function public.salva_piatto(p_edizione uuid, p_piatto jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_id uuid;
  v_misterioso text;
  v_ingredienti text[];
  v_possibili text[];
  v_partito boolean;
  v_bloccato boolean;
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
     or cardinality(v_possibili) <> 5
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

  v_partito := private.show_iniziato(p_edizione, 'avvia_piatti');
  if r.id is null then
    if v_partito then raise exception 'show_iniziato'; end if;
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
  v_bloccato := v_partito or exists (select 1 from public.voti_piatti where piatto = v_id);
  if v_bloccato and not (v_stesse and exists (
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

-- Cambia il tipo restituito, quindi si ricrea: ora toglie anche le risposte a quel piatto e dà la foto da cancellare.
drop function public.elimina_piatto(uuid);
create function public.elimina_piatto(p_piatto uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_edizione uuid;
  v_immagine text;
begin
  perform private.esigi_host();
  select edizione into v_edizione from public.piatti where id = p_piatto;
  perform private.edizione_da_cambiare(v_edizione);
  if private.show_iniziato(v_edizione, 'avvia_piatti') then raise exception 'show_iniziato'; end if;
  delete from public.voti_piatti where piatto = p_piatto;
  delete from public.piatti where id = p_piatto returning immagine into v_immagine;
  -- Eliminato da un'altra pagina mentre si aspettava il blocco.
  if not found then raise exception 'dati_non_validi'; end if;

  update public.piatti p set ordine = n.ordine
    from (select id, row_number() over (order by ordine) as ordine
            from public.piatti where edizione = v_edizione) n
   where p.id = n.id and p.ordine <> n.ordine;
  return private.da_cancellare(p_piatti => array_remove(array[v_immagine], null));
end $$;

-- Dipendeva dall'intera serata: ora il blocco è di ogni piatto.
drop function private.piatti_bloccati(uuid);

-- L'elenco completo, nel nuovo ordine.
create function public.ordina_piatti(p_edizione uuid, p_piatti uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.esigi_host();
  perform private.edizione_da_cambiare(p_edizione);
  -- Diverso se manca un piatto, se uno è ripetuto o nullo o se è di un'altra edizione.
  if p_piatti is null
     or array(select x from unnest(p_piatti) as x order by x)
        <> array(select id from public.piatti where edizione = p_edizione order by id) then
    raise exception 'dati_non_validi';
  end if;
  update public.piatti p set ordine = n.ordine
    from unnest(p_piatti) with ordinality as n(id, ordine)
   where p.id = n.id;
end $$;

-- Null la toglie. Restituisce il file di prima, da cancellare. Anche a gioco partito.
create function public.imposta_foto_piatto(p_piatto uuid, p_percorso text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_edizione uuid;
  v_prima text;
begin
  perform private.esigi_host();
  select edizione into v_edizione from public.piatti where id = p_piatto;
  perform private.edizione_da_cambiare(v_edizione);
  if p_percorso is not null and not (
    private.percorso_valido('piatti', p_percorso)
    and starts_with(p_percorso, v_edizione || '/')
    and exists (select 1 from storage.objects o where o.bucket_id = 'piatti' and o.name = p_percorso)) then
    raise exception 'dati_non_validi';
  end if;
  select immagine into v_prima from public.piatti where id = p_piatto;
  update public.piatti set immagine = p_percorso where id = p_piatto;
  if not found then raise exception 'dati_non_validi'; end if;
  return private.da_cancellare(
    p_piatti => case when v_prima <> coalesce(p_percorso, '') then array[v_prima] else '{}' end);
end $$;

-- Riammettere i piatti apre subito le risposte, salvo a gioco già partito; la top 5 resta chiusa e si riapre a mano.
-- Escludere un gioco ne chiude la votazione. Se il gioco è già così, nessun effetto; ma da avvia_finale in poi
-- risponde show_iniziato anche in quel caso.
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
    update public.edizioni
       set piatti_esclusa = p_escluso,
           piatti_aperta = not p_escluso and not private.show_iniziato(p_edizione, 'avvia_piatti')
     where id = p_edizione;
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

-- Punteggi --------------------------------------------------------------

-- Le risposte di chi è alla festa, anche se non a tutti i piatti.
create or replace function private.risposte_valide(p_edizione uuid)
returns table (persona uuid, piatto uuid, giusta boolean)
language sql stable set search_path = '' as $$
  select v.persona, v.piatto, v.opzione = s.opzione
    from public.voti_piatti v
    join public.partecipazioni pa on pa.edizione = v.edizione and pa.persona = v.persona and pa.presente
    join public.piatti_segreti s on s.piatto = v.piatto
   where v.edizione = p_edizione
$$;

-- Solo i presenti: chi è da casa gioca alla sola top 5. punti_piatti() li distingue già.
-- Gioco non fatto: 0. Gioco escluso: null. Chi non ha giocato a nessuno dei due non c'è.
create or replace function private.classifica(p_edizione uuid)
returns table (persona uuid, punti_top5 int, punti_gioco2 int, totale int, posto int)
language sql stable set search_path = '' as $$
  select x.persona, x.uno, x.due, x.totale, rank() over (order by x.totale desc)::int
    from (
      select coalesce(t.persona, g.persona) as persona,
             case when not e.top5_esclusa then coalesce(t.punti, 0) end as uno,
             case when not e.piatti_esclusa then coalesce(g.punti, 0) end as due,
             coalesce(t.punti, 0) + coalesce(g.punti, 0) as totale
        from (select p.* from private.punti_top5(p_edizione) p
                join public.partecipazioni pa on pa.edizione = p_edizione and pa.persona = p.persona and pa.presente
               where not (select top5_esclusa from public.edizioni where id = p_edizione)) t
        full join (select p.* from private.punti_piatti(p_edizione) p
                    where not (select piatti_esclusa from public.edizioni where id = p_edizione)) g
          on g.persona = t.persona
        join public.edizioni e on e.id = p_edizione) x
$$;

-- L'unione delle classifiche: si parte da quella Eurovision fra i presenti e ogni «prossimo» unisce una persona,
-- scritta nel passo. A edizione conclusa sono unite tutte.
create function private.unione(p_edizione uuid, p_passi jsonb)
returns table (persona uuid, partenza int, punti_top5 int, punti_gioco2 int, totale int, unito boolean)
language sql stable set search_path = '' as $$
  select c.persona, rank() over (order by coalesce(c.punti_top5, 0) desc)::int, c.punti_top5, c.punti_gioco2, c.totale,
         e.stato = 'conclusa'
           or p_passi @> jsonb_build_array(jsonb_build_object('azione', 'prossimo', 'persona', c.persona))
    from private.classifica(p_edizione) c join public.edizioni e on e.id = p_edizione
$$;

-- Stato -----------------------------------------------------------------

-- Come nella 003, ma fase e ultima azione vengono dall'ultimo passo di un gioco non escluso: spento quello giocato
-- per ultimo, la TV torna all'altro. In più il finale va avanti una persona alla volta e si può ricominciare.
-- a_meta è il gioco avviato, non finito e non escluso: al massimo uno.
create or replace function private.stato_show(
  p_edizione uuid,
  out versione int, out passi jsonb, out fase text, out a_meta text,
  out top5_finito boolean, out piatti_finito boolean, out azioni text[])
language plpgsql stable set search_path = '' as $$
declare
  v public.edizioni;
  v_ultimo jsonb;
  v_top5 boolean;
  v_piatti boolean;
  v_libero boolean;
begin
  select * into v from public.edizioni e where e.id = p_edizione;
  if not found then raise exception 'dati_non_validi'; end if;
  select s.versione, s.passi into versione, passi from public.show s where s.edizione = p_edizione;
  versione := coalesce(versione, 0);
  passi := coalesce(passi, '[]');
  v_ultimo := private.passi_di(passi, array[
    'finale', case when not v.top5_esclusa then 'top5' end, case when not v.piatti_esclusa then 'piatti' end]) -> -1;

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
  fase := coalesce(v_ultimo ->> 'gioco', 'fermo');

  -- Si avvia solo a serata in corso; ciò che è già avviato prosegue anche se la regia la rimette in preparazione.
  v_libero := v.stato = 'in_corso' and a_meta is null and fase <> 'finale';
  azioni := array(
    select a.nome from (values
      (1, 'avvia_top5', v_libero and not v_top5 and not v.top5_esclusa
        and exists (select 1 from private.punti_top5(p_edizione))
        and exists (select 1 from public.edizioni_segreti s
                     where s.edizione = p_edizione and s.risultato is not null)),
      (2, 'scegli', a_meta = 'top5' and v_ultimo ->> 'azione' <> 'scegli'),
      (3, 'mostra', a_meta = 'top5' and v_ultimo ->> 'azione' = 'scegli'),
      -- Una risposta comporta almeno un piatto, e salva_piatto() scrive solo piatti completi.
      (4, 'avvia_piatti', v_libero and not v_piatti and not v.piatti_esclusa
        and exists (select 1 from private.punti_piatti(p_edizione))),
      (5, 'piatto', a_meta = 'piatti' and v_ultimo ->> 'azione' <> 'piatto'),
      (6, 'svela', a_meta = 'piatti' and v_ultimo ->> 'azione' = 'piatto'),
      -- Il finale somma i due giochi: senza quello dell'anno la serata finisce con la top 5.
      (7, 'avvia_finale', v_libero and not v.piatti_esclusa and piatti_finito
        and (v.top5_esclusa or top5_finito)),
      (8, 'prossimo', fase = 'finale'
        and exists (select 1 from private.unione(p_edizione, passi) u where not u.unito)),
      (9, 'indietro', fase <> 'fermo'),
      (10, 'ricomincia', a_meta is not null or (fase = 'finale' and v_ultimo ->> 'azione' = 'prossimo'))
    ) as a(n, nome, permessa)
    where a.permessa and v.stato <> 'conclusa'
    order by a.n);
end $$;

-- Vista -----------------------------------------------------------------

-- Come nella 009, con in più la foto; in classifica c'è da subito chi ha risposto, ma contano i soli piatti svelati.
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
    'immagine', (select p.immagine from public.piatti p where p.id = v_piatto),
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
                     count(*) filter (where r.giusta and r.piatto = any (v_svelati)) * e.punti_piatto as punti,
                     rank() over (order by count(*) filter (where r.giusta and r.piatto = any (v_svelati)) desc) as posto
                from private.risposte_valide(p_edizione) r join public.edizioni e on e.id = p_edizione
               group by r.persona, e.punti_piatto) c
        join public.persone p on p.id = c.persona));
end $$;

-- Tutti hanno il posto di adesso, perché chi non è ancora unito può essere superato; i punti del gioco e il totale
-- si leggono solo per chi è già unito.
create or replace function private.vista_finale(p_edizione uuid, p_passi jsonb) returns jsonb
language sql stable set search_path = '' as $$
  with righe as (
    select x.*, rank() over (order by x.punti desc) as posto, private.mini(p_edizione, p) as mini, p.nome
      from (select u.*, case when u.unito then u.totale else coalesce(u.punti_top5, 0) end as punti
              from private.unione(p_edizione, p_passi) u) x
      join public.persone p on p.id = x.persona)
  select jsonb_build_object(
    'righe', coalesce(jsonb_agg(
      mini || jsonb_build_object('posto', posto, 'punti', punti, 'partenza', partenza, 'puntiTop5', punti_top5,
                                 'puntiGioco2', case when unito then punti_gioco2 end, 'unito', unito)
      order by posto, nome, persona), '[]'),
    -- Dopo avvia_finale e prima di «prossimo» l'ultimo passo non ha persona.
    'corrente', private.passi_di(p_passi, '{finale}') -> -1 ->> 'persona',
    'mancanti', count(*) filter (where not unito))
    from righe
$$;

-- Azioni ----------------------------------------------------------------

-- Come nella 003, con «prossimo» che annota chi unisce e «ricomincia» anche nel finale.
create or replace function public.show_azione(p_edizione uuid, p_versione int, p_azione text, p_persona uuid default null)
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
    when p_azione in ('indietro', 'ricomincia') then coalesce(s.a_meta, s.fase)
    else 'nessuno' end;
  if v_gioco = 'nessuno' then raise exception 'dati_non_validi'; end if;
  if p_azione <> all (s.azioni) then raise exception 'azione_non_permessa'; end if;

  -- I passi dei giochi esclusi vanno in testa e non si toccano.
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
      v_persona := (v_passi -> -1 ->> 'persona')::uuid;
    elsif p_azione = 'piatto' then
      -- Si annota quale piatto è: se la regia ne cambia l'ordine, quelli già visti restano quelli.
      select p.id into v_piatto from public.piatti p
       where p.edizione = p_edizione
         and not s.passi @> jsonb_build_array(jsonb_build_object('azione', 'svela', 'piatto', p.id))
       order by p.ordine limit 1;
    elsif p_azione = 'svela' then
      v_piatto := (v_passi -> -1 ->> 'piatto')::uuid;
    elsif p_azione = 'prossimo' then
      -- Dall'ultimo al primo della partenza. Si annota chi è: se la regia lo rinomina, chi è già unito resta quello.
      select u.persona into v_persona
        from private.unione(p_edizione, s.passi) u join public.persone p on p.id = u.persona
       where not u.unito
       order by u.partenza desc, p.nome desc, p.id desc limit 1;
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

-- Accessi ---------------------------------------------------------------

revoke execute on function private.unione(uuid, jsonb) from public, anon, authenticated;

revoke execute on function
  public.elimina_piatto(uuid),
  public.ordina_piatti(uuid, uuid[]),
  public.imposta_foto_piatto(uuid, text)
  from public, anon;
grant execute on function
  public.elimina_piatto(uuid),
  public.ordina_piatti(uuid, uuid[]),
  public.imposta_foto_piatto(uuid, text)
  to authenticated;
