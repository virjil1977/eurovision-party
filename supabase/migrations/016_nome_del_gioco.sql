-- La regia dà un nome al gioco della serata: si vede sui telefoni, in TV e poi nello storico. Si cambia fino al salvataggio.
-- Errori: non_autorizzato, dati_non_validi, edizione_conclusa.

create function public.imposta_nome_gioco(p_edizione uuid, p_nome text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_nome text := private.pulisci(p_nome);
begin
  perform private.esigi_host();
  if v_nome is null or length(v_nome) not between 1 and 40 then raise exception 'dati_non_validi'; end if;
  perform private.edizione_da_cambiare(p_edizione);
  update public.edizioni set nome_gioco2 = v_nome where id = p_edizione;
end $$;

revoke execute on function public.imposta_nome_gioco(uuid, text) from public, anon;
grant execute on function public.imposta_nome_gioco(uuid, text) to authenticated;
