-- ============================================================
-- GAINS VOYAGEURS (remplace le programme à paliers du 8 décembre)
--
-- Règle décidée par King-Bus le 13 décembre 2026 :
--   - chaque billet acheté DANS L'APPLICATION depuis un compte rapporte
--     100 F à ce compte, y compris le billet du client lui-même et ceux
--     qu'il achète pour ses amis ;
--   - le gain est acquis quand le billet est scanné « Embarqué »
--     (pas à l'achat : un billet remboursé ne rapporte rien) ;
--   - le client retire ses gains par multiples de 500 F (500, 1 000,
--     1 500…), King-Bus les lui envoie sur Wave ;
--   - chaque gain expire 12 mois après avoir été acquis. Un retrait
--     utilise toujours les gains les plus anciens en premier.
--
-- Les montants sont réglables dans la table loyalty_settings.
-- À appliquer dans le SQL Editor de Supabase. Peut être rejoué.
-- ============================================================

begin;

-- ---------- Canal de vente des réservations ----------
-- « app » : réservée par le client dans l'application (rapporte des gains).
-- « guichet » : vendue par l'équipe au guichet (ne rapporte rien).
alter table public.bookings
  add column if not exists channel text not null default 'app';
do $$ begin
  alter table public.bookings
    add constraint bookings_channel_check check (channel in ('app', 'guichet'));
exception when duplicate_object then null; end $$;

-- ---------- Réglages ----------
create table if not exists public.loyalty_settings (
  id boolean primary key default true check (id),
  gain_per_ticket_fcfa integer not null default 100 check (gain_per_ticket_fcfa >= 0),
  withdrawal_step_fcfa integer not null default 500 check (withdrawal_step_fcfa > 0),
  validity_months integer not null default 12 check (validity_months > 0),
  updated_at timestamptz not null default now()
);
insert into public.loyalty_settings (id) values (true) on conflict (id) do nothing;

alter table public.loyalty_settings enable row level security;
grant select on public.loyalty_settings to anon, authenticated;
grant all on public.loyalty_settings to service_role;
drop policy if exists "loyalty_settings_read" on public.loyalty_settings;
create policy "loyalty_settings_read" on public.loyalty_settings for select to anon, authenticated using (true);

-- ---------- Gains (un par billet embarqué) ----------
create table if not exists public.loyalty_gains (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  ticket_id uuid unique references public.tickets(id) on delete set null,
  booking_id uuid references public.bookings(id) on delete set null,
  amount_fcfa integer not null check (amount_fcfa > 0),
  earned_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists loyalty_gains_user_idx on public.loyalty_gains (user_id, earned_at);

alter table public.loyalty_gains enable row level security;
grant select on public.loyalty_gains to authenticated;
grant all on public.loyalty_gains to service_role;
drop policy if exists "loyalty_gains_own" on public.loyalty_gains;
create policy "loyalty_gains_own" on public.loyalty_gains for select to authenticated
using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

-- ---------- Demandes de retrait ----------
create table if not exists public.loyalty_withdrawals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  amount_fcfa integer not null check (amount_fcfa > 0),
  wave_phone text not null,
  status text not null default 'requested' check (status in ('requested', 'paid', 'rejected')),
  requested_at timestamptz not null default now(),
  processed_at timestamptz,
  processed_by uuid references auth.users(id) on delete set null,
  note text
);
create index if not exists loyalty_withdrawals_user_idx on public.loyalty_withdrawals (user_id, requested_at);
create index if not exists loyalty_withdrawals_status_idx on public.loyalty_withdrawals (status, requested_at);

alter table public.loyalty_withdrawals enable row level security;
grant select on public.loyalty_withdrawals to authenticated;
grant all on public.loyalty_withdrawals to service_role;
drop policy if exists "loyalty_withdrawals_own" on public.loyalty_withdrawals;
create policy "loyalty_withdrawals_own" on public.loyalty_withdrawals for select to authenticated
using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));
-- Aucune écriture directe : les demandes passent par loyalty_request_withdrawal,
-- et leur traitement par le serveur après contrôle du rôle (Direction, Comptable).

-- ---------- Gain automatique au scan « Embarqué » ----------
create or replace function public.loyalty_credit_ticket()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  b record;
  s record;
begin
  if new.status <> 'used' or (tg_op = 'UPDATE' and old.status = 'used') then
    return new;
  end if;

  select user_id, status, channel into b from public.bookings where id = new.booking_id;
  if b.user_id is null or b.channel <> 'app' or b.status <> 'confirmed' then
    return new;
  end if;

  select * into s from public.loyalty_settings where id;
  if s.gain_per_ticket_fcfa is null or s.gain_per_ticket_fcfa <= 0 then
    return new;
  end if;

  insert into public.loyalty_gains (user_id, ticket_id, booking_id, amount_fcfa, earned_at, expires_at)
  values (
    b.user_id, new.id, new.booking_id, s.gain_per_ticket_fcfa,
    coalesce(new.checked_in_at, now()),
    coalesce(new.checked_in_at, now()) + make_interval(months => s.validity_months)
  )
  on conflict (ticket_id) do nothing;
  return new;
end; $$;
revoke all on function public.loyalty_credit_ticket() from public, anon, authenticated;

drop trigger if exists tickets_loyalty_credit on public.tickets;
create trigger tickets_loyalty_credit after insert or update of status on public.tickets
for each row execute function public.loyalty_credit_ticket();

-- ---------- Solde ----------
-- Rejoue l'historique : chaque retrait (sauf refusé) consomme les gains les
-- plus anciens encore valables à sa date. Renvoie le solde disponible, la
-- part qui expire dans les 30 jours et la prochaine date d'expiration.
create or replace function public.loyalty_balance(_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  w record;
  rem integer[];
  earned timestamptz[];
  expires timestamptz[];
  n integer;
  i integer;
  need integer;
  take integer;
  available integer := 0;
  expiring integer := 0;
  next_expiry timestamptz;
begin
  select coalesce(array_agg(amount_fcfa order by earned_at, id), '{}'),
         coalesce(array_agg(earned_at order by earned_at, id), '{}'),
         coalesce(array_agg(expires_at order by earned_at, id), '{}')
    into rem, earned, expires
    from public.loyalty_gains where user_id = _user_id;
  n := coalesce(array_length(rem, 1), 0);

  for w in
    select amount_fcfa, requested_at from public.loyalty_withdrawals
    where user_id = _user_id and status <> 'rejected'
    order by requested_at, id
  loop
    need := w.amount_fcfa;
    for i in 1..n loop
      exit when need = 0;
      if rem[i] > 0 and earned[i] <= w.requested_at and expires[i] > w.requested_at then
        take := least(rem[i], need);
        rem[i] := rem[i] - take;
        need := need - take;
      end if;
    end loop;
  end loop;

  for i in 1..n loop
    if rem[i] > 0 and expires[i] > now() then
      available := available + rem[i];
      if expires[i] <= now() + interval '30 days' then
        expiring := expiring + rem[i];
      end if;
      if next_expiry is null or expires[i] < next_expiry then
        next_expiry := expires[i];
      end if;
    end if;
  end loop;

  return jsonb_build_object(
    'available', available,
    'expiring_soon', expiring,
    'next_expiry', next_expiry
  );
end; $$;
revoke all on function public.loyalty_balance(uuid) from public, anon, authenticated;
grant execute on function public.loyalty_balance(uuid) to service_role;

-- ---------- Demande de retrait ----------
-- Appelée par le serveur (service_role) au nom du client connecté.
-- Verrou par client : deux demandes simultanées ne peuvent pas dépenser le même solde.
create or replace function public.loyalty_request_withdrawal(_user_id uuid, _amount integer, _wave_phone text)
returns public.loyalty_withdrawals language plpgsql security definer set search_path = public as $$
declare
  s record;
  bal integer;
  result_row public.loyalty_withdrawals;
begin
  perform pg_advisory_xact_lock(hashtext('loyalty:' || _user_id::text));
  select * into s from public.loyalty_settings where id;

  if _amount is null or _amount < s.withdrawal_step_fcfa or _amount % s.withdrawal_step_fcfa <> 0 then
    raise exception 'Le retrait doit être un multiple de % F.', s.withdrawal_step_fcfa using errcode = '22023';
  end if;
  if coalesce(btrim(_wave_phone), '') = '' then
    raise exception 'Indiquez le numéro Wave qui recevra l''argent.' using errcode = '22023';
  end if;
  if exists (select 1 from public.loyalty_withdrawals where user_id = _user_id and status = 'requested') then
    raise exception 'Vous avez déjà une demande de retrait en cours.' using errcode = '22023';
  end if;

  bal := (public.loyalty_balance(_user_id)->>'available')::integer;
  if _amount > bal then
    raise exception 'Solde insuffisant : vous avez % F disponibles.', bal using errcode = '22023';
  end if;

  insert into public.loyalty_withdrawals (user_id, amount_fcfa, wave_phone)
  values (_user_id, _amount, btrim(_wave_phone))
  returning * into result_row;
  return result_row;
end; $$;
revoke all on function public.loyalty_request_withdrawal(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.loyalty_request_withdrawal(uuid, integer, text) to service_role;

-- ---------- Connexion Google : nom et photo du compte Google ----------
-- Google envoie « full_name » ou « name » et « avatar_url » ou « picture ».
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email, phone, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''),
    new.email,
    new.raw_user_meta_data->>'phone',
    coalesce(new.raw_user_meta_data->>'avatar_url', new.raw_user_meta_data->>'picture')
  ) on conflict (id) do nothing;
  insert into public.user_roles (user_id, role) values (new.id, 'student')
  on conflict (user_id, role) do nothing;
  return new;
end; $$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

commit;

notify pgrst, 'reload schema';
