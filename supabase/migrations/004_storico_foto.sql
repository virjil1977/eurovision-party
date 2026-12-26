-- Storico, punteggio personale, foto e copia della serata.
-- Errori nuovi: show_non_finito, foto_chiuse, edizione_non_conclusa.
-- Qui non si cancella mai da storage.objects: toglierebbe la riga e lascerebbe il file. Le funzioni che
-- eliminano restituiscono i percorsi, divisi per spazio, e li cancella il client: {foto, profili, piatti}.

-- Tabelle ---------------------------------------------------------------

-- La fotografia di una serata conclusa: una riga per partecipante, scritta da salva_edizione().
-- posto_top5 è il podio Eurovision, fra tutti; totale e posto sono il podio della serata, fra i presenti.
-- Nulli dove non si applica: gioco escluso, voto non valido, chi è da casa.
create table public.risultati (
  edizione uuid not null references public.edizioni on delete cascade,
  -- Senza cascata: una persona con dei risultati non si elimina, cambierebbe il punteggio degli altri.
  persona uuid not null references public.persone,
  presente boolean not null,
  punti_top5 int,
  punti_gioco2 int,
  nome_gioco2 text,
  posto_top5 int,
  totale int,
  posto int,
  primary key (edizione, persona)
);
create index risultati_persona on public.risultati (persona);

create table public.foto (
  id uuid primary key default gen_random_uuid(),
  edizione uuid not null,
  autore uuid not null,
  percorso text not null unique,
  miniatura text not null unique,
  creata timestamptz not null default now(),
  foreign key (edizione, autore) references public.partecipazioni (edizione, persona) on delete cascade
);
create index foto_partecipazione on public.foto (edizione, autore);

-- Salvataggio -----------------------------------------------------------

-- Rifà ciò che dipende dal risultato ufficiale. Presenza e gioco dell'anno restano quelli fotografati;
-- chi è nel podio della serata è chi ha già un totale.
create function private.ricalcola_risultati(p_edizione uuid) returns void
language sql set search_path = '' as $$
  update public.risultati r
     set punti_top5 = n.punti_top5, posto_top5 = n.posto_top5, totale = n.totale, posto = n.posto
    from (
      select x.*, case when x.totale is not null then
               rank() over (partition by x.totale is null order by x.totale desc) end as posto
        from (
          select v.persona, t.posto as posto_top5,
                 case when not e.top5_esclusa then
                   coalesce(t.punti, case when v.totale is not null then 0 end) end as punti_top5,
                 case when v.totale is not null then v.punti_gioco2 + coalesce(t.punti, 0) end as totale
            from public.risultati v
            join public.edizioni e on e.id = v.edizione
            left join private.classifica_top5(p_edizione) t on t.persona = v.persona and not e.top5_esclusa
           where v.edizione = p_edizione) x) n
   where r.edizione = p_edizione and r.persona = n.persona
$$;

create function public.salva_edizione(p_edizione uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.edizioni;
  s record;
begin
  perform private.esigi_host();
  v := private.edizione_da_cambiare(p_edizione);
  select * into s from private.stato_show(p_edizione);
  if not (case when v.piatti_esclusa then s.top5_finito and not v.top5_esclusa
               else s.fase = 'finale' and 'prossimo' <> all (s.azioni) end) then
    raise exception 'show_non_finito';
  end if;

  -- Il totale per ora è il solo gioco dell'anno: lo completa ricalcola_risultati().
  insert into public.risultati (edizione, persona, presente, punti_gioco2, nome_gioco2, totale)
  select pa.edizione, pa.persona, pa.presente, c.punti_gioco2,
         case when not v.piatti_esclusa then v.nome_gioco2 end, c.punti_gioco2
    from public.partecipazioni pa
    left join private.classifica(p_edizione) c on c.persona = pa.persona and pa.presente
   where pa.edizione = p_edizione;
  perform private.ricalcola_risultati(p_edizione);
  update public.edizioni set stato = 'conclusa', in_rivelazione = null where id = p_edizione;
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
  -- Cinque valori che corrispondono a cinque canzoni: nessuno ripetuto, nullo o di altre edizioni.
  if array_ndims(p_canzoni) is distinct from 1 or cardinality(p_canzoni) <> 5
     or (select count(*) from public.canzoni where edizione = p_edizione and id = any (p_canzoni)) <> 5 then
    raise exception 'dati_non_validi';
  end if;
  update public.edizioni_segreti set risultato = p_canzoni where edizione = p_edizione;
  if v_stato = 'conclusa' then perform private.ricalcola_risultati(p_edizione); end if;
end $$;

-- L'unica via per cui un ospite legge il risultato: edizioni_segreti contiene anche i due codici.
-- Le cinque canzoni dal 1° al 5° posto, o null se la regia non lo ha mai inserito.
create function public.risultato_ufficiale(p_edizione uuid) returns uuid[]
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.edizioni where id = p_edizione and stato = 'conclusa')
     or not (private.sono_host() or private.partecipo(p_edizione)) then
    raise exception 'non_autorizzato';
  end if;
  return (select risultato from public.edizioni_segreti where edizione = p_edizione);
end $$;

-- Punteggio personale ---------------------------------------------------

-- Una riga per ogni anno in cui la persona è in classifica Eurovision; edizioni concluse e non di prova.
-- Voto dell'anno: 100 × (battuti + metà dei pari merito) / (classificati − 1), nullo se è l'unica
-- classificata. Si parte da 50 e ogni voto sposta il punteggio del 40%. Tutto in numeric: si arrotonda
-- solo dove si mostra.
create function private.punteggi()
returns table (persona uuid, anno int, voto numeric, punteggio numeric, variazione numeric)
language sql stable set search_path = '' as $$
  with recursive posti as (
    select r.persona, e.anno,
           row_number() over (partition by r.persona order by e.anno) as n,
           count(*) over (partition by r.edizione) as classificati,
           rank() over (partition by r.edizione order by r.posto_top5) - 1 as davanti,
           count(*) over (partition by r.edizione, r.posto_top5) - 1 as pari
      from public.risultati r join public.edizioni e on e.id = r.edizione
     where e.stato = 'conclusa' and not e.prova and r.posto_top5 is not null
  ), voti as (
    select p.persona, p.anno, p.n,
           100 * (p.classificati - 1 - p.davanti - p.pari / 2.0) / nullif(p.classificati - 1, 0) as voto
      from posti p
  ), serie as (
    select v.persona, v.anno, v.n, v.voto, 50.0 as prima, coalesce(50 + 0.4 * (v.voto - 50), 50) as dopo
      from voti v where v.n = 1
    union all
    select v.persona, v.anno, v.n, v.voto, s.dopo, coalesce(s.dopo + 0.4 * (v.voto - s.dopo), s.dopo)
      from serie s join voti v on v.persona = s.persona and v.n = s.n + 1
  )
  select s.persona, s.anno, s.voto, s.dopo, s.dopo - s.prima from serie s
$$;

-- Nome e punteggio di tutti a chiunque abbia partecipato a un'edizione; il dettaglio solo dei propri anni.
create function public.classifica_generale() returns jsonb[]
language plpgsql stable security definer set search_path = '' as $$
declare
  v_host boolean := private.sono_host();
begin
  if not v_host and not exists (
    select 1 from public.partecipazioni pa where pa.persona = private.mia_persona()) then
    raise exception 'non_autorizzato';
  end if;
  return array(
    with punteggi as materialized (select * from private.punteggi()),
    ultimi as (
      select distinct on (s.persona) s.persona,
             round(s.punteggio)::int as punteggio,
             (round(s.punteggio) - round(s.punteggio - s.variazione))::int as variazione
        from punteggi s order by s.persona, s.anno desc)
    select jsonb_build_object(
             'persona', p.id, 'nome', p.nome, 'cognome', p.cognome,
             'punteggio', u.punteggio, 'variazione', u.variazione,
             'posto', rank() over (order by u.punteggio desc),
             'anni', (
               select coalesce(jsonb_agg(jsonb_build_object(
                        'anno', s.anno, 'posto_top5', r.posto_top5, 'punteggio', round(s.punteggio)::int)
                        order by s.anno), '[]')
                 from punteggi s
                 join public.edizioni e on e.anno = s.anno and not e.prova
                 join public.risultati r on r.edizione = e.id and r.persona = s.persona
                where s.persona = u.persona and (v_host or private.partecipo(e.id))))
      from ultimi u join public.persone p on p.id = u.persona
     order by u.punteggio desc, p.cognome, p.nome, p.id);
end $$;

-- File ------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
select s.id, s.id, false, s.peso * 1024 * 1024, array['image/jpeg']
  from (values ('foto', 5), ('profili', 1), ('piatti', 5)) as s(id, peso)
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- foto:    <edizione>/<persona>/<uuid>.jpg e la miniatura <edizione>/<persona>/<uuid>_m.jpg
-- profili: <persona>/<uuid>.jpg
-- piatti:  <edizione>/<piatto>.jpg
create function private.percorso_valido(p_spazio text, p_nome text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_nome ~ case p_spazio
      when 'foto' then '^' || u || '/' || u || '/' || u || '(_m)?\.jpg$'
      when 'profili' then '^' || u || '/' || u || '\.jpg$'
      when 'piatti' then '^' || u || '/' || u || '\.jpg$' end, false)
    from (select '[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}' as u) x
$$;

-- Le tre funzioni delle policy. Prima la forma del percorso: così un nome malfatto è negato e le
-- conversioni in uuid non danno errore.
create function private.vedo_file(p_spazio text, p_nome text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.percorso_valido(p_spazio, p_nome) then return false; end if;
  if private.sono_host() then return true; end if;
  if p_spazio = 'profili' then return private.stessa_edizione(split_part(p_nome, '/', 1)::uuid); end if;
  return private.partecipo(split_part(p_nome, '/', 1)::uuid);
end $$;

create function private.carico_file(p_spazio text, p_nome text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.percorso_valido(p_spazio, p_nome) then return false; end if;
  if p_spazio = 'piatti' then return private.sono_host(); end if;
  if p_spazio = 'profili' then
    return coalesce(split_part(p_nome, '/', 1)::uuid = private.mia_persona(), false);
  end if;
  return exists (
    select 1 from public.partecipazioni pa join public.edizioni e on e.id = pa.edizione
     where pa.edizione = split_part(p_nome, '/', 1)::uuid
       and pa.persona = split_part(p_nome, '/', 2)::uuid
       and pa.persona = private.mia_persona()
       and e.foto_aperte);
end $$;

create function private.elimino_file(p_spazio text, p_nome text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.percorso_valido(p_spazio, p_nome) then return false; end if;
  if private.sono_host() then return true; end if;
  return coalesce(private.mia_persona() = case p_spazio
    when 'foto' then split_part(p_nome, '/', 2)::uuid
    when 'profili' then split_part(p_nome, '/', 1)::uuid end, false);
end $$;

create policy leggi_file on storage.objects for select to authenticated
  using (private.vedo_file(bucket_id, name));
create policy carica_file on storage.objects for insert to authenticated
  with check (private.carico_file(bucket_id, name));
create policy elimina_file on storage.objects for delete to authenticated
  using (private.elimino_file(bucket_id, name));
-- Solo l'immagine di un piatto ha un nome fisso, quindi si sostituisce.
create policy sostituisci_file on storage.objects for update to authenticated
  using (bucket_id = 'piatti' and private.carico_file(bucket_id, name))
  with check (bucket_id = 'piatti' and private.carico_file(bucket_id, name));

-- I file presenti in quello spazio sotto quella cartella, anche se caricati e mai registrati.
create function private.file_in(p_spazio text, p_cartella text) returns text[]
language sql stable set search_path = '' as $$
  select array(
    select o.name from storage.objects o
     where o.bucket_id = p_spazio and starts_with(o.name, p_cartella || '/') order by o.name)
$$;

create function private.da_cancellare(
  p_foto text[] default '{}', p_profili text[] default '{}', p_piatti text[] default '{}') returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('foto', p_foto, 'profili', p_profili, 'piatti', p_piatti)
$$;

-- Foto ------------------------------------------------------------------

-- Ripetuta con gli stessi file, dopo una risposta persa, restituisce la stessa foto.
create function public.registra_foto(p_edizione uuid, p_percorso text, p_miniatura text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_persona uuid := private.mia_persona();
  v_aperte boolean;
  v_id uuid;
begin
  -- Il blocco evita che una foto arrivi dopo la chiusura della regia. Viene prima del controllo su chi
  -- partecipa: chi è stato rimosso nel frattempo riceve non_autorizzato. Non invertirli: PGlite ha un
  -- solo collegamento e nessun test se ne accorgerebbe.
  select foto_aperte into v_aperte from public.edizioni where id = p_edizione for share;
  if not private.partecipo(p_edizione) then raise exception 'non_autorizzato'; end if;
  if not v_aperte then raise exception 'foto_chiuse'; end if;
  if not private.percorso_valido('foto', p_percorso)
     or not starts_with(p_percorso, p_edizione || '/' || v_persona || '/')
     or p_percorso like '%\_m.jpg'
     or p_miniatura is distinct from left(p_percorso, -4) || '_m.jpg'
     or (select count(*) from storage.objects o
          where o.bucket_id = 'foto' and o.name in (p_percorso, p_miniatura)) <> 2 then
    raise exception 'dati_non_validi';
  end if;
  insert into public.foto (edizione, autore, percorso, miniatura)
  values (p_edizione, v_persona, p_percorso, p_miniatura)
  on conflict (percorso) do update set percorso = excluded.percorso
  returning id into v_id;
  return v_id;
end $$;

create function public.elimina_foto(p_foto uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_host boolean := private.sono_host();
  v public.foto;
begin
  delete from public.foto f
   where f.id = p_foto and (v_host or f.autore = private.mia_persona())
  returning * into v;
  if not found then
    -- A un ospite non si dice se la foto esiste.
    if v_host then raise exception 'dati_non_validi'; end if;
    raise exception 'non_autorizzato';
  end if;
  return private.da_cancellare(p_foto => array[v.percorso, v.miniatura]);
end $$;

-- Vale anche a edizione conclusa: le foto si caricano nei giorni dopo la festa.
create function public.chiudi_foto(p_edizione uuid, p_chiuse boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.esigi_host();
  if p_chiuse is null then raise exception 'dati_non_validi'; end if;
  update public.edizioni set foto_aperte = not p_chiuse where id = p_edizione;
  if not found then raise exception 'dati_non_validi'; end if;
end $$;

-- La propria foto profilo; null la toglie. Restituisce il file di prima, da cancellare.
create function public.imposta_foto_profilo(p_percorso text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_persona uuid := private.mia_persona();
  v_prima text;
begin
  if v_persona is null then raise exception 'non_autorizzato'; end if;
  if p_percorso is not null and not (
    private.percorso_valido('profili', p_percorso)
    and starts_with(p_percorso, v_persona || '/')
    and exists (select 1 from storage.objects o where o.bucket_id = 'profili' and o.name = p_percorso)) then
    raise exception 'dati_non_validi';
  end if;
  select foto into v_prima from public.persone where id = v_persona for update;
  update public.persone set foto = p_percorso where id = v_persona;
  return private.da_cancellare(
    p_profili => case when v_prima <> coalesce(p_percorso, '') then array[v_prima] else '{}' end);
end $$;

-- Byte occupati in tutti gli spazi: il limite di Supabase è sul progetto intero.
create function public.spazio_usato() returns bigint
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.esigi_host();
  return (select coalesce(sum((o.metadata ->> 'size')::bigint), 0) from storage.objects o);
end $$;

-- Eliminare -------------------------------------------------------------

-- Cambia il tipo restituito, quindi si ricrea: ora dà i file da cancellare.
drop function public.rimuovi_partecipante(uuid, uuid);
create function public.rimuovi_partecipante(p_edizione uuid, p_persona uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_passi jsonb;
begin
  perform private.esigi_host();
  perform private.edizione_da_cambiare(p_edizione);
  -- Cambierebbe posti già svelati.
  if private.show_iniziato(p_edizione, 'avvia_finale') then raise exception 'show_iniziato'; end if;
  delete from public.partecipazioni where edizione = p_edizione and persona = p_persona;
  if not found then raise exception 'dati_non_validi'; end if;

  -- I suoi passi se ne vanno con i suoi voti; se era l'ultimo da svelare, il gioco è finito.
  select jsonb_agg(x order by n) into v_passi
    from public.show s, jsonb_array_elements(s.passi) with ordinality as e(x, n)
   where s.edizione = p_edizione and x ->> 'persona' is distinct from p_persona::text;
  if v_passi is not null then perform private.scrivi_show(p_edizione, v_passi); end if;
  -- Un file che finisce di caricarsi proprio durante la rimozione può mancare dall'elenco: resta nello
  -- spazio senza essere registrato. Accettato.
  return private.da_cancellare(p_foto => private.file_in('foto', p_edizione || '/' || p_persona));
end $$;

-- Con PIN, telefoni e foto profilo. Chi è in un'edizione conclusa non si elimina (edizione_conclusa):
-- cambierebbero lo storico e il punteggio degli altri. Vale anche per una prova conclusa: prima si elimina
-- quella, con elimina_prova().
create function public.elimina_persona(p_persona uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_edizione uuid;
  v_foto text[] := '{}';
begin
  perform private.esigi_host();
  for v_edizione in
    select edizione from public.partecipazioni where persona = p_persona order by edizione
  loop
    v_foto := v_foto || array(
      select jsonb_array_elements_text(public.rimuovi_partecipante(v_edizione, p_persona) -> 'foto'));
  end loop;
  delete from public.persone where id = p_persona;
  if not found then raise exception 'dati_non_validi'; end if;
  return private.da_cancellare(p_foto => v_foto, p_profili => private.file_in('profili', p_persona::text));
end $$;

-- Anche se già salvata. Toglie pure chi ha fatto solo quella: i nomi finti non occupano nomi veri.
create function public.elimina_prova(p_edizione uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_prova boolean;
  v_persone uuid[];
  v_profili text[];
begin
  perform private.esigi_host();
  select prova into v_prova from public.edizioni where id = p_edizione for update;
  if not found then raise exception 'dati_non_validi'; end if;
  if not v_prova then raise exception 'non_autorizzato'; end if;

  v_persone := array(select persona from public.partecipazioni where edizione = p_edizione);
  -- Prima le partecipazioni, con i voti: i voti puntano a canzoni e piatti senza cascata.
  delete from public.partecipazioni where edizione = p_edizione;
  delete from public.edizioni where id = p_edizione;
  with tolte as (
    delete from public.persone p
     where p.id = any (v_persone)
       and not exists (select 1 from public.partecipazioni pa where pa.persona = p.id)
       and not exists (select 1 from public.risultati r where r.persona = p.id)
    returning p.id)
  select array(select f from tolte t, unnest(private.file_in('profili', t.id::text)) as f order by f)
    into v_profili;
  return private.da_cancellare(
    private.file_in('foto', p_edizione::text), v_profili, private.file_in('piatti', p_edizione::text));
end $$;

-- Copia -----------------------------------------------------------------

-- Le colonne si elencano una per una: PIN, codici e identificativi di accesso non devono entrarci.
create function public.copia_serata(p_edizione uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v public.edizioni;
  v_risultato uuid[];
begin
  perform private.esigi_host();
  select * into v from public.edizioni where id = p_edizione;
  if not found then raise exception 'dati_non_validi'; end if;
  if v.stato <> 'conclusa' then raise exception 'edizione_non_conclusa'; end if;
  select risultato into v_risultato from public.edizioni_segreti where edizione = p_edizione;

  return jsonb_build_object(
    'edizione', jsonb_build_object(
      'id', v.id, 'anno', v.anno, 'prova', v.prova,
      'top5_esclusa', v.top5_esclusa, 'piatti_esclusa', v.piatti_esclusa),
    'risultato', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'posto', u.posto, 'paese', c.paese, 'artista', c.artista, 'titolo', c.titolo)
               order by u.posto), '[]')
        from unnest(v_risultato) with ordinality as u(canzone, posto)
        join public.canzoni c on c.id = u.canzone),
    'persone', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'persona', p.id, 'nome', p.nome, 'cognome', p.cognome, 'presente', r.presente,
               'punti_top5', r.punti_top5, 'posto_top5', r.posto_top5,
               'punti_gioco2', r.punti_gioco2, 'nome_gioco2', r.nome_gioco2,
               'totale', r.totale, 'posto', r.posto)
               order by p.cognome, p.nome, p.id), '[]')
        from public.risultati r join public.persone p on p.id = r.persona
       where r.edizione = p_edizione),
    'voti_top5', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'persona', p.id, 'posto', t.posto,
               'paese', c.paese, 'artista', c.artista, 'titolo', c.titolo,
               'punti', private.punti_posto(t.posto, t.canzone, v_risultato))
               order by p.cognome, p.nome, p.id, t.posto), '[]')
        from public.voti_top5 t
        join public.persone p on p.id = t.persona
        join public.canzoni c on c.id = t.canzone
       where t.edizione = p_edizione),
    'voti_piatti', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'persona', p.id, 'piatto', pi.nome, 'risposta', o.testo, 'giusta', o.id = s.opzione)
               order by p.cognome, p.nome, p.id, pi.ordine), '[]')
        from public.voti_piatti t
        join public.persone p on p.id = t.persona
        join public.piatti pi on pi.id = t.piatto
        join public.piatti_opzioni o on o.id = t.opzione
        join public.piatti_segreti s on s.piatto = t.piatto
       where t.edizione = p_edizione),
    'foto', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', f.id, 'autore', f.autore, 'percorso', f.percorso, 'miniatura', f.miniatura,
               'creata', f.creata)
               order by f.creata, f.id), '[]')
        from public.foto f where f.edizione = p_edizione));
end $$;

-- Diretta ---------------------------------------------------------------

-- Le modifiche rispettano RLS e permessi. Le cancellazioni no: arrivano a chiunque ascolti, ma con la sola
-- chiave primaria, cioè identificativi senza nomi. Non impostare «replica identity full» su queste tabelle.
alter publication supabase_realtime
  add table public.edizioni, public.show, public.partecipazioni, public.foto;

-- Accessi ---------------------------------------------------------------

alter table public.risultati enable row level security;
alter table public.foto enable row level security;

-- Le righe nascono con la conclusione: prima non c'è nulla da vedere.
create policy leggi on public.risultati for select to authenticated
  using ((select private.sono_host()) or private.partecipo(edizione));
create policy leggi on public.foto for select to authenticated
  using ((select private.sono_host()) or private.partecipo(edizione));

revoke all on public.risultati, public.foto from anon, authenticated;
grant select on public.risultati, public.foto to authenticated;

revoke execute on function
  private.ricalcola_risultati(uuid),
  private.punteggi(),
  private.percorso_valido(text, text),
  private.vedo_file(text, text),
  private.carico_file(text, text),
  private.elimino_file(text, text),
  private.file_in(text, text),
  private.da_cancellare(text[], text[], text[])
  from public, anon, authenticated;
-- Le chiamano le policy di storage.objects, con i permessi di chi legge.
grant execute on function
  private.vedo_file(text, text), private.carico_file(text, text), private.elimino_file(text, text)
  to authenticated;

revoke execute on function
  public.salva_edizione(uuid),
  public.risultato_ufficiale(uuid),
  public.classifica_generale(),
  public.registra_foto(uuid, text, text),
  public.elimina_foto(uuid),
  public.chiudi_foto(uuid, boolean),
  public.imposta_foto_profilo(text),
  public.spazio_usato(),
  public.rimuovi_partecipante(uuid, uuid),
  public.elimina_persona(uuid),
  public.elimina_prova(uuid),
  public.copia_serata(uuid)
  from public, anon;
grant execute on function
  public.salva_edizione(uuid),
  public.risultato_ufficiale(uuid),
  public.classifica_generale(),
  public.registra_foto(uuid, text, text),
  public.elimina_foto(uuid),
  public.chiudi_foto(uuid, boolean),
  public.imposta_foto_profilo(text),
  public.spazio_usato(),
  public.rimuovi_partecipante(uuid, uuid),
  public.elimina_persona(uuid),
  public.elimina_prova(uuid),
  public.copia_serata(uuid)
  to authenticated;
