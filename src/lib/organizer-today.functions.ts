import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Une réservation en attente (Wave / Orange Money à vérifier). */
export type TodayPending = {
  id: string;
  reference: string;
  passenger: string;
  phone: string | null;
  seats: number;
  amount: number;
  createdAt: string;
  method: string | null;
  externalRef: string | null;
  route: string;
  departureAt: string;
};

export type TodayDeparture = {
  id: string;
  from: string;
  to: string;
  departureAt: string;
  status: string;
  capacity: number;
  /** Places prises (payées + en attente). */
  booked: number;
  confirmedSeats: number;
  pendingSeats: number;
  /** Billets émis / déjà montés à bord. */
  tickets: number;
  boarded: number;
  revenue: number;
};

const DAY = 86_400_000;
const HOLD_MS = 4 * 3600_000;

/** Début du jour à Dakar (UTC+0, pas d'heure d'été). */
const startOfDakarDay = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

export const organizerToday = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requirePermission } = await import("@/lib/dash.server");
    const { can } = await import("@/lib/staff-roles");
    const { organizerId, role } = await requirePermission(context.supabase, context.userId, "passengers");
    // Permission vérifiée ci-dessus : lecture avec le client serveur, filtrée sur la compagnie.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const supabase = supabaseAdmin || context.supabase;
    const seesMoney = can(role, "finance");

    const now = new Date();
    const start = startOfDakarDay(now);
    const tomorrow = new Date(start.getTime() + DAY);
    const horizon = new Date(start.getTime() + 8 * DAY);

    const [caravans, pending, paid, org] = await Promise.all([
      supabase
        .from("caravans")
        .select(
          `id, from_label, to_label, departure_at, status, total_seats, seats_left,
           bookings(seats, amount_fcfa, status, created_at, tickets(status, checked_in_at))`,
        )
        .eq("organizer_id", organizerId)
        .neq("status", "cancelled")
        .gte("departure_at", start.toISOString())
        .lt("departure_at", horizon.toISOString())
        .order("departure_at", { ascending: true }),
      supabase
        .from("bookings")
        .select(
          `id, reference, passenger_name, payer_phone, seats, amount_fcfa, created_at,
           payments(method, external_ref, status),
           caravans!inner(organizer_id, from_label, to_label, departure_at)`,
          { count: "exact" },
        )
        .eq("status", "pending")
        .eq("caravans.organizer_id", organizerId)
        .gte("caravans.departure_at", now.toISOString())
        .order("created_at", { ascending: true })
        .limit(8),
      seesMoney
        ? supabase
            .from("payments")
            .select("amount_fcfa, method, bookings!inner(caravans!inner(organizer_id))")
            .eq("status", "paid")
            .eq("bookings.caravans.organizer_id", organizerId)
            .gte("paid_at", start.toISOString())
            .lt("paid_at", tomorrow.toISOString())
        : Promise.resolve({ data: [] as { amount_fcfa: number; method: string }[], error: null }),
      supabase.from("organizers").select("name").eq("id", organizerId).maybeSingle(),
    ]);
    for (const r of [caravans, pending, paid, org]) if (r.error) throw new Error(r.error.message);

    const departures: TodayDeparture[] = (caravans.data ?? []).map((c) => {
      const live = (c.bookings ?? []).filter(
        (b) =>
          b.status === "confirmed" ||
          (b.status === "pending" && now.getTime() - new Date(b.created_at).getTime() < HOLD_MS),
      );
      const confirmed = live.filter((b) => b.status === "confirmed");
      const tickets = confirmed.flatMap((b) => b.tickets ?? []).filter((t) => t.status !== "void");
      return {
        id: c.id,
        from: c.from_label.trim(),
        to: c.to_label.trim(),
        departureAt: c.departure_at,
        status: c.status,
        capacity: c.total_seats,
        booked: c.total_seats - c.seats_left,
        confirmedSeats: confirmed.reduce((a, b) => a + b.seats, 0),
        pendingSeats: live.filter((b) => b.status === "pending").reduce((a, b) => a + b.seats, 0),
        tickets: tickets.length,
        boarded: tickets.filter((t) => t.status === "used" || t.checked_in_at).length,
        revenue: seesMoney ? confirmed.reduce((a, b) => a + b.amount_fcfa, 0) : 0,
      };
    });

    const isToday = (iso: string) => new Date(iso) < tomorrow;
    const pendingList: TodayPending[] = (pending.data ?? []).map((b) => {
      const pay = (b.payments ?? [])[0];
      const car = b.caravans;
      return {
        id: b.id,
        reference: b.reference,
        passenger: b.passenger_name || "Voyageur",
        phone: b.payer_phone,
        seats: b.seats,
        amount: b.amount_fcfa,
        createdAt: b.created_at,
        method: pay?.method ?? null,
        externalRef: pay?.external_ref ?? null,
        route: car ? `${car.from_label.trim()} → ${car.to_label.trim()}` : "—",
        departureAt: car?.departure_at ?? "",
      };
    });

    const cash = { total: 0, wave: 0, orange: 0, other: 0, count: 0 };
    for (const p of paid.data ?? []) {
      cash.total += p.amount_fcfa;
      cash.count += 1;
      if (p.method === "wave") cash.wave += p.amount_fcfa;
      else if (p.method === "orange") cash.orange += p.amount_fcfa;
      else cash.other += p.amount_fcfa;
    }

    return {
      companyName: org.data?.name ?? "KING-BUS",
      seesMoney,
      generatedAt: now.toISOString(),
      today: departures.filter((d) => isToday(d.departureAt)),
      upcoming: departures.filter((d) => !isToday(d.departureAt)).slice(0, 6),
      pending: pendingList,
      pendingCount: pending.count ?? pendingList.length,
      cash: seesMoney ? cash : null,
    };
  });
