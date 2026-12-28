-- Chi non fa il gioco dei piatti pur essendo alla festa, per esempio chi ha cucinato: lo segna la regia.
-- Resta nella top 7 e nel podio Eurovision, ma non nella classifica dei piatti né in quella della serata, come chi è
-- da casa. Negli anni senza il gioco dei piatti non conta nulla.
-- Errori: fuori_dal_gioco (nuovo), non_autorizzato, dati_non_validi, edizione_conclusa, show_iniziato.

alter table public.partecipazioni add column fuori_piatti boolean not null default false;

-- Come nella 012, con in più chi è fuori dal gioco. I due blocchi, sempre nell'ordine edizione → persona, non vanno
-- tolti: impediscono che un voto arrivi dopo la chiusura.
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
  if p_gioco = 'piatti' and v_mia.fuori_piatti then raise exception 'fuori_dal_gioco'; end if;
  if v_edizione.stato <> 'in_corso'
     or not (case p_gioco when 'top5' then v_edizione.top5_aperta else v_edizione.piatti_aperta end) then
    raise exception 'votazione_chiusa';
  end if;
  if (case p_gioco when 'top5' then v_mia.top5_chiuso else v_mia.piatti_chiuso end) then
    raise exception 'voto_gia_chiuso';
  end if;
  return v_mia.persona;
end $$;

-- Le risposte già date restano, ma non contano: se torna a giocare le ritrova.
create function public.imposta_fuori_piatti(p_edizione uuid, p_persona uuid, p_fuori boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.esigi_host();
  if p_fuori is null then raise exception 'dati_non_validi'; end if;
  perform private.edizione_da_cambiare(p_edizione);
  -- Cambierebbe classifiche già in TV.
  if private.show_iniziato(p_edizione, 'avvia_piatti') then raise exception 'show_iniziato'; end if;
  perform 1 from public.partecipazioni where edizione = p_edizione and persona = p_persona for update;
  if not found then raise exception 'dati_non_validi'; end if;
  -- Solo se cambia: una riga riscritta uguale farebbe rileggere i telefoni per niente.
  update public.partecipazioni set fuori_piatti = p_fuori
   where edizione = p_edizione and persona = p_persona and fuori_piatti <> p_fuori;
end $$;

create or replace function private.risposte_valide(p_edizione uuid)
returns table (persona uuid, piatto uuid, giusta boolean)
language sql stable set search_path = '' as $$
  select v.persona, v.piatto, v.opzione = s.opzione
    from public.voti_piatti v
    join public.partecipazioni pa on pa.edizione = v.edizione and pa.persona = v.persona
                                 and pa.presente and not pa.fuori_piatti
    join public.piatti_segreti s on s.piatto = v.piatto
   where v.edizione = p_edizione
$$;

-- Come nella 012: solo i presenti, e se c'è il gioco dei piatti solo chi lo fa. punti_piatti() li distingue già.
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
                join public.edizioni ed on ed.id = p_edizione
                join public.partecipazioni pa on pa.edizione = p_edizione and pa.persona = p.persona and pa.presente
                                             and (ed.piatti_esclusa or not pa.fuori_piatti)
               where not ed.top5_esclusa) t
        full join (select p.* from private.punti_piatti(p_edizione) p
                    where not (select piatti_esclusa from public.edizioni where id = p_edizione)) g
          on g.persona = t.persona
        join public.edizioni e on e.id = p_edizione) x
$$;

-- Come nella 009, con chi non fa il gioco dei piatti.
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
             'piatti_chiuso', pa.piatti_chiuso,
             'fuori_piatti', pa.fuori_piatti)
      from public.partecipazioni pa join public.persone p on p.id = pa.persona
     where pa.edizione = p_edizione
     order by p.nome, p.id);
end $$;

revoke execute on function public.imposta_fuori_piatti(uuid, uuid, boolean) from public, anon;
grant execute on function public.imposta_fuori_piatti(uuid, uuid, boolean) to authenticated;
