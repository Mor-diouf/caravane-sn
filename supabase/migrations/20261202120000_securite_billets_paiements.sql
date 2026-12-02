-- ============================================================
-- SÉCURITÉ : billets, réservations, paiements, organisateurs
--
-- Le paiement est validé MANUELLEMENT par l'organisateur (King Bus).
-- Ces règles empêchent un étudiant de contourner cette validation en
-- appelant la base directement avec la clé publique :
--   - un étudiant ne peut créer qu'une réservation "pending" ;
--   - il ne peut ensuite que l'annuler (pending -> cancelled) ;
--   - seuls l'organisateur, l'admin ou le serveur créent/modifient
--     les billets et les paiements ;
--   - seul un admin peut approuver un organisateur, changer sa
--     commission ou son badge Pro ;
--   - seul un organisateur approuvé peut créer/modifier des caravanes.
--
-- Les fonctions serveur qui utilisent la clé service_role (validation
-- manuelle, scanner, avis...) ne sont pas concernées : auth.uid() y est
-- NULL et la RLS est contournée.
-- ============================================================

-- ---------- Fonctions utilitaires ----------
create or replace function public.can_manage_booking_id(_booking_id uuid, _user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.bookings b
    where b.id = _booking_id and public.can_manage_booking(b.caravan_id, _user_id)
  );
$$;
revoke all on function public.can_manage_booking_id(uuid, uuid) from public, anon;
grant execute on function public.can_manage_booking_id(uuid, uuid) to authenticated;

create or replace function public.is_approved_organizer_member(_organizer_id uuid, _user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_organizer_member(_organizer_id, _user_id)
     and exists (select 1 from public.organizers o where o.id = _organizer_id and o.status = 'approved');
$$;
revoke all on function public.is_approved_organizer_member(uuid, uuid) from public, anon;
grant execute on function public.is_approved_organizer_member(uuid, uuid) to authenticated;

-- ---------- RÉSERVATIONS ----------
-- Création : uniquement pour soi-même et uniquement "en attente".
drop policy if exists "bookings_insert_own" on public.bookings;
create policy "bookings_insert_own" on public.bookings for insert to authenticated
with check (user_id = auth.uid() and status = 'pending');

-- Modification : un étudiant peut seulement annuler sa réservation en attente.
create or replace function public.guard_booking_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Serveur (service_role), tâches planifiées, éditeur SQL, admin, organisateur de la caravane
  if auth.uid() is null
     or public.has_role(auth.uid(), 'admin')
     or public.can_manage_booking(old.caravan_id, auth.uid()) then
    return new;
  end if;

  if not (old.status = 'pending' and new.status = 'cancelled')
     or (to_jsonb(new) - 'status' - 'updated_at') is distinct from (to_jsonb(old) - 'status' - 'updated_at') then
    raise exception 'Modification de réservation non autorisée' using errcode = '42501';
  end if;
  return new;
end; $$;
revoke all on function public.guard_booking_update() from public, anon, authenticated;

drop trigger if exists bookings_guard_update on public.bookings;
create trigger bookings_guard_update before update on public.bookings
for each row execute function public.guard_booking_update();

-- ---------- BILLETS ----------
-- Plus aucun étudiant ne peut créer ou modifier un billet (ex : remettre "used" à "valid").
drop policy if exists "tickets_insert" on public.tickets;
create policy "tickets_insert" on public.tickets for insert to authenticated
with check (public.can_manage_booking_id(booking_id, auth.uid()) or public.has_role(auth.uid(), 'admin'));

drop policy if exists "tickets_update" on public.tickets;
create policy "tickets_update" on public.tickets for update to authenticated
using (public.can_manage_booking_id(booking_id, auth.uid()) or public.has_role(auth.uid(), 'admin'))
with check (public.can_manage_booking_id(booking_id, auth.uid()) or public.has_role(auth.uid(), 'admin'));

-- ---------- PAIEMENTS ----------
-- Un étudiant ne peut plus déclarer lui-même un paiement "paid".
drop policy if exists "payments_insert_own" on public.payments;
drop policy if exists "payments_insert_manager" on public.payments;
create policy "payments_insert_manager" on public.payments for insert to authenticated
with check (public.can_manage_booking_id(booking_id, auth.uid()) or public.has_role(auth.uid(), 'admin'));

-- ---------- ORGANISATEURS ----------
-- Un utilisateur ne peut ni s'auto-approuver, ni baisser sa commission, ni s'activer en Pro.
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
    if new.commission_rate is null or new.commission_rate < 0.05 then
      new.commission_rate := 0.05;
    end if;
    return new;
  end if;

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

-- ---------- CARAVANES ----------
-- Un organisateur non approuvé ne peut pas publier de caravane (ni son lien de paiement Wave).
drop policy if exists "caravans_org_insert" on public.caravans;
create policy "caravans_org_insert" on public.caravans for insert to authenticated
with check (public.is_approved_organizer_member(organizer_id, auth.uid()) or public.has_role(auth.uid(), 'admin'));

drop policy if exists "caravans_org_update" on public.caravans;
create policy "caravans_org_update" on public.caravans for update to authenticated
using (public.is_approved_organizer_member(organizer_id, auth.uid()) or public.has_role(auth.uid(), 'admin'))
with check (public.is_approved_organizer_member(organizer_id, auth.uid()) or public.has_role(auth.uid(), 'admin'));
