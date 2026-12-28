-- I primi sette della finale possono arrivare da soli, se la regia lo accende a fine serata: li legge la pagina della regia e li salva qui. Se la regia li
-- scrive a mano l'automatico si spegne, e non tocca più le sue scelte.
-- Errori: non_autorizzato, dati_non_validi, edizione_conclusa, show_iniziato.

alter table public.edizioni_segreti
  add column risultato_auto boolean not null default false,
  -- Quando è arrivato da solo; nullo se l'ha scritto la regia.
  add column risultato_letto timestamptz;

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
  -- Sette valori che corrispondono a sette canzoni: nessuno ripetuto, nullo o di altre edizioni.
  if array_ndims(p_canzoni) is distinct from 1 or cardinality(p_canzoni) <> 7
     or (select count(*) from public.canzoni where edizione = p_edizione and id = any (p_canzoni)) <> 7 then
    raise exception 'dati_non_validi';
  end if;
  update public.edizioni_segreti set risultato = p_canzoni, risultato_auto = false, risultato_letto = null
   where edizione = p_edizione;
  if v_stato = 'conclusa' then perform private.ricalcola_risultati(p_edizione); end if;
end $$;

-- Quello letto da solo: non fa nulla se intanto l'automatico è stato spento, anche da un altro dispositivo.
create function public.risultato_automatico(p_edizione uuid, p_canzoni uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.esigi_host();
  perform private.edizione_da_cambiare(p_edizione);
  if not (select risultato_auto from public.edizioni_segreti where edizione = p_edizione) then return; end if;
  perform public.imposta_risultato(p_edizione, p_canzoni);
  update public.edizioni_segreti set risultato_auto = true, risultato_letto = now() where edizione = p_edizione;
end $$;

create function public.imposta_risultato_auto(p_edizione uuid, p_auto boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.esigi_host();
  if p_auto is null then raise exception 'dati_non_validi'; end if;
  perform private.edizione_da_cambiare(p_edizione);
  update public.edizioni_segreti set risultato_auto = p_auto where edizione = p_edizione;
end $$;

revoke execute on function public.risultato_automatico(uuid, uuid[]), public.imposta_risultato_auto(uuid, boolean) from public, anon;
grant execute on function public.risultato_automatico(uuid, uuid[]), public.imposta_risultato_auto(uuid, boolean) to authenticated;
