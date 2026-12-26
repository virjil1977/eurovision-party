-- Effetti e musica della TV, ciascuno con il suo interruttore sul telecomando.
-- Errori: non_autorizzato, dati_non_validi.

-- Con la tabella arrivano già lettura e diretta: la TV li rilegge come ogni altra modifica dell'edizione.
alter table public.edizioni
  add column audio_effetti boolean not null default true,
  add column audio_musica boolean not null default true;

-- Non è un passo dello show e non ne cambia la versione. Vale anche a serata conclusa.
create function public.imposta_audio(p_edizione uuid, p_effetti boolean, p_musica boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.esigi_host();
  if p_effetti is null or p_musica is null then raise exception 'dati_non_validi'; end if;
  perform 1 from public.edizioni where id = p_edizione for update;
  if not found then raise exception 'dati_non_validi'; end if;

  -- Solo se cambia: una riga riscritta uguale farebbe rileggere tutti per niente.
  update public.edizioni set audio_effetti = p_effetti, audio_musica = p_musica
   where id = p_edizione and (audio_effetti, audio_musica) is distinct from (p_effetti, p_musica);
end $$;

revoke execute on function public.imposta_audio(uuid, boolean, boolean) from public, anon;
grant execute on function public.imposta_audio(uuid, boolean, boolean) to authenticated;
