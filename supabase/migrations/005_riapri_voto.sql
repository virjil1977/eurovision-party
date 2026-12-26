-- La regia riapre il voto di un ospite che lo ha chiuso per errore. Le scelte restano com'erano.
-- Errori: non_autorizzato, dati_non_validi, edizione_conclusa, show_iniziato, votazione_chiusa.

create function public.riapri_voto(p_edizione uuid, p_persona uuid, p_gioco text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.edizioni;
begin
  perform private.esigi_host();
  if p_gioco is null or p_gioco not in ('top5', 'piatti') then raise exception 'dati_non_validi'; end if;
  -- Prima l'edizione e poi la partecipazione, come quando l'ospite vota o chiude: così le due cose si mettono
  -- in fila, e lo show non può partire nel frattempo.
  v := private.edizione_da_cambiare(p_edizione);
  -- Prima della votazione, che a show avviato è sempre chiusa: chi legge l'errore deve sapere che non si riapre più.
  if private.show_iniziato(p_edizione, 'avvia_' || p_gioco) then raise exception 'show_iniziato'; end if;
  if not (case p_gioco when 'top5' then v.top5_aperta else v.piatti_aperta end) then
    raise exception 'votazione_chiusa';
  end if;
  perform 1 from public.partecipazioni where edizione = p_edizione and persona = p_persona for update;
  if not found then raise exception 'dati_non_validi'; end if;

  -- Solo se era chiuso: una riga riscritta uguale farebbe rileggere i telefoni per niente.
  update public.partecipazioni
     set top5_chiuso = top5_chiuso and p_gioco <> 'top5',
         piatti_chiuso = piatti_chiuso and p_gioco <> 'piatti'
   where edizione = p_edizione and persona = p_persona
     and (case p_gioco when 'top5' then top5_chiuso else piatti_chiuso end);
end $$;

revoke execute on function public.riapri_voto(uuid, uuid, text) from public, anon;
grant execute on function public.riapri_voto(uuid, uuid, text) to authenticated;
