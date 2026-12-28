-- Gli allergeni non si chiedono e non si mostrano più. La colonna resta, vuota nei piatti nuovi, perché una pagina rimasta
-- aperta la legge ancora.
-- Errori: dati_non_validi, ingrediente_gia_dichiarato, piatti_gia_votati, show_iniziato, edizione_conclusa, non_autorizzato.

alter table public.piatti alter column allergeni drop not null;

-- Come nella 012, senza gli allergeni.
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
    id uuid, ordine int, nome text, ingredienti text[], misterioso text, sbagliate text[]);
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
    insert into public.piatti (edizione, ordine, nome, ingredienti)
    values (p_edizione, r.ordine, private.pulisci(r.nome), v_ingredienti)
    returning id into v_id;
  else
    update public.piatti
       set ordine = r.ordine,
           nome = private.pulisci(r.nome),
           ingredienti = v_ingredienti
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
