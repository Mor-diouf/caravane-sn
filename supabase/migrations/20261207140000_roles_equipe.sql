-- ============================================================
-- Rôles de l'équipe King-Bus appliqués dans la base
--
-- Rôles (colonne organizer_members.role) :
--   manager = Direction, support = Chef d'agence,
--   scanner = Contrôleur, finance = Comptable.
--
-- Le serveur vérifie déjà le rôle avant chaque action. Cette migration
-- ajoute la même règle dans la base : seuls le propriétaire, la
-- Direction et les chefs d'agence peuvent modifier départs, réservations,
-- billets, paiements et modèles de bus, même en passant directement
-- par l'API Supabase. La lecture reste ouverte à toute l'équipe.
--
-- Les demandes de retrait (payouts) ne sont plus utilisées : King-Bus
-- encaisse directement. Plus aucune demande ne peut être créée.
--
-- Peut être rejoué.
-- ============================================================

-- ---------- Fonctions ----------
create or replace function public.can_operate_organizer(_organizer_id uuid, _user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.organizers o where o.id = _organizer_id and o.owner_id = _user_id)
      or exists (
        select 1 from public.organizer_members m
        where m.organizer_id = _organizer_id and m.user_id = _user_id and m.role in ('manager', 'support')
      );
$$;
revoke all on function public.can_operate_organizer(uuid, uuid) from public, anon;
grant execute on function public.can_operate_organizer(uuid, uuid) to authenticated;

create or replace function public.can_operate_booking(_caravan_id uuid, _user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.caravans c
    where c.id = _caravan_id and public.can_operate_organizer(c.organizer_id, _user_id)
  );
$$;
revoke all on function public.can_operate_booking(uuid, uuid) from public, anon;
grant execute on function public.can_operate_booking(uuid, uuid) to authenticated;

create or replace function public.can_operate_booking_id(_booking_id uuid, _user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.bookings b
    where b.id = _booking_id and public.can_operate_booking(b.caravan_id, _user_id)
  );
$$;
revoke all on function public.can_operate_booking_id(uuid, uuid) from public, anon;
grant execute on function public.can_operate_booking_id(uuid, uuid) to authenticated;

-- ---------- Départs (caravans) ----------
drop policy if exists "caravans_org_insert" on public.caravans;
create policy "caravans_org_insert" on public.caravans for insert to authenticated
with check (
  (public.is_approved_organizer_member(organizer_id, auth.uid()) and public.can_operate_organizer(organizer_id, auth.uid()))
  or public.has_role(auth.uid(), 'admin')
);

drop policy if exists "caravans_org_update" on public.caravans;
create policy "caravans_org_update" on public.caravans for update to authenticated
using (
  (public.is_approved_organizer_member(organizer_id, auth.uid()) and public.can_operate_organizer(organizer_id, auth.uid()))
  or public.has_role(auth.uid(), 'admin')
)
with check (
  (public.is_approved_organizer_member(organizer_id, auth.uid()) and public.can_operate_organizer(organizer_id, auth.uid()))
  or public.has_role(auth.uid(), 'admin')
);

drop policy if exists "caravans_org_delete" on public.caravans;
create policy "caravans_org_delete" on public.caravans for delete to authenticated
using (public.can_operate_organizer(organizer_id, auth.uid()) or public.has_role(auth.uid(), 'admin'));

-- ---------- Réservations ----------
drop policy if exists "bookings_update" on public.bookings;
create policy "bookings_update" on public.bookings for update to authenticated
using (user_id = auth.uid() or public.can_operate_booking(caravan_id, auth.uid()) or public.has_role(auth.uid(), 'admin'))
with check (user_id = auth.uid() or public.can_operate_booking(caravan_id, auth.uid()) or public.has_role(auth.uid(), 'admin'));

drop policy if exists "bookings_delete_cancelled" on public.bookings;
create policy "bookings_delete_cancelled" on public.bookings for delete to authenticated
using (
  status = 'cancelled'
  and (public.can_operate_booking(caravan_id, auth.uid()) or public.has_role(auth.uid(), 'admin'))
);

-- Garde des modifications : seuls l'équipe qui opère, l'admin et le serveur
-- modifient librement ; un voyageur peut seulement annuler sa réservation en attente.
create or replace function public.guard_booking_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null
     or public.has_role(auth.uid(), 'admin')
     or public.can_operate_booking(old.caravan_id, auth.uid()) then
    return new;
  end if;

  if not (old.status = 'pending' and new.status = 'cancelled')
     or (to_jsonb(new) - 'status' - 'updated_at') is distinct from (to_jsonb(old) - 'status' - 'updated_at') then
    raise exception 'Modification de réservation non autorisée' using errcode = '42501';
  end if;
  return new;
end; $$;
revoke all on function public.guard_booking_update() from public, anon, authenticated;

-- ---------- Billets ----------
drop policy if exists "tickets_insert" on public.tickets;
create policy "tickets_insert" on public.tickets for insert to authenticated
with check (public.can_operate_booking_id(booking_id, auth.uid()) or public.has_role(auth.uid(), 'admin'));

drop policy if exists "tickets_update" on public.tickets;
create policy "tickets_update" on public.tickets for update to authenticated
using (public.can_operate_booking_id(booking_id, auth.uid()) or public.has_role(auth.uid(), 'admin'))
with check (public.can_operate_booking_id(booking_id, auth.uid()) or public.has_role(auth.uid(), 'admin'));

-- ---------- Paiements ----------
drop policy if exists "payments_insert_manager" on public.payments;
create policy "payments_insert_manager" on public.payments for insert to authenticated
with check (public.can_operate_booking_id(booking_id, auth.uid()) or public.has_role(auth.uid(), 'admin'));

-- ---------- Demandes de retrait : plus utilisées ----------
drop policy if exists "payouts_request" on public.payouts;

-- ---------- Modèles de bus ----------
drop policy if exists "bus_templates_team" on public.bus_templates;
drop policy if exists "bus_templates_read" on public.bus_templates;
drop policy if exists "bus_templates_write" on public.bus_templates;
create policy "bus_templates_read" on public.bus_templates for select to authenticated
using (public.is_organizer_member(organizer_id, auth.uid()) or public.has_role(auth.uid(), 'admin'));
create policy "bus_templates_write" on public.bus_templates for all to authenticated
using (public.can_operate_organizer(organizer_id, auth.uid()) or public.has_role(auth.uid(), 'admin'))
with check (public.can_operate_organizer(organizer_id, auth.uid()) or public.has_role(auth.uid(), 'admin'));

notify pgrst, 'reload schema';
