-- La voce del presentatore in TV: il suo interruttore e la lingua in cui parla.
-- Errori: non_autorizzato, dati_non_validi.

alter table public.edizioni
  add column audio_voce boolean not null default true,
  add column audio_lingua text not null default 'en' check (audio_lingua in ('en', 'it'));

-- Come imposta_audio (007): non è un passo dello show, e vale anche a serata conclusa.
create function public.imposta_voce(p_edizione uuid, p_voce boolean, p_lingua text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.esigi_host();
  if p_voce is null or p_lingua is null or p_lingua not in ('en', 'it') then raise exception 'dati_non_validi'; end if;
  perform 1 from public.edizioni where id = p_edizione for update;
  if not found then raise exception 'dati_non_validi'; end if;

  update public.edizioni set audio_voce = p_voce, audio_lingua = p_lingua
   where id = p_edizione and (audio_voce, audio_lingua) is distinct from (p_voce, p_lingua);
end $$;

revoke execute on function public.imposta_voce(uuid, boolean, text) from public, anon;
grant execute on function public.imposta_voce(uuid, boolean, text) to authenticated;
