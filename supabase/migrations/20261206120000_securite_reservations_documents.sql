-- ============================================================
-- SÉCURITÉ (2) : réservations, sièges, pièces d'identité,
-- blocage, avis, versements
--
-- À appliquer APRÈS 20261202120000_securite_billets_paiements.sql.
--
--   1. Les réservations ne sont plus créées que par le serveur
--      (montant recalculé côté serveur, l'étudiant ne peut plus le choisir).
--   2. Un siège ne peut plus être réservé deux fois, et on ne peut plus
--      réserver plus de places qu'il n'en reste (verrou sur la caravane).
--   3. Les pièces d'identité des organisateurs quittent la table publique
--      "organizers" pour une table privée lisible par le serveur seulement.
--   4. Un utilisateur bloqué ne peut plus se débloquer lui-même.
--   5. Les avis ne sont plus écrits que par le serveur (réservation confirmée
--      obligatoire) ; un étudiant ne peut plus republier un avis masqué.
--   6. Les demandes de versement ne sont plus créées que par le serveur
--      (statut "requested" et montant limité au solde disponible).
-- ============================================================

-- ---------- 1. RÉSERVATIONS : création par le serveur uniquement ----------
drop policy if exists "bookings_insert_own" on public.bookings;
revoke insert on public.bookings from anon, authenticated;

-- ---------- 2. SIÈGES : pas de double réservation, pas de surréservation ----------
create or replace function public.check_booking_seats()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_seats_left integer;
  v_taken text[];
  v_becomes_active boolean;
  v_confirming boolean;
begin
  if new.status not in ('pending', 'confirmed') then
    return new;
  end if;

  -- Nouvelle réservation, ou réservation annulée/remboursée réactivée
  v_becomes_active := tg_op = 'INSERT' or old.status in ('cancelled', 'refunded');
  -- Validation d'une réservation en attente (elle a pu dépasser les 4 h et
  -- son siège a pu être repris entre-temps)
  v_confirming := tg_op = 'UPDATE' and old.status = 'pending' and new.status = 'confirmed';

  if not v_becomes_active and not v_confirming then
    return new;
  end if;

  -- Verrou : les réservations simultanées sur une même caravane passent une par une
  select seats_left into v_seats_left
  from public.caravans where id = new.caravan_id
  for update;
  if not found then
    raise exception 'Caravane introuvable';
  end if;

  if v_becomes_active and v_seats_left < new.seats then
    raise exception 'Il ne reste pas assez de places disponibles';
  end if;

  if coalesce(array_length(new.selected_seats, 1), 0) > 0 then
    if array_length(new.selected_seats, 1) <> new.seats then
      raise exception 'Le nombre de sièges choisis ne correspond pas au nombre de places';
    end if;
    if (select count(distinct s) from unnest(new.selected_seats) as s) <> new.seats then
      raise exception 'Le même siège a été choisi deux fois';
    end if;

    -- Même règle que l'affichage des sièges : confirmée, ou en attente depuis moins de 4 h
    select array_agg(distinct s order by s) into v_taken
    from public.bookings b
    cross join lateral unnest(b.selected_seats) as s
    where b.caravan_id = new.caravan_id
      and b.id <> new.id
      and (b.status = 'confirmed'
           or (b.status = 'pending' and b.created_at > now() - interval '4 hours'))
      and s = any (new.selected_seats);

    if v_taken is not null then
      raise exception 'Siège(s) déjà réservé(s) : %', array_to_string(v_taken, ', ');
    end if;
  end if;

  return new;
end; $$;
revoke all on function public.check_booking_seats() from public, anon, authenticated;

drop trigger if exists bookings_check_seats on public.bookings;
create trigger bookings_check_seats before insert or update of status on public.bookings
for each row execute function public.check_booking_seats();

-- ---------- 3. PIÈCES D'IDENTITÉ : table privée ----------
create table if not exists public.organizer_documents (
  organizer_id uuid primary key references public.organizers(id) on delete cascade,
  student_card text,
  id_card text,
  submitted_at timestamptz not null default now()
);
alter table public.organizer_documents enable row level security;
-- Aucune règle d'accès : ni anon ni authenticated ne peuvent lire ou écrire.
revoke all on public.organizer_documents from public, anon, authenticated;
grant all on public.organizer_documents to service_role;

-- Reprise des documents déjà déposés, puis effacement de la colonne publique
insert into public.organizer_documents (organizer_id, student_card, id_card, submitted_at)
select o.id, o.documents ->> 'student_card', o.documents ->> 'id_card', o.created_at
from public.organizers o
where jsonb_typeof(o.documents) = 'object'
  and (o.documents ? 'student_card' or o.documents ? 'id_card')
on conflict (organizer_id) do nothing;

update public.organizers set documents = '[]'::jsonb where documents <> '[]'::jsonb;

-- La garde des organisateurs empêche aussi de réécrire "documents" via l'API
create or replace function public.guard_organizer_write()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.has_role(auth.uid(), 'admin') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.is_pro := false;
    new.rating := 0;
    new.verified_at := null;
    new.verified_by := null;
    new.documents := '[]'::jsonb;
    if new.commission_rate is null or new.commission_rate < 0.05 then
      new.commission_rate := 0.05;
    end if;
    return new;
  end if;

  new.documents := old.documents;

  if new.status is distinct from old.status
     or new.is_pro is distinct from old.is_pro
     or new.commission_rate is distinct from old.commission_rate
     or new.rating is distinct from old.rating
     or new.verified_at is distinct from old.verified_at
     or new.verified_by is distinct from old.verified_by
     or new.owner_id is distinct from old.owner_id then
    raise exception 'Seul un administrateur peut modifier le statut, la commission ou le badge Pro'
      using errcode = '42501';
  end if;
  return new;
end; $$;
revoke all on function public.guard_organizer_write() from public, anon, authenticated;

drop trigger if exists organizers_guard_write on public.organizers;
create trigger organizers_guard_write before insert or update on public.organizers
for each row execute function public.guard_organizer_write();

-- ---------- 4. BLOCAGE : seul un admin peut (dé)bloquer ----------
create or replace function public.guard_profile_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.has_role(auth.uid(), 'admin') then
    return new;
  end if;
  if new.is_blocked is distinct from old.is_blocked or new.id is distinct from old.id then
    raise exception 'Modification du profil non autorisée' using errcode = '42501';
  end if;
  return new;
end; $$;
revoke all on function public.guard_profile_update() from public, anon, authenticated;

drop trigger if exists profiles_guard_update on public.profiles;
create trigger profiles_guard_update before update on public.profiles
for each row execute function public.guard_profile_update();

-- ---------- 5. AVIS : écriture par le serveur, modération par l'admin ----------
drop policy if exists "reviews_insert_own" on public.reviews;
drop policy if exists "reviews_update" on public.reviews;
drop policy if exists "reviews_update_admin" on public.reviews;
create policy "reviews_update_admin" on public.reviews for update to authenticated
using (public.has_role(auth.uid(), 'admin'))
with check (public.has_role(auth.uid(), 'admin'));

-- ---------- 6. VERSEMENTS : demande par le serveur uniquement ----------
drop policy if exists "payouts_request" on public.payouts;
