/**
 * Gains voyageurs : 100 F par billet acheté dans l'application et scanné
 * « Embarqué », retrait sur Wave par multiples de 500 F, gains valables 12 mois.
 * Les règles et le calcul du solde sont dans la base
 * (migration 20261213120000_gains_voyageurs.sql).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";

export type GainsSettings = {
  perTicket: number;
  step: number;
  validityMonths: number;
};

export type WithdrawalStatus = "requested" | "paid" | "rejected";

export type MyGains = {
  settings: GainsSettings;
  available: number;
  expiringSoon: number;
  nextExpiry: string | null;
  /** Billets payés dans l'application, pas encore scannés : ils rapporteront au départ. */
  pendingTickets: number;
  totalEarned: number;
  gains: Array<{
    id: string;
    amount: number;
    earnedAt: string;
    expiresAt: string;
    route: string | null;
    reference: string | null;
  }>;
  withdrawals: Array<{
    id: string;
    amount: number;
    wavePhone: string;
    status: WithdrawalStatus;
    requestedAt: string;
    processedAt: string | null;
    note: string | null;
  }>;
};

const DEFAULT_SETTINGS: GainsSettings = { perTicket: 100, step: 500, validityMonths: 12 };

async function readSettings(client: SupabaseClient<Database>): Promise<GainsSettings> {
  const { data } = await client
    .from("loyalty_settings")
    .select("gain_per_ticket_fcfa, withdrawal_step_fcfa, validity_months")
    .maybeSingle();
  if (!data) return DEFAULT_SETTINGS;
  return {
    perTicket: data.gain_per_ticket_fcfa,
    step: data.withdrawal_step_fcfa,
    validityMonths: data.validity_months,
  };
}

export const getMyGains = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MyGains> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const userId = context.userId;
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const [settings, balanceRes, gainsRes, withdrawalsRes, bookingsRes] = await Promise.all([
      readSettings(supabaseAdmin),
      supabaseAdmin.rpc("loyalty_balance", { _user_id: userId }),
      supabaseAdmin
        .from("loyalty_gains")
        .select(
          "id, amount_fcfa, earned_at, expires_at, bookings(reference, caravans(from_label, to_label))",
        )
        .eq("user_id", userId)
        .order("earned_at", { ascending: false })
        .limit(200),
      supabaseAdmin
        .from("loyalty_withdrawals")
        .select("id, amount_fcfa, wave_phone, status, requested_at, processed_at, note")
        .eq("user_id", userId)
        .order("requested_at", { ascending: false })
        .limit(50),
      supabaseAdmin
        .from("bookings")
        .select("id, caravans!inner(departure_at), tickets(status)")
        .eq("user_id", userId)
        .eq("status", "confirmed")
        .eq("channel", "app")
        .gte("caravans.departure_at", since),
    ]);

    for (const res of [balanceRes, gainsRes, withdrawalsRes, bookingsRes]) {
      if (res.error) throw new Error(res.error.message);
    }

    const balance = (balanceRes.data ?? {}) as {
      available?: number;
      expiring_soon?: number;
      next_expiry?: string | null;
    };
    const gains = (gainsRes.data ?? []) as Array<{
      id: string;
      amount_fcfa: number;
      earned_at: string;
      expires_at: string;
      bookings: {
        reference: string;
        caravans: { from_label: string; to_label: string } | null;
      } | null;
    }>;
    const pendingTickets = (
      (bookingsRes.data ?? []) as Array<{ tickets: Array<{ status: string }> | null }>
    ).reduce((n, b) => n + (b.tickets ?? []).filter((t) => t.status === "valid").length, 0);

    return {
      settings,
      available: balance.available ?? 0,
      expiringSoon: balance.expiring_soon ?? 0,
      nextExpiry: balance.next_expiry ?? null,
      pendingTickets,
      totalEarned: gains.reduce((sum, g) => sum + g.amount_fcfa, 0),
      gains: gains.slice(0, 30).map((g) => ({
        id: g.id,
        amount: g.amount_fcfa,
        earnedAt: g.earned_at,
        expiresAt: g.expires_at,
        route: g.bookings?.caravans
          ? `${g.bookings.caravans.from_label} → ${g.bookings.caravans.to_label}`
          : null,
        reference: g.bookings?.reference ?? null,
      })),
      withdrawals: (withdrawalsRes.data ?? []).map((w) => ({
        id: w.id,
        amount: w.amount_fcfa,
        wavePhone: w.wave_phone,
        status: w.status as WithdrawalStatus,
        requestedAt: w.requested_at,
        processedAt: w.processed_at,
        note: w.note,
      })),
    };
  });

export const requestGainsWithdrawal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) =>
    z
      .object({
        amount: z.number().int().positive(),
        wavePhone: z
          .string()
          .trim()
          .min(9, "Numéro Wave trop court")
          .max(20, "Numéro Wave trop long")
          .regex(/^\+?[0-9 ]+$/, "Numéro Wave invalide"),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.rpc("loyalty_request_withdrawal", {
      _user_id: context.userId,
      _amount: data.amount,
      _wave_phone: data.wavePhone,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ---------- Espace King-Bus : Direction et Comptable ----------

export type WithdrawalRequestRow = {
  id: string;
  amount: number;
  wavePhone: string;
  status: WithdrawalStatus;
  requestedAt: string;
  processedAt: string | null;
  note: string | null;
  customer: string;
  customerPhone: string | null;
  customerEmail: string | null;
  processedBy: string | null;
};

export const organizerListGainWithdrawals = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requirePermission } = await import("@/lib/dash.server");
    await requirePermission(context.supabase, context.userId, "finance");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [{ data, error }, settings] = await Promise.all([
      supabaseAdmin
        .from("loyalty_withdrawals")
        .select(
          "id, user_id, amount_fcfa, wave_phone, status, requested_at, processed_at, processed_by, note",
        )
        .order("requested_at", { ascending: false })
        .limit(300),
      readSettings(supabaseAdmin),
    ]);
    if (error) throw new Error(error.message);
    const rows = data ?? [];

    const ids = [
      ...new Set(rows.flatMap((r) => [r.user_id, r.processed_by]).filter((v): v is string => !!v)),
    ];
    const { data: profiles } = ids.length
      ? await supabaseAdmin.from("profiles").select("id, full_name, phone, email").in("id", ids)
      : {
          data: [] as Array<{
            id: string;
            full_name: string | null;
            phone: string | null;
            email: string | null;
          }>,
        };
    const byId = new Map((profiles ?? []).map((p) => [p.id, p]));

    const list: WithdrawalRequestRow[] = rows.map((r) => ({
      id: r.id,
      amount: r.amount_fcfa,
      wavePhone: r.wave_phone,
      status: r.status as WithdrawalStatus,
      requestedAt: r.requested_at,
      processedAt: r.processed_at,
      note: r.note,
      customer: byId.get(r.user_id)?.full_name?.trim() || byId.get(r.user_id)?.email || "Voyageur",
      customerPhone: byId.get(r.user_id)?.phone ?? null,
      customerEmail: byId.get(r.user_id)?.email ?? null,
      processedBy: r.processed_by
        ? byId.get(r.processed_by)?.full_name?.trim() || "Équipe King-Bus"
        : null,
    }));

    const requested = list.filter((r) => r.status === "requested");
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const paidThisMonth = list
      .filter((r) => r.status === "paid" && r.processedAt && new Date(r.processedAt) >= monthStart)
      .reduce((sum, r) => sum + r.amount, 0);

    return {
      settings,
      list,
      totals: {
        requestedCount: requested.length,
        requestedAmount: requested.reduce((sum, r) => sum + r.amount, 0),
        paidThisMonth,
        paidTotal: list.filter((r) => r.status === "paid").reduce((sum, r) => sum + r.amount, 0),
      },
    };
  });

export const organizerProcessGainWithdrawal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) =>
    z
      .object({
        id: z.string().uuid(),
        action: z.enum(["paid", "rejected"]),
        note: z.string().trim().max(300).optional(),
      })
      .refine((d) => d.action === "paid" || !!d.note, { message: "Indiquez la raison du refus." })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { requirePermission } = await import("@/lib/dash.server");
    await requirePermission(context.supabase, context.userId, "finance");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Seule une demande encore « en attente » peut être traitée : pas de double paiement.
    const { data: row, error } = await supabaseAdmin
      .from("loyalty_withdrawals")
      .update({
        status: data.action,
        processed_at: new Date().toISOString(),
        processed_by: context.userId,
        note: data.note || null,
      })
      .eq("id", data.id)
      .eq("status", "requested")
      .select("id, amount_fcfa, user_id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("Cette demande a déjà été traitée.");

    await supabaseAdmin.from("audit_log").insert({
      actor_id: context.userId,
      action: data.action === "paid" ? "gains.withdrawal_paid" : "gains.withdrawal_rejected",
      entity: "loyalty_withdrawals",
      entity_id: row.id,
      meta: { amount: row.amount_fcfa, user_id: row.user_id, note: data.note ?? null },
    } as never);

    return { ok: true };
  });
