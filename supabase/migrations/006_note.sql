-- Le note di ogni ospite sulle canzoni: le legge solo chi le ha scritte, nemmeno la regia.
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

-- Accessi ---------------------------------------------------------------

alter table public.note_canzoni enable row level security;
create policy leggi on public.note_canzoni for select to authenticated
  using (persona = (select private.mia_persona()));
revoke all on public.note_canzoni from anon, authenticated;
grant select on public.note_canzoni to authenticated;

revoke execute on function public.annota_canzone(uuid, text) from public, anon;
grant execute on function public.annota_canzone(uuid, text) to authenticated;
