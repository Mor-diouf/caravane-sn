-- ============================================================
-- NOTIFICATIONS (voyageurs et équipe)
--
-- Les notifications sont créées par la base elle-même, quel que soit le
-- chemin (application, espace équipe, tâche planifiée, scanner) :
--
-- Voyageurs
--   - réservation confirmée (paiement reçu) ;
--   - réservation annulée, expirée (non payée à temps) ou remboursée ;
--   - départ annulé, changement d'horaire ;
--   - rappels : la veille (20 à 24 h avant) et moins de 2 h avant,
--     si le voyageur les accepte (profiles.notify_departures) ;
--   - gain crédité au scan, retrait envoyé ou refusé ;
--   - annonces de la compagnie, si le voyageur les accepte (notify_promos).
--
-- Équipe (propriétaire + rôles concernés)
--   - nouvelle réservation à valider (Direction, Chef d'agence) ;
--   - départ presque plein, puis complet (Direction, Chef d'agence) ;
--   - demande de retrait de gains (Direction, Comptable) ;
--   - nouvel avis (Direction, Chef d'agence).
--
-- Envoi sur le téléphone (application Android) : chaque nouvelle
-- notification est transmise au site (/api/push), qui l'envoie par
-- Firebase. Rien n'est envoyé tant que private.push_config est vide.
--
-- Remplace l'envoi de SMS par MacroDroid, supprimé.
-- À appliquer dans le SQL Editor de Supabase. Peut être rejoué.
-- ============================================================

begin;

create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

-- ---------- Table notifications ----------
alter table public.notifications add column if not exists link text;
alter table public.notifications add column if not exists dedupe_key text;
do $$ begin
  alter table public.notifications
    add constraint notifications_dedupe_unique unique (user_id, dedupe_key);
exception when duplicate_object or duplicate_table then null; end $$;
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);

-- Chacun ne lit que ses propres notifications (un admin ne voit plus celles des autres).
drop policy if exists "notifications_own_read" on public.notifications;
create policy "notifications_own_read" on public.notifications for select to authenticated
using (user_id = auth.uid());

-- Le voyageur peut seulement marquer ses notifications comme lues.
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

-- ---------- Appareils qui reçoivent les notifications ----------
create table if not exists public.push_tokens (
  token text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  platform text not null default 'android',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_tokens_user_idx on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from anon, authenticated;
grant all on public.push_tokens to service_role;
-- Aucune politique : seul le serveur (service_role) lit et écrit cette table.

-- ---------- Réglages de l'envoi sur téléphone (hors API) ----------
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.push_config (
  id boolean primary key default true check (id),
  endpoint text not null,
  secret text not null
);
-- Pour activer, une seule fois (même secret que PUSH_WEBHOOK_SECRET sur Vercel) :
--   insert into private.push_config (endpoint, secret)
--   values ('https://caravane-sn-indol.vercel.app/api/push', '<secret>')
--   on conflict (id) do update set endpoint = excluded.endpoint, secret = excluded.secret;

-- ---------- Outils ----------
-- Date lisible en français, heure du Sénégal : « mardi 24/12 à 08h00 ».
create or replace function public.fr_when(_ts timestamptz)
returns text language sql stable set search_path = public as $$
  select (array['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi'])
           [extract(dow from _ts at time zone 'Africa/Dakar')::int + 1]
      || ' ' || to_char(_ts at time zone 'Africa/Dakar', 'DD/MM "à" HH24"h"MI');
$$;

-- Montant lisible : 1500 -> « 1 500 F ».
create or replace function public.fr_fcfa(_amount integer)
returns text language sql immutable set search_path = public as $$
  select replace(to_char(coalesce(_amount, 0), 'FM999G999G999'), ',', ' ') || ' F';
$$;

-- Crée une notification. Une même dedupe_key n'est jamais envoyée deux fois au même compte.
create or replace function public.notify_user(
  _user_id uuid, _kind text, _title text, _body text,
  _link text default null, _dedupe text default null
)
returns void language plpgsql security definer set search_path = public as $$
begin
  if _user_id is null then
    return;
  end if;
  insert into public.notifications (user_id, kind, title, body, link, dedupe_key)
  values (_user_id, _kind, _title, _body, _link, _dedupe)
  on conflict (user_id, dedupe_key) do nothing;
end; $$;
revoke all on function public.notify_user(uuid, text, text, text, text, text) from public, anon, authenticated;

-- Membres de l'équipe à prévenir : le propriétaire + les rôles demandés.
-- _organizer_id null = toutes les compagnies approuvées.
create or replace function public.staff_user_ids(_organizer_id uuid, _roles public.team_role[])
returns table (user_id uuid) language sql stable security definer set search_path = public as $$
  select o.owner_id from public.organizers o
  where o.owner_id is not null
    and (o.id = _organizer_id or (_organizer_id is null and o.status = 'approved'))
  union
  select m.user_id from public.organizer_members m
  join public.organizers o on o.id = m.organizer_id
  where m.role = any(_roles)
    and (o.id = _organizer_id or (_organizer_id is null and o.status = 'approved'));
$$;
revoke all on function public.staff_user_ids(uuid, public.team_role[]) from public, anon, authenticated;

-- ---------- Réservations ----------
create or replace function public.notify_booking_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  c record;
  route text;
  who text;
  r record;
begin
  select id, organizer_id, from_label, to_label, departure_at into c
  from public.caravans where id = new.caravan_id;
  if c.id is null then
    return new;
  end if;
  route := c.from_label || ' → ' || c.to_label;

  -- Nouvelle réservation dans l'application : l'équipe doit vérifier le paiement.
  if tg_op = 'INSERT' then
    if new.status = 'pending' and new.channel = 'app' then
      who := coalesce(
        nullif(btrim(new.passenger_name), ''),
        (select nullif(btrim(p.full_name), '') from public.profiles p where p.id = new.user_id),
        'Un voyageur'
      );
      for r in select s.user_id from public.staff_user_ids(c.organizer_id, array['manager','support']::public.team_role[]) s loop
        perform public.notify_user(
          r.user_id, 'info', 'Nouvelle réservation à valider',
          who || ' · ' || new.seats || case when new.seats > 1 then ' places' else ' place' end
            || ' · ' || route || ', ' || public.fr_when(c.departure_at) || ' · réf. ' || new.reference,
          '/organizer/bookings', 'staff-resa:' || new.id
        );
      end loop;
    elsif new.status = 'confirmed' and new.channel = 'app' then
      perform public.notify_user(
        new.user_id, 'success', 'Réservation confirmée',
        'Votre billet ' || route || ' du ' || public.fr_when(c.departure_at) || ' est prêt dans « Mes billets ».',
        '/billets', 'resa-ok:' || new.id
      );
    end if;
    return new;
  end if;

  -- Changement de statut : seulement les réservations faites dans l'application.
  if new.status is not distinct from old.status or new.channel <> 'app' then
    return new;
  end if;

  if new.status = 'confirmed' then
    perform public.notify_user(
      new.user_id, 'success', 'Réservation confirmée',
      'Paiement reçu. Votre billet ' || route || ' du ' || public.fr_when(c.departure_at)
        || ' est prêt dans « Mes billets ».',
      '/billets', 'resa-ok:' || new.id
    );

  elsif new.status in ('cancelled', 'refunded') and old.status in ('pending', 'confirmed') then
    -- Le voyageur a annulé lui-même : pas besoin de le prévenir.
    if auth.uid() is not null and auth.uid() = new.user_id then
      return new;
    end if;

    if new.status = 'refunded' then
      perform public.notify_user(
        new.user_id, 'info', 'Réservation remboursée',
        'Votre réservation ' || new.reference || ' (' || route || ', ' || public.fr_when(c.departure_at)
          || ') a été remboursée.',
        '/billets', 'resa-rembourse:' || new.id
      );
    elsif old.status = 'pending' and auth.uid() is null and old.created_at <= now() - interval '4 hours' then
      -- Annulation automatique (voir cancel_expired_pending_bookings).
      perform public.notify_user(
        new.user_id, 'alert', 'Réservation expirée',
        'Le paiement de votre réservation ' || route || ' du ' || public.fr_when(c.departure_at)
          || ' n''a pas été reçu à temps. Les places ont été libérées : vous pouvez réserver à nouveau.',
        '/', 'resa-annulee:' || new.id
      );
    else
      perform public.notify_user(
        new.user_id, 'alert', 'Réservation annulée',
        'Votre réservation ' || new.reference || ' (' || route || ', ' || public.fr_when(c.departure_at)
          || ') a été annulée. Contactez-nous si vous avez une question.',
        '/billets', 'resa-annulee:' || new.id
      );
    end if;
  end if;
  return new;
end; $$;
revoke all on function public.notify_booking_change() from public, anon, authenticated;

drop trigger if exists bookings_notify on public.bookings;
create trigger bookings_notify after insert or update of status on public.bookings
for each row execute function public.notify_booking_change();

-- ---------- Départs ----------
create or replace function public.notify_caravan_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  route text;
  v_kind text;
  v_title text;
  v_body text;
  v_key text;
  v_link text := '/billets';
  threshold integer;
  r record;
begin
  route := new.from_label || ' → ' || new.to_label;

  -- Voyageurs : départ annulé ou heure changée (départs publiés, pas encore partis).
  if old.status in ('published', 'full') and old.departure_at > now() - interval '1 hour' then
    if new.status = 'cancelled' then
      v_kind := 'alert';
      v_title := 'Départ annulé';
      v_body := 'Le départ ' || route || ' du ' || public.fr_when(old.departure_at)
        || ' est annulé. Contactez-nous pour changer de date ou être remboursé.';
      v_key := 'depart-annule:' || new.id;
    elsif new.departure_at is distinct from old.departure_at then
      v_kind := 'warning';
      v_title := 'Changement d''horaire';
      v_body := route || ' : départ ' || public.fr_when(new.departure_at)
        || ' au lieu de ' || public.fr_when(old.departure_at) || '.';
      v_key := 'horaire:' || new.id || ':' || extract(epoch from new.departure_at)::bigint;
    end if;

    if v_title is not null then
      for r in
        select distinct b.user_id from public.bookings b
        where b.caravan_id = new.id and b.status in ('pending', 'confirmed') and b.channel = 'app'
      loop
        perform public.notify_user(r.user_id, v_kind, v_title, v_body, v_link, v_key);
      end loop;
    end if;
  end if;

  -- Équipe : départ presque plein, puis complet.
  if new.seats_left is distinct from old.seats_left
     and new.status in ('published', 'full')
     and new.departure_at > now() then
    threshold := greatest(2, ceil(new.total_seats * 0.1)::integer);
    v_title := null;
    if new.seats_left = 0 and old.seats_left > 0 then
      v_title := 'Départ complet';
      v_body := route || ', ' || public.fr_when(new.departure_at) || ' : toutes les places sont vendues.';
      v_key := 'staff-complet:' || new.id;
    elsif new.seats_left > 0 and new.seats_left <= threshold and old.seats_left > threshold then
      v_title := 'Départ presque plein';
      v_body := route || ', ' || public.fr_when(new.departure_at) || ' : plus que '
        || new.seats_left || case when new.seats_left > 1 then ' places.' else ' place.' end;
      v_key := 'staff-presque-plein:' || new.id;
    end if;

    if v_title is not null then
      for r in select s.user_id from public.staff_user_ids(new.organizer_id, array['manager','support']::public.team_role[]) s loop
        perform public.notify_user(r.user_id, 'info', v_title, v_body, '/organizer/caravans', v_key);
      end loop;
    end if;
  end if;
  return new;
end; $$;
revoke all on function public.notify_caravan_change() from public, anon, authenticated;

drop trigger if exists caravans_notify on public.caravans;
create trigger caravans_notify after update of status, departure_at, seats_left on public.caravans
for each row execute function public.notify_caravan_change();

-- ---------- Rappels avant le départ ----------
-- Lancée toutes les 10 minutes. La clé contient l'heure du départ : si
-- l'heure change, le voyageur reçoit de nouveaux rappels.
create or replace function public.send_departure_reminders()
returns void language plpgsql security definer set search_path = public as $$
declare
  r record;
  place text;
begin
  for r in
    select b.id, b.user_id, b.pickup_stop, c.from_label, c.to_label, c.departure_at, c.pickup,
           (select string_agg(t.seat_number, ', ' order by t.seat_number)
              from public.tickets t
             where t.booking_id = b.id and t.status <> 'void' and t.seat_number is not null) as seats_txt
    from public.bookings b
    join public.caravans c on c.id = b.caravan_id
    join public.profiles p on p.id = b.user_id
    where b.status = 'confirmed'
      and b.channel = 'app'
      and c.status in ('published', 'full')
      and p.notify_departures
      and (
        (c.departure_at > now() and c.departure_at <= now() + interval '2 hours')
        or (c.departure_at > now() + interval '20 hours' and c.departure_at <= now() + interval '24 hours')
      )
  loop
    place := coalesce(nullif(btrim(r.pickup_stop), ''), r.pickup);
    if r.departure_at <= now() + interval '2 hours' then
      perform public.notify_user(
        r.user_id, 'info', 'Départ dans moins de 2 heures',
        r.from_label || ' → ' || r.to_label || ' à '
          || to_char(r.departure_at at time zone 'Africa/Dakar', 'HH24"h"MI')
          || '. Rendez-vous : ' || place
          || coalesce('. Siège ' || r.seats_txt, '')
          || '. Gardez votre QR code à portée de main.',
        '/billets', 'rappel-2h:' || r.id || ':' || extract(epoch from r.departure_at)::bigint
      );
    else
      perform public.notify_user(
        r.user_id, 'info', 'Votre voyage approche',
        r.from_label || ' → ' || r.to_label || ', ' || public.fr_when(r.departure_at)
          || '. Rendez-vous : ' || place
          || coalesce('. Siège ' || r.seats_txt, '') || '.',
        '/billets', 'rappel-veille:' || r.id || ':' || extract(epoch from r.departure_at)::bigint
      );
    end if;
  end loop;
end; $$;
revoke all on function public.send_departure_reminders() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('departure-reminders');
exception when others then null;
end $$;
select cron.schedule('departure-reminders', '*/10 * * * *', $$ select public.send_departure_reminders(); $$);

-- ---------- Gains voyageurs ----------
create or replace function public.notify_loyalty_gain()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.notify_user(
    new.user_id, 'success', '+' || public.fr_fcfa(new.amount_fcfa) || ' de gains',
    'Merci d''avoir voyagé avec nous ! Ce gain s''ajoute à votre solde, à retirer sur Wave.',
    '/profil', 'gain:' || new.id
  );
  return new;
end; $$;
revoke all on function public.notify_loyalty_gain() from public, anon, authenticated;

drop trigger if exists loyalty_gains_notify on public.loyalty_gains;
create trigger loyalty_gains_notify after insert on public.loyalty_gains
for each row execute function public.notify_loyalty_gain();

create or replace function public.notify_loyalty_withdrawal()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  who text;
  r record;
begin
  if tg_op = 'INSERT' then
    who := coalesce((select nullif(btrim(p.full_name), '') from public.profiles p where p.id = new.user_id), 'Un voyageur');
    for r in select s.user_id from public.staff_user_ids(null, array['manager','finance']::public.team_role[]) s loop
      perform public.notify_user(
        r.user_id, 'info', 'Demande de retrait de gains',
        who || ' demande ' || public.fr_fcfa(new.amount_fcfa) || ' sur Wave (' || new.wave_phone || ').',
        '/organizer/gains', 'staff-retrait:' || new.id
      );
    end loop;
    return new;
  end if;

  if new.status is not distinct from old.status then
    return new;
  end if;
  if new.status = 'paid' then
    perform public.notify_user(
      new.user_id, 'success', 'Retrait envoyé',
      public.fr_fcfa(new.amount_fcfa) || ' ont été envoyés sur votre Wave (' || new.wave_phone || ').',
      '/profil', 'retrait:' || new.id
    );
  elsif new.status = 'rejected' then
    perform public.notify_user(
      new.user_id, 'alert', 'Retrait refusé',
      'Votre demande de ' || public.fr_fcfa(new.amount_fcfa) || ' n''a pas été acceptée'
        || coalesce(' : ' || nullif(btrim(new.note), ''), '') || '. Le montant est rendu à votre solde.',
      '/profil', 'retrait:' || new.id
    );
  end if;
  return new;
end; $$;
revoke all on function public.notify_loyalty_withdrawal() from public, anon, authenticated;

drop trigger if exists loyalty_withdrawals_notify on public.loyalty_withdrawals;
create trigger loyalty_withdrawals_notify after insert or update of status on public.loyalty_withdrawals
for each row execute function public.notify_loyalty_withdrawal();

-- ---------- Avis ----------
create or replace function public.notify_new_review()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r record;
begin
  for r in select s.user_id from public.staff_user_ids(new.organizer_id, array['manager','support']::public.team_role[]) s loop
    perform public.notify_user(
      r.user_id, 'info', 'Nouvel avis ' || repeat('★', new.rating) || repeat('☆', 5 - new.rating),
      coalesce(left(nullif(btrim(new.comment), ''), 140), 'Sans commentaire.'),
      '/organizer/reputation', 'staff-avis:' || new.id
    );
  end loop;
  return new;
end; $$;
revoke all on function public.notify_new_review() from public, anon, authenticated;

drop trigger if exists reviews_notify on public.reviews;
create trigger reviews_notify after insert on public.reviews
for each row execute function public.notify_new_review();

-- ---------- Annonces de la compagnie ----------
-- Appelée par le serveur après contrôle du rôle (Direction). Seulement aux
-- voyageurs qui acceptent les offres et nouveautés. Renvoie le nombre de destinataires.
create or replace function public.send_announcement(_title text, _body text)
returns integer language plpgsql security definer set search_path = public as $$
declare
  n integer;
  key text := 'annonce:' || gen_random_uuid();
begin
  if coalesce(btrim(_title), '') = '' or coalesce(btrim(_body), '') = '' then
    raise exception 'Le titre et le message sont obligatoires.' using errcode = '22023';
  end if;
  insert into public.notifications (user_id, kind, title, body, link, dedupe_key)
  select p.id, 'promo', btrim(_title), btrim(_body), '/', key
  from public.profiles p
  where p.notify_promos and not p.is_blocked
  on conflict (user_id, dedupe_key) do nothing;
  get diagnostics n = row_count;
  return n;
end; $$;
revoke all on function public.send_announcement(text, text) from public, anon, authenticated;
grant execute on function public.send_announcement(text, text) to service_role;

-- ---------- Envoi sur le téléphone ----------
create or replace function public.dispatch_push()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
declare
  cfg record;
begin
  select endpoint, secret into cfg from private.push_config where id;
  if cfg.endpoint is null
     or not exists (select 1 from public.push_tokens t where t.user_id = new.user_id) then
    return new;
  end if;
  perform net.http_post(
    url := cfg.endpoint,
    body := jsonb_build_object('id', new.id),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', cfg.secret),
    timeout_milliseconds := 5000
  );
  return new;
exception when others then
  -- L'envoi sur téléphone ne doit jamais empêcher la notification d'exister.
  return new;
end; $$;
revoke all on function public.dispatch_push() from public, anon, authenticated;

drop trigger if exists notifications_dispatch_push on public.notifications;
create trigger notifications_dispatch_push after insert on public.notifications
for each row execute function public.dispatch_push();

commit;

notify pgrst, 'reload schema';
