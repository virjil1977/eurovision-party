-- Il Gioco della serata viene sempre dopo la classifica Eurovision e la sua classifica parte da lì: a ogni piatto svelato
-- si aggiungono i punti di chi ha indovinato, e dopo l'ultimo c'è il podio della serata. Non c'è più l'unione.
-- Errori: show_iniziato, show_non_finito, azione_non_permessa, dati_non_validi, edizione_conclusa, non_autorizzato.

-- Il nome ----------------------------------------------------------------

alter table public.edizioni alter column nome_gioco2 set default 'Gioco della serata';
update public.edizioni set nome_gioco2 = 'Gioco della serata' where stato <> 'conclusa' and nome_gioco2 = 'Ingrediente misterioso';

-- Stato -----------------------------------------------------------------

-- Come nella 012, senza il finale: i piatti si avviano solo a top 5 finita o esclusa.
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
    case when not v.top5_esclusa then 'top5' end, case when not v.piatti_esclusa then 'piatti' end]) -> -1;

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
  v_libero := v.stato = 'in_corso' and a_meta is null;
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
        and (v.top5_esclusa or top5_finito) and exists (select 1 from private.punti_piatti(p_edizione))),
      (5, 'piatto', a_meta = 'piatti' and v_ultimo ->> 'azione' <> 'piatto'),
      (6, 'svela', a_meta = 'piatti' and v_ultimo ->> 'azione' = 'piatto'),
      (7, 'indietro', fase <> 'fermo'),
      (8, 'ricomincia', a_meta is not null)
    ) as a(n, nome, permessa)
    where a.permessa and v.stato <> 'conclusa'
    order by a.n);
end $$;

create or replace function private.scrivi_show(p_edizione uuid, p_passi jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  s record;
begin
  insert into public.show as sh (edizione, versione, passi) values (p_edizione, 1, p_passi)
  on conflict (edizione) do update set versione = sh.versione + 1, passi = excluded.passi;

  select * into s from private.stato_show(p_edizione);
  -- Solo se cambia qualcosa: gli ospiti non devono accorgersi di ogni passo.
  update public.edizioni e
     set in_rivelazione = s.a_meta, piatti_svelati = s.piatti_finito
   where e.id = p_edizione
     and (e.in_rivelazione, e.piatti_svelati) is distinct from (s.a_meta, s.piatti_finito);
end $$;

-- Vista -----------------------------------------------------------------

-- La classifica comprende solo chi gioca la serata: i presenti, tolto chi non fa il gioco.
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
    -- Tutta la classifica Eurovision, con chi segue da casa e chi non gioca: serve solo prima del primo piatto.
    'eurovision', (
      select coalesce(jsonb_agg(
               private.mini(p_edizione, p) || jsonb_build_object('posto', c.posto, 'punti', c.punti)
               order by c.posto, p.nome, p.id), '[]')
        from private.classifica_top5(p_edizione) c join public.persone p on p.id = c.persona
        join public.edizioni e on e.id = p_edizione
       where v_numero = 0 and not e.top5_esclusa),
    'vale', (select e.punti_piatto from public.edizioni e where e.id = p_edizione),
    -- La serata: i punti Eurovision di chi gioca, più quelli dei soli piatti svelati.
    'classifica', (
      select coalesce(jsonb_agg(
               private.mini(p_edizione, p)
               || jsonb_build_object('posto', c.posto, 'punti', c.punti, 'puntiTop5', c.punti_top5)
               order by c.posto, p.nome, p.id), '[]')
        from (select x.*, rank() over (order by x.punti desc) as posto
                from (select s.persona, s.punti_top5,
                             coalesce(s.punti_top5, 0) + e.punti_piatto * (
                               select count(*) from private.risposte_valide(p_edizione) r
                                where r.persona = s.persona and r.giusta and r.piatto = any (v_svelati)) as punti
                        from private.classifica(p_edizione) s join public.edizioni e on e.id = p_edizione) x) c
        join public.persone p on p.id = c.persona));
end $$;

create or replace function private.vista_show(p_edizione uuid) returns jsonb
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
         else '{}' end;
end $$;

-- Azioni ----------------------------------------------------------------

-- Il blocco sull'edizione non va tolto: vedi la 012.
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
    when p_azione in ('indietro', 'ricomincia') then coalesce(s.a_meta, s.fase)
    else 'nessuno' end;
  if v_gioco = 'nessuno' then raise exception 'dati_non_validi'; end if;
  if p_azione <> all (s.azioni) then raise exception 'azione_non_permessa'; end if;

  -- I passi dei giochi esclusi vanno in testa e non si toccano.
  v_esclusi := array_remove(array[
    case when v.top5_esclusa then 'top5' end, case when v.piatti_esclusa then 'piatti' end], null);
  v_passi := private.passi_di(s.passi, array(
    select g from unnest(array['top5', 'piatti']) as g where g <> all (v_esclusi)));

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

-- I piatti si possono spegnere fino al salvataggio: la TV torna alla classifica Eurovision.
create or replace function public.escludi_gioco(p_edizione uuid, p_gioco text, p_escluso boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.edizioni;
  s record;
  v_piatti jsonb;
begin
  perform private.esigi_host();
  if p_gioco is null or p_gioco not in ('top5', 'piatti') or p_escluso is null then
    raise exception 'dati_non_validi';
  end if;
  v := private.edizione_da_cambiare(p_edizione);
  if p_escluso = (case p_gioco when 'top5' then v.top5_esclusa else v.piatti_esclusa end) then return; end if;
  -- Cambierebbe una classifica già in TV.
  if p_gioco = 'top5' and not v.piatti_esclusa and private.show_iniziato(p_edizione, 'avvia_piatti') then
    raise exception 'show_iniziato';
  end if;
  select * into s from private.stato_show(p_edizione);
  -- I piatti vengono sempre dopo la top 5: se intanto quella è ricominciata, ripartono da capo.
  v_piatti := case when p_gioco = 'top5' or p_escluso or v.top5_esclusa or s.top5_finito
                   then private.passi_di(s.passi, '{piatti}') else '[]' end;

  if p_gioco = 'top5' then
    update public.edizioni set top5_esclusa = p_escluso, top5_aperta = false where id = p_edizione;
  else
    update public.edizioni
       set piatti_esclusa = p_escluso, piatti_aperta = not p_escluso and v_piatti = '[]'
     where id = p_edizione;
  end if;
  if s.passi = '[]' then return; end if;
  perform private.scrivi_show(p_edizione, private.passi_di(s.passi, '{top5}') || v_piatti);
end $$;

-- Partiti i piatti, chi era entrato da casa non diventa più presente: comparirebbe in una classifica già in TV.
create or replace function private.presenza_modificabile(p_edizione uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from public.edizioni where id = p_edizione and stato = 'in_corso')
     and not private.show_iniziato(p_edizione, 'avvia_piatti')
$$;

create or replace function public.salva_edizione(p_edizione uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.edizioni;
  s record;
begin
  perform private.esigi_host();
  v := private.edizione_da_cambiare(p_edizione);
  select * into s from private.stato_show(p_edizione);
  if not (case when v.piatti_esclusa then s.top5_finito and not v.top5_esclusa
               else s.piatti_finito and (s.top5_finito or v.top5_esclusa) end) then
    raise exception 'show_non_finito';
  end if;

  -- Il totale per ora è il solo gioco dell'anno: lo completa ricalcola_risultati().
  insert into public.risultati (edizione, persona, presente, punti_gioco2, nome_gioco2, totale)
  select pa.edizione, pa.persona, pa.presente, c.punti_gioco2,
         case when not v.piatti_esclusa then v.nome_gioco2 end, c.punti_gioco2
    from public.partecipazioni pa
    left join private.classifica(p_edizione) c on c.persona = pa.persona and pa.presente
   where pa.edizione = p_edizione;
  perform private.ricalcola_risultati(p_edizione);
  update public.edizioni set stato = 'conclusa', in_rivelazione = null where id = p_edizione;
end $$;

drop function private.vista_finale(uuid, jsonb);
drop function private.unione(uuid, jsonb);

-- Serate già cominciate --------------------------------------------------

-- Prima la top 5, poi i piatti; se la top 5 non è finita i piatti ripartono da capo. L'unione non c'è più.
do $$
declare
  r record;
  v_passi jsonb;
begin
  for r in select s.edizione, s.passi, e.top5_esclusa, t.top5_finito
             from public.show s join public.edizioni e on e.id = s.edizione
             cross join lateral private.stato_show(s.edizione) t loop
    v_passi := private.passi_di(r.passi, '{top5}')
      || case when r.top5_esclusa or r.top5_finito then private.passi_di(r.passi, '{piatti}') else '[]' end;
    if v_passi is distinct from r.passi then perform private.scrivi_show(r.edizione, v_passi); end if;
  end loop;
end $$;
