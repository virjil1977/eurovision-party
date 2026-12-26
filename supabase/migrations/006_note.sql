-- Le note di ogni ospite sulle canzoni, che legge solo chi le ha scritte, nemmeno la regia; e il video di ogni canzone.
-- Errori: non_autorizzato, dati_non_validi.

create table public.note_canzoni (
  edizione uuid not null,
  persona uuid not null,
  canzone uuid not null,
  testo text not null check (testo <> '' and char_length(testo) <= 300),
  primary key (edizione, persona, canzone),
  foreign key (edizione, persona) references public.partecipazioni on delete cascade,
  -- Con la cascata, al contrario dei voti: una nota non impedisce di togliere la canzone.
  foreign key (edizione, canzone) references public.canzoni (edizione, id) on delete cascade
);

-- Un testo vuoto cancella. Non dipende dalla votazione né dallo stato della serata.
create function public.annota_canzone(p_canzone uuid, p_testo text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_edizione uuid := (select edizione from public.canzoni where id = p_canzone);
  v_persona uuid := private.mia_persona();
  -- Non pulisci(), che toglierebbe gli a capo.
  v_testo text := regexp_replace(p_testo, '^[\s\u00a0]+|[\s\u00a0]+$', '', 'g');
begin
  if not private.partecipo(v_edizione) then raise exception 'non_autorizzato'; end if;
  if coalesce(v_testo, '') = '' then
    delete from public.note_canzoni
     where edizione = v_edizione and persona = v_persona and canzone = p_canzone;
    return;
  end if;
  insert into public.note_canzoni (edizione, persona, canzone, testo)
  values (v_edizione, v_persona, p_canzone, v_testo)
  on conflict (edizione, persona, canzone) do update set testo = excluded.testo;
exception
  when check_violation then raise exception 'dati_non_validi';
  -- La canzone o l'ospite sono stati tolti proprio adesso.
  when foreign_key_violation then raise exception 'non_autorizzato';
end $$;

-- Video -----------------------------------------------------------------

-- Il codice del video su YouTube, non l'indirizzo: la pagina lo mette in quello del lettore.
alter table public.canzoni add column video text check (video ~ '^[A-Za-z0-9_-]{11}$');

-- Sostituisce l'elenco: le righe con id restano le stesse canzoni, quelle assenti si tolgono.
-- Come nella 002, con in più `video`: assente o vuoto vale nessun video.
create or replace function public.imposta_canzoni(p_edizione uuid, p_righe jsonb) returns void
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
         titolo = private.pulisci(r.titolo),
         video = nullif(private.pulisci(r.video), '')
    from jsonb_to_recordset(p_righe) as r(id uuid, ordine int, paese text, artista text, titolo text, video text)
   where c.id = r.id and c.edizione = p_edizione;
  get diagnostics v_aggiornate = row_count;
  -- Diverso se un id è ripetuto o non è di questa edizione.
  if v_aggiornate <> (select count(r.id) from jsonb_to_recordset(p_righe) as r(id uuid)) then
    raise exception 'dati_non_validi';
  end if;

  insert into public.canzoni (edizione, ordine, paese, artista, titolo, video)
  select p_edizione, r.ordine, private.pulisci(r.paese), private.pulisci(r.artista), private.pulisci(r.titolo),
         nullif(private.pulisci(r.video), '')
    from jsonb_to_recordset(p_righe) as r(id uuid, ordine int, paese text, artista text, titolo text, video text)
   where r.id is null;
exception when data_exception or not_null_violation or check_violation or unique_violation then
  raise exception 'dati_non_validi';
end $$;

-- Accessi ---------------------------------------------------------------

alter table public.note_canzoni enable row level security;
create policy leggi on public.note_canzoni for select to authenticated
  using (persona = (select private.mia_persona()));
revoke all on public.note_canzoni from anon, authenticated;
grant select on public.note_canzoni to authenticated;
-- Per colonne, come le altre di canzoni.
grant select (video) on public.canzoni to authenticated;

revoke execute on function public.annota_canzone(uuid, text) from public, anon;
grant execute on function public.annota_canzone(uuid, text) to authenticated;
