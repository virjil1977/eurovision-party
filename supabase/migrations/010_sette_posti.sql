-- Si votano i primi sette posti, non più cinque. Dentro il gioco si chiama ancora `top5`: il nome non si vede.

alter table public.voti_top5 drop constraint voti_top5_posto_check;
alter table public.voti_top5 add constraint voti_top5_posto_check check (posto between 1 and 7);

create or replace function private.punti_posto(p_posto int, p_canzone uuid, p_risultato uuid[]) returns int
language sql immutable set search_path = '' as $$
  select case when p_canzone = p_risultato[p_posto] then (array[12, 10, 8, 7, 6, 5, 4])[p_posto] else 0 end
$$;

-- Solo voti completi, chiusi o no dall'ospite.
create or replace function private.punti_top5(p_edizione uuid) returns table (persona uuid, punti int)
language sql stable set search_path = '' as $$
  select v.persona, sum(private.punti_posto(v.posto, v.canzone, s.risultato))::int
    from public.voti_top5 v join public.edizioni_segreti s on s.edizione = v.edizione
   where v.edizione = p_edizione
   group by v.persona
  having count(*) = 7
$$;

create or replace function public.vota_top5(p_edizione uuid, p_posto int, p_canzone uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_persona uuid := private.esigi_voto_aperto(p_edizione, 'top5');
begin
  if p_posto is null or p_posto not between 1 and 7 then raise exception 'dati_non_validi'; end if;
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

create or replace function public.chiudi_voto(p_edizione uuid, p_gioco text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_persona uuid;
  v_scelte int;
  v_attese int;
begin
  if p_gioco is null or p_gioco not in ('top5', 'piatti') then raise exception 'dati_non_validi'; end if;
  v_persona := private.esigi_voto_aperto(p_edizione, p_gioco);
  if p_gioco = 'top5' then
    v_attese := 7;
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
  update public.edizioni_segreti set risultato = p_canzoni where edizione = p_edizione;
  if v_stato = 'conclusa' then perform private.ricalcola_risultati(p_edizione); end if;
end $$;

-- Le serate non ancora concluse avevano voti e risultato da cinque posti: le scelte restano, ma chi aveva
-- chiuso deve poter aggiungere le due che mancano e la regia reinserisce il risultato.
update public.partecipazioni p set top5_chiuso = false
  from public.edizioni e
 where e.id = p.edizione and e.stato <> 'conclusa' and p.top5_chiuso
   and (select count(*) from public.voti_top5 v where v.edizione = p.edizione and v.persona = p.persona) < 7;
update public.edizioni_segreti s set risultato = null
  from public.edizioni e
 where e.id = s.edizione and e.stato <> 'conclusa' and cardinality(s.risultato) <> 7;
