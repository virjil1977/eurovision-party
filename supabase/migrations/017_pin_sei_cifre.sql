-- Il PIN passa da 4 a 6 cifre.

-- Un PIN di 4 cifre non si potrebbe più scrivere: si toglie, e chi rientra ne sceglie uno nuovo.
-- I telefoni già collegati restano collegati.
delete from private.persone_pin;

-- Come nella 009, con 6 cifre.
create or replace function public.entra(p_codice text, p_nickname text, p_pin text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_chiave text := private.chiave_nome(p_nickname, '');
  v_id uuid;
  v_presente boolean;
  v_edizione public.edizioni;
  v_persona uuid;
  v_pin private.persone_pin;
  v_esito text;
begin
  -- Quale dei due codici è si legge insieme all'edizione: la regia può rigenerarli in questo istante.
  select s.edizione, s.codice = upper(btrim(p_codice)) into v_id, v_presente
    from public.edizioni_segreti s
   where upper(btrim(p_codice)) in (s.codice, s.codice_casa);
  -- Il blocco sull'edizione evita che si concluda mentre qualcuno sta entrando.
  select * into v_edizione from public.edizioni where id = v_id for share;

  if not found then
    v_esito := 'codice_errato';
  elsif not private.nome_valido(p_nickname) or p_pin !~ '^[0-9]{6}$' then
    v_esito := 'dati_non_validi';
  elsif v_edizione.stato = 'preparazione' then
    v_esito := 'serata_chiusa';
  else
    if v_edizione.stato = 'in_corso' and p_pin is not null then
      insert into public.persone (nome, chiave)
      values (private.pulisci(p_nickname), v_chiave)
      on conflict (chiave) do nothing;
    end if;

    -- Un tentativo alla volta per persona: senza blocco, molte richieste insieme
    -- leggerebbero lo stesso conteggio e supererebbero i cinque errori.
    -- Non togliere «for update»: PGlite ha un solo collegamento e nessun test se ne accorgerebbe.
    select id into v_persona from public.persone where chiave = v_chiave for update;
    select * into v_pin from private.persone_pin where persona = v_persona;

    if v_edizione.stato = 'conclusa' and not exists (
      select 1 from public.partecipazioni where edizione = v_edizione.id and persona = v_persona
    ) then
      v_esito := 'serata_chiusa';
    elsif v_pin.persona is null and (p_pin is null or v_persona is null) then
      -- v_persona manca se la persona ha cambiato nickname in questo istante.
      v_esito := 'pin_da_creare';
    elsif v_pin.persona is null then
      insert into private.persone_pin (persona, impronta)
      values (v_persona, extensions.crypt(p_pin, extensions.gen_salt('bf')));
      v_esito := 'ok';
    elsif v_pin.bloccato_fino > clock_timestamp() then
      v_esito := 'bloccato';
    elsif p_pin is null then
      v_esito := 'pin_richiesto';
    elsif extensions.crypt(p_pin, v_pin.impronta) = v_pin.impronta then
      update private.persone_pin set tentativi = 0, bloccato_fino = null where persona = v_persona;
      v_esito := 'ok';
    else
      -- Al quinto errore scatta il blocco e il conteggio riparte da zero.
      update private.persone_pin
         set tentativi = (tentativi + 1) % 5,
             bloccato_fino = case when tentativi = 4 then clock_timestamp() + interval '10 minutes' end
       where persona = v_persona;
      v_esito := 'pin_errato';
    end if;
  end if;

  if v_esito <> 'ok' then
    return jsonb_build_object('esito', v_esito, 'persona', null, 'edizione', null);
  end if;

  insert into private.dispositivi (uid, persona) values ((select auth.uid()), v_persona)
  on conflict (uid) do update set persona = excluded.persona;
  insert into public.partecipazioni (edizione, persona, presente)
  values (v_edizione.id, v_persona, v_presente)
  -- Chi era da casa e inquadra il QR diventa presente; il contrario non succede mai.
  on conflict (edizione, persona) do update set presente = true
    where excluded.presente and not partecipazioni.presente
      and private.presenza_modificabile(excluded.edizione);
  return jsonb_build_object('esito', 'ok', 'persona', v_persona, 'edizione', v_edizione.id);
end $$;
