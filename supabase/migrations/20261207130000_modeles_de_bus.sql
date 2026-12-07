-- ============================================================
-- Modèles de bus partagés (Studio KING-BUS)
--
-- Jusqu'ici, les modèles de bus enregistrés dans le Studio restaient
-- dans le navigateur (localStorage) : invisibles sur un autre appareil
-- ou pour un autre membre de l'équipe, et perdus si on vidait le cache.
-- Ils sont désormais rangés ici, par organisateur.
--
-- Accès : les membres de l'organisateur (propriétaire ou équipe) et
-- les administrateurs. Peut être rejoué.
-- ============================================================

create table if not exists public.bus_templates (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid not null references public.organizers(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  capacity integer not null check (capacity >= 0),
  layout jsonb not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Un seul modèle par nom (sans tenir compte des majuscules) chez un organisateur
create unique index if not exists bus_templates_organizer_name_key
  on public.bus_templates (organizer_id, lower(btrim(name)));

alter table public.bus_templates enable row level security;

revoke all on public.bus_templates from public, anon;
grant select, insert, update, delete on public.bus_templates to authenticated;
grant all on public.bus_templates to service_role;

drop policy if exists "bus_templates_team" on public.bus_templates;
create policy "bus_templates_team" on public.bus_templates for all to authenticated
using (public.is_organizer_member(organizer_id, auth.uid()) or public.has_role(auth.uid(), 'admin'))
with check (public.is_organizer_member(organizer_id, auth.uid()) or public.has_role(auth.uid(), 'admin'));
