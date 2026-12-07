import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const organizerOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requirePermission, monthKey, monthLabel } = await import("@/lib/dash.server");
    const supabase = context.supabase;
    const { organizerId, role } = await requirePermission(supabase, context.userId, "passengers");
    const { can } = await import("@/lib/staff-roles");
    // Les recettes ne sont montrées qu'aux rôles qui ont accès à la caisse
    const seesMoney = can(role, "finance");

    const [org, caravans, reviews, payouts] = await Promise.all([
      supabase
        .from("organizers")
        .select("id, name, status, is_pro, rating, commission_rate, universities(abbr, name)")
        .eq("id", organizerId)
        .maybeSingle(),
      supabase
        .from("caravans")
        .select(
          `id, from_label, to_label, departure_at, price_fcfa, total_seats, seats_left, status, layout,
           is_hidden, bookings(id, seats, amount_fcfa, status, created_at, user_id)`,
        )
        .eq("organizer_id", organizerId)
        .order("departure_at", { ascending: false }),
      supabase.from("reviews").select("rating, status, created_at").eq("organizer_id", organizerId),
      supabase.from("payouts").select("amount_fcfa, status").eq("organizer_id", organizerId),
    ]);
    for (const r of [org, caravans, reviews, payouts]) if (r.error) throw new Error(r.error.message);

    const list = caravans.data ?? [];
    const allBookings = list.flatMap((c) =>
      (c.bookings ?? []).map((b) => ({ ...b, caravan: c })),
    );
    const active = allBookings.filter((b) => b.status === "confirmed" || b.status === "pending");
    const revenue = active.reduce((a, b) => a + b.amount_fcfa, 0);
    const seatsTotal = list.reduce((a, c) => a + c.total_seats, 0);
    const seatsSold = list.reduce((a, c) => a + (c.total_seats - c.seats_left), 0);
    const commissionRate = Number(org.data?.commission_rate ?? 0.08);

    const byMonth = new Map<string, { revenue: number; bookings: number }>();
    for (const b of active) {
      const key = monthKey(b.created_at);
      const cur = byMonth.get(key) ?? { revenue: 0, bookings: 0 };
      cur.revenue += b.amount_fcfa;
      cur.bookings += b.seats;
      byMonth.set(key, cur);
    }
    const series = [...byMonth.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-6)
      .map(([key, v]) => ({ label: monthLabel(key), revenue: v.revenue, bookings: v.bookings }));

    const published = reviews.data?.filter((r) => r.status === "published") ?? [];
    const rating = published.length
      ? Math.round((published.reduce((a, r) => a + r.rating, 0) / published.length) * 10) / 10
      : 0;

    const money = (v: number) => (seesMoney ? v : 0);
    return {
      seesMoney,
      organizer: {
        id: organizerId,
        name: org.data?.name ?? "KING-BUS",
        status: org.data?.status ?? "pending",
        isPro: Boolean(org.data?.is_pro),
        university: org.data?.universities?.name ?? "—",
        universityAbbr: org.data?.universities?.abbr ?? "—",
        commissionRate,
      },
      kpis: {
        revenue: money(revenue),
        netRevenue: money(Math.round(revenue * (1 - commissionRate))),
        commission: money(Math.round(revenue * commissionRate)),
        bookings: active.length,
        seatsSold,
        fillRate: seatsTotal ? Math.round((seatsSold / seatsTotal) * 100) : 0,
        upcoming: list.filter(
          (c) => c.status === "published" && new Date(c.departure_at) > new Date(),
        ).length,
        rating,
        reviews: published.length,
        pendingPayouts: money(
          (payouts.data ?? []).filter((p) => p.status === "requested").reduce((a, p) => a + p.amount_fcfa, 0),
        ),
      },
      series: series.map((x) => ({ ...x, revenue: money(x.revenue) })),
      caravans: list.map((c) => ({
        id: c.id,
        route: `${c.from_label} → ${c.to_label}`,
        departureAt: c.departure_at,
        price: c.price_fcfa,
        capacity: c.total_seats,
        booked: c.total_seats - c.seats_left,
        revenue: money(
          (c.bookings ?? [])
            .filter((b) => b.status === "confirmed" || b.status === "pending")
            .reduce((a, b) => a + b.amount_fcfa, 0),
        ),
        status: c.status,
        hidden: c.is_hidden,
        layout: c.layout,
      })),
    };
  });

import {
  parseStops,
  stripStopsFromAbout,
  embedStopsInAbout,
  parsePassengerBoarding,
  findStopForBoarding,
} from "@/lib/student-shared";

export const organizerListCaravans = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requirePermission } = await import("@/lib/dash.server");
    const supabase = context.supabase;
    const organizerId = (await requirePermission(supabase, context.userId, "passengers")).organizerId;
    const { data, error } = await supabase
      .from("caravans")
      .select(
        `id, from_label, to_label, departure_at, pickup, dropoff, price_fcfa, total_seats,
         seats_left, status, is_hidden, image_url, amenities, about, university_id, created_at, layout, payment_link`,
      )
      .eq("organizer_id", organizerId)
      .order("departure_at", { ascending: false });
    if (error) throw new Error(error.message);
    const list = data ?? [];
    return list.map((c) => ({
      ...c,
      stops: parseStops((c as any).stops, c.about),
      cleanAbout: stripStopsFromAbout(c.about),
    }));
  });

export const duplicateCaravan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    const { requirePermission } = await import("@/lib/dash.server");
    const supabase = context.supabase;
    const organizerId = (await requirePermission(supabase, context.userId, "departures")).organizerId;
    
    // Fetch the caravan to duplicate
    const { data: existing, error: fetchError } = await supabase
      .from("caravans")
      .select("*")
      .eq("id", data.id)
      .eq("organizer_id", organizerId)
      .maybeSingle();
      
    if (fetchError || !existing) throw new Error("Caravane introuvable");
    
    // Clean up fields for the duplicated caravan
    const { id, created_at, updated_at, status, bookings, seats_left, ...copyData } = existing as any;
    
    // Insert new caravan in draft state
    const { data: newCaravan, error: insertError } = await supabase
      .from("caravans")
      .insert({
        ...copyData,
        status: "draft",
        seats_left: copyData.total_seats,
      })
      .select("id")
      .maybeSingle();
      
    if (insertError) throw new Error(insertError.message);
    
    return { id: newCaravan?.id };
  });

/** Sièges réservés d'une caravane : réservation confirmée, ou en attente depuis moins de 4 h (même règle que l'affichage). */
async function reservedSeatIdsOf(client: any, caravanId: string): Promise<string[]> {
  const { data, error } = await client
    .from("bookings")
    .select("status, created_at, selected_seats")
    .eq("caravan_id", caravanId)
    .in("status", ["pending", "confirmed"]);
  if (error) throw new Error(error.message);
  const fourHoursAgo = Date.now() - 4 * 60 * 60 * 1000;
  return [
    ...new Set(
      ((data ?? []) as { status: string; created_at: string; selected_seats: string[] | null }[]).flatMap((b) =>
        b.status === "confirmed" || new Date(b.created_at).getTime() > fourHoursAgo ? (b.selected_seats ?? []) : [],
      ),
    ),
  ];
}

/** Sièges déjà réservés d'un voyage de l'organisateur, verrouillés dans le Studio. */
export const organizerCaravanReservedSeats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ caravanId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { requirePermission } = await import("@/lib/dash.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const organizerId = (await requirePermission(context.supabase, context.userId, "departures")).organizerId;
    const client = supabaseAdmin || context.supabase;
    const { data: caravan, error } = await client
      .from("caravans")
      .select("id")
      .eq("id", data.caravanId)
      .eq("organizer_id", organizerId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!caravan) throw new Error("Caravane introuvable");
    return { seatIds: await reservedSeatIdsOf(client, data.caravanId) };
  });

export const organizerSaveCaravan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        id: z.string().uuid().optional(),
        from_label: z.string().min(2).max(80),
        to_label: z.string().min(2).max(80),
        departure_at: z.string().min(4),
        pickup: z.string().min(2).max(160),
        dropoff: z.string().min(2).max(160),
        price_fcfa: z.number().int().min(0),
        total_seats: z.number().int().min(1).max(200),
        amenities: z.array(z.string().max(40)).max(12).default([]),
        about: z.string().max(1000).optional(),
        image_url: z.string().url().optional(),
        university_id: z.string().max(40).optional(),
        layout: z.any().optional(),
        payment_link: z.string().url().or(z.literal("")).optional(),
        status: z.enum(["draft", "pending", "published", "full", "completed", "cancelled"]).default("draft"),
        stops: z
          .array(
            z.object({
              id: z.string(),
              city: z.string().min(1),
              pickup: z.string().min(1),
              price_fcfa: z.number().int().min(0),
              time_offset: z.string().optional(),
              payment_link: z.string().url().or(z.literal("")).optional(),
            }),
          )
          .optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { requirePermission } = await import("@/lib/dash.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const supabase = context.supabase;
    const organizerId = (await requirePermission(supabase, context.userId, "departures")).organizerId;
    const client = supabaseAdmin || supabase;
    const { id, stops, ...fields } = data;

    const rawAbout = fields.about ? stripStopsFromAbout(fields.about) : "";
    const encodedAbout = stops && stops.length > 0 ? embedStopsInAbout(rawAbout, stops) : rawAbout;

    if (id) {
      const { data: existing, error: existingError } = await client
        .from("caravans")
        .select("status, layout, total_seats, seats_left")
        .eq("id", id)
        .eq("organizer_id", organizerId)
        .maybeSingle();
      if (existingError) throw new Error(existingError.message);
      if (!existing) throw new Error("Caravane introuvable");

      let targetStatus = fields.status;
      if (!targetStatus) {
        targetStatus = existing?.status ?? "pending";
      }

      const updateData: Record<string, unknown> = {
        ...fields,
        about: encodedAbout,
        payment_link: fields.payment_link === "" ? null : fields.payment_link,
        status: targetStatus,
      };

      // Plan des sièges : les sièges déjà réservés gardent leur identifiant et leur numéro
      if (fields.layout && Array.isArray((fields.layout as any).seats)) {
        const { reconcileSeatIds, reservedSeatsBroken } = await import("@/lib/seat-layout");
        const oldLayout = (existing as any).layout;
        const newLayout = reconcileSeatIds(oldLayout, fields.layout as any);

        const reservedIds = await reservedSeatIdsOf(client, id);

        const broken = reservedSeatsBroken(oldLayout, newLayout, reservedIds);
        if (broken.length > 0) {
          const list = broken.join(", ");
          throw new Error(
            broken.length === 1
              ? `Le siège N° ${list} est déjà réservé : il doit rester dans le plan avec le même numéro.`
              : `Les sièges N° ${list} sont déjà réservés : ils doivent rester dans le plan avec les mêmes numéros.`,
          );
        }

        updateData['layout'] = newLayout;
        updateData['total_seats'] = (newLayout as any).seats.length;
      }

      // Nombre de places modifié : les places déjà vendues restent vendues
      const newTotal = updateData['total_seats'] as number | undefined;
      if (typeof newTotal === "number" && newTotal !== existing.total_seats) {
        const { seatsLeftAfterResize } = await import("@/lib/seat-layout");
        updateData['seats_left'] = seatsLeftAfterResize(existing, newTotal);
      }
      if (stops !== undefined) {
        updateData['stops'] = stops;
      }

      let updateResult = await client
        .from("caravans")
        .update(updateData as never)
        .eq("id", id)
        .eq("organizer_id", organizerId);

      if (updateResult.error) {
        delete updateData['stops'];
        updateResult = await client
          .from("caravans")
          .update(updateData as never)
          .eq("id", id)
          .eq("organizer_id", organizerId);
      }

      if (updateResult.error) throw new Error(updateResult.error.message);
      return { id };
    }

    // Creating a new caravan: status can be set directly by the organizer
    const targetStatus = fields.status || "draft";

    const insertData: Record<string, unknown> = {
      ...fields,
      about: encodedAbout,
      payment_link: fields.payment_link === "" ? null : fields.payment_link,
      status: targetStatus,
      organizer_id: organizerId,
      seats_left: fields.total_seats,
    };
    if (fields.layout && (fields.layout as any).seats) {
      insertData['total_seats'] = (fields.layout as any).seats.length;
      insertData['seats_left'] = (fields.layout as any).seats.length;
    }
    if (stops !== undefined) {
      insertData['stops'] = stops;
    }

    let insertResult = await client
      .from("caravans")
      .insert(insertData as never)
      .select("id")
      .maybeSingle();

    if (insertResult.error) {
      delete insertData['stops'];
      insertResult = await client
        .from("caravans")
        .insert(insertData as never)
        .select("id")
        .maybeSingle();
    }

    if (insertResult.error) throw new Error(insertResult.error.message);
    return { id: insertResult.data?.id ?? null };
  });

export const organizerSetCaravanStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        caravanId: z.string().uuid(),
        status: z.enum(["draft", "pending", "published", "full", "completed", "cancelled"]).optional(),
        hidden: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { requirePermission } = await import("@/lib/dash.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const supabase = context.supabase;
    const organizerId = (await requirePermission(supabase, context.userId, "departures")).organizerId;
    const client = supabaseAdmin || supabase;
    const patch: Record<string, unknown> = {};
    if (data.status) {
      patch['status'] = data.status;
    }
    if (typeof data.hidden === "boolean") patch['is_hidden'] = data.hidden;
    const { error } = await client
      .from("caravans")
      .update(patch as never)
      .eq("id", data.caravanId)
      .eq("organizer_id", organizerId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const organizerDeleteCaravan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ caravanId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { requirePermission } = await import("@/lib/dash.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const supabase = context.supabase;
    const organizerId = (await requirePermission(supabase, context.userId, "departures")).organizerId;
    const client = supabaseAdmin || supabase;

    // Check caravan exists and belongs to this organizer
    const { data: caravan, error: fetchErr } = await client
      .from("caravans")
      .select("id, from_label, to_label")
      .eq("id", data.caravanId)
      .eq("organizer_id", organizerId)
      .maybeSingle();

    if (fetchErr) throw new Error(fetchErr.message);
    if (!caravan) throw new Error("Caravane introuvable ou non autorisée.");

    // Delete caravan (cascade will delete associated bookings, tickets, payments, reviews, favorites)
    const { error: deleteErr } = await client
      .from("caravans")
      .delete()
      .eq("id", data.caravanId)
      .eq("organizer_id", organizerId);

    if (deleteErr) throw new Error(deleteErr.message);

    const { invalidateCache } = await import("@/lib/server-cache");
    invalidateCache("caravan");
    invalidateCache("organizer");

    return { ok: true, id: data.caravanId };
  });

export const organizerListBookings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requirePermission } = await import("@/lib/dash.server");
    const supabase = context.supabase;
    const organizerId = (await requirePermission(supabase, context.userId, "passengers")).organizerId;

    const caravans = await supabase
      .from("caravans")
      .select("id, from_label, to_label, departure_at, university_id, about, universities(name, abbr)")
      .eq("organizer_id", organizerId);
    if (caravans.error) throw new Error(caravans.error.message);
    const ids = (caravans.data ?? []).map((c) => c.id);
    if (!ids.length) return [];

    const [bookings, tickets] = await Promise.all([
      supabase
        .from("bookings")
        .select("id, caravan_id, user_id, reference, status, seats, created_at, amount_fcfa, passenger_name, payer_phone")
        .in("caravan_id", ids)
        .order("created_at", { ascending: false }),
      supabase.from("tickets").select("booking_id, status, checked_in_at, qr_code"),
    ]);
    for (const r of [bookings, tickets]) if (r.error) throw new Error(r.error.message);

    const userIds = [...new Set((bookings.data ?? []).map((b) => b.user_id))];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const profiles = userIds.length
      ? (await supabaseAdmin.from("profiles").select("id, full_name, phone, email, university_id, universities(name, abbr)").in("id", userIds))
          .data ?? []
      : [];

    const payments = await supabase
      .from("payments")
      .select("booking_id, method, status")
      .in(
        "booking_id",
        (bookings.data ?? []).map((b) => b.id),
      );

    return (bookings.data ?? []).map((b) => {
      const caravan = (caravans.data ?? []).find((c) => c.id === b.caravan_id);
      const profile = profiles.find((p) => p.id === b.user_id);
      const ticket = (tickets.data ?? []).find((t) => t.booking_id === b.id);
      const payment = (payments.data ?? []).find((p) => p.booking_id === b.id);
      
      const uniName = (profile?.universities as any)?.abbr || (profile?.universities as any)?.name || (caravan?.universities as any)?.abbr || caravan?.from_label || "—";
      const boardingInfo = parsePassengerBoarding(b.passenger_name);
      const studentName =
        boardingInfo.name && !["Voyageur", "Passager", "Étudiant"].includes(boardingInfo.name.trim())
          ? boardingInfo.name
          : profile?.full_name?.trim() || boardingInfo.name || "Étudiant";

      const parsedStops = caravan ? parseStops((caravan as any).stops, caravan.about) : [];
      const matchedStop = findStopForBoarding(parsedStops, boardingInfo.pickupStop);
      const formattedPickupStop = matchedStop
        ? `${matchedStop.city} (${matchedStop.pickup}${matchedStop.time_offset ? ` · ⏰ ${matchedStop.time_offset}` : ""})`
        : boardingInfo.pickupStop ?? null;

      return {
        id: b.id,
        reference: b.reference,
        student: studentName,
        pickupStop: formattedPickupStop,
        phone: b.payer_phone || profile?.phone || "—",
        email: profile?.email ?? "—",
        university: uniName,
        route: caravan ? `${caravan.from_label} → ${caravan.to_label}` : "—",
        departureAt: caravan?.departure_at ?? null,
        caravanId: b.caravan_id,
        seats: b.seats,
        amount: b.amount_fcfa,
        status: b.status,
        createdAt: b.created_at,
        method: payment?.method ?? null,
        paymentStatus: payment?.status ?? "pending",
        ticketStatus: ticket?.status ?? null,
        checkedInAt: ticket?.checked_in_at ?? null,
        qrCode: ticket?.qr_code ?? null,
      };
    });
  });

export const organizerConfirmBookingManual = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        bookingId: z.string().uuid(),
        method: z.enum(["wave", "orange", "free"]).default("wave"),
        note: z.string().max(200).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { requirePermission } = await import("@/lib/dash.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const supabase = context.supabase;
    const organizerId = (await requirePermission(supabase, context.userId, "bookings")).organizerId;
    const client = supabaseAdmin || supabase;

    // 1. Fetch booking and check organizer ownership
    const { data: booking, error: bError } = await client
      .from("bookings")
      .select("id, caravan_id, user_id, amount_fcfa, seats, selected_seats, status, reference, passenger_name, payer_phone, caravans(id, organizer_id, from_label, to_label, layout, organizers(commission_rate))")
      .eq("id", data.bookingId)
      .maybeSingle();

    if (bError || !booking) throw new Error("Réservation introuvable");
    
    // Check caravan organizer
    const caravan = booking.caravans as { id: string; organizer_id: string; from_label: string; to_label: string; organizers?: { commission_rate?: number } } | null;
    if (!caravan || caravan.organizer_id !== organizerId) {
      throw new Error("Vous n'êtes pas autorisé à gérer cette réservation");
    }

    if (booking.status === "cancelled" || booking.status === "refunded") {
      throw new Error(`Impossible de valider une réservation au statut "${booking.status}"`);
    }

    // 2. Mark booking as confirmed
    const { error: updateError } = await client
      .from("bookings")
      .update({ status: "confirmed" } as never)
      .eq("id", booking.id);
    if (updateError) throw new Error(updateError.message);

    // 3. Upsert or Insert Payment record
    const { data: existingPayment } = await client
      .from("payments")
      .select("id")
      .eq("booking_id", booking.id)
      .maybeSingle();

    const commissionRate = Number(caravan.organizers?.commission_rate ?? 0.08);
    const commissionFcfa = Math.round(booking.amount_fcfa * commissionRate);

    if (existingPayment?.id) {
      await client
        .from("payments")
        .update({
          status: "paid",
          paid_at: new Date().toISOString(),
          method: data.method,
          commission_fcfa: commissionFcfa,
        } as never)
        .eq("id", existingPayment.id);
    } else {
      await client
        .from("payments")
        .insert({
          booking_id: booking.id,
          user_id: booking.user_id,
          method: data.method,
          amount_fcfa: booking.amount_fcfa,
          commission_fcfa: commissionFcfa,
          status: "paid",
          paid_at: new Date().toISOString(),
        } as never);
    }

    // 4. Generate tickets if not already created
    const { data: existingTickets } = await client
      .from("tickets")
      .select("id")
      .eq("booking_id", booking.id);

    if (!existingTickets || existingTickets.length === 0) {
      const generateQrCode = () => {
        if (typeof globalThis.crypto?.randomUUID === "function") {
          return globalThis.crypto.randomUUID().toLowerCase();
        }
        return `kb-${Math.random().toString(36).substring(2, 10)}-${Date.now().toString(36)}`;
      };

      // Le billet porte le numéro affiché du siège (« 12 »), pas son identifiant interne
      const { seatNumbersFor } = await import("@/lib/seat-layout");
      const ticketsToInsert = (booking.selected_seats && booking.selected_seats.length === booking.seats)
        ? seatNumbersFor((caravan as any).layout, booking.selected_seats).map((seatNumber: string) => ({
            booking_id: booking.id,
            seat_number: seatNumber,
            qr_code: generateQrCode(),
            status: "valid" as const,
          }))
        : Array.from({ length: booking.seats }).map(() => ({
            booking_id: booking.id,
            qr_code: generateQrCode(),
            status: "valid" as const,
          }));

      const { error: ticketError } = await client.from("tickets").insert(ticketsToInsert as never);
      if (ticketError) {
        console.error("Erreur lors de la création des billets :", ticketError);
      }
    }

    // 5. Audit log
    await client.from("audit_log").insert({
      actor_id: context.userId,
      action: "booking.confirmed_manual",
      entity: "bookings",
      entity_id: booking.id,
      meta: {
        reference: booking.reference,
        amount: booking.amount_fcfa,
        seats: booking.seats,
        method: data.method,
        note: data.note ?? null,
      },
    } as never);

    return { ok: true, bookingId: booking.id };
  });

export const organizerCancelBookingManual = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        bookingId: z.string().uuid(),
        reason: z.string().max(200).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { requirePermission } = await import("@/lib/dash.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const supabase = context.supabase;
    const organizerId = (await requirePermission(supabase, context.userId, "bookings")).organizerId;
    const client = supabaseAdmin || supabase;

    const { data: booking, error: bError } = await client
      .from("bookings")
      .select("id, caravan_id, status, reference, caravans(organizer_id)")
      .eq("id", data.bookingId)
      .maybeSingle();

    if (bError || !booking) throw new Error("Réservation introuvable");
    const caravan = booking.caravans as { organizer_id: string } | null;
    if (!caravan || caravan.organizer_id !== organizerId) {
      throw new Error("Non autorisé à gérer cette réservation");
    }

    const { error: updateError } = await client
      .from("bookings")
      .update({ status: "cancelled" } as never)
      .eq("id", booking.id);
    if (updateError) throw new Error(updateError.message);

    // Cancel existing tickets if any
    await client
      .from("tickets")
      .update({ status: "cancelled" } as never)
      .eq("booking_id", booking.id);

    return { ok: true };
  });

export const organizerDeleteCancelledBooking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        bookingId: z.string().uuid(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { requirePermission } = await import("@/lib/dash.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const supabase = context.supabase;
    const organizerId = (await requirePermission(supabase, context.userId, "bookings")).organizerId;
    const client = supabaseAdmin || supabase;

    const { data: booking, error: bError } = await client
      .from("bookings")
      .select("id, status, caravan_id, caravans(organizer_id)")
      .eq("id", data.bookingId)
      .maybeSingle();

    if (bError || !booking) throw new Error("Réservation introuvable");
    const caravan = booking.caravans as { organizer_id: string } | null;
    if (!caravan || caravan.organizer_id !== organizerId) {
      throw new Error("Non autorisé à gérer cette réservation");
    }

    if (booking.status !== "cancelled") {
      throw new Error("Seules les réservations annulées peuvent être supprimées");
    }

    // Supprimer les tickets et paiements associés
    await client.from("tickets").delete().eq("booking_id", booking.id);
    await client.from("payments").delete().eq("booking_id", booking.id);

    const { error: delError } = await client
      .from("bookings")
      .delete()
      .eq("id", booking.id);

    if (delError) throw new Error(delError.message);

    return { ok: true };
  });

export const organizerScanTicket = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ 
    code: z.string().min(3).max(80),
    targetCaravanId: z.string().optional()
  }).parse(d))
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { requirePermission } = await import("@/lib/dash.server");
    const supabase = context.supabase;
    const organizerId = (await requirePermission(supabase, context.userId, "scan")).organizerId;

    const rawCode = data.code.trim();
    const cleanCode = rawCode.toLowerCase();
    const upperRef = rawCode.toUpperCase();

    // 1. Try finding by qr_code exact match or ilike
    let { data: ticket } = await supabaseAdmin
      .from("tickets")
      .select(
        `id, status, checked_in_at, qr_code, booking_id,
         bookings(id, reference, seats, status, user_id, passenger_name, caravan_id, caravans(from_label, to_label, departure_at, organizer_id, organizers(name)))`
      )
      .eq("qr_code", cleanCode)
      .limit(1)
      .maybeSingle();

    // 2. If not found by qr_code, try by ticket id (if valid UUID)
    if (!ticket && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawCode)) {
      const { data: byId } = await supabaseAdmin
        .from("tickets")
        .select(
          `id, status, checked_in_at, qr_code, booking_id,
           bookings(id, reference, seats, status, user_id, passenger_name, caravan_id, caravans(from_label, to_label, departure_at, organizer_id, organizers(name)))`
        )
        .eq("id", rawCode)
        .limit(1)
        .maybeSingle();
      if (byId) ticket = byId;
    }

    // 3. If still not found, search by booking reference
    if (!ticket) {
      const { data: byRef } = await supabaseAdmin
        .from("bookings")
        .select(
          `id, reference, seats, status, user_id, passenger_name, caravan_id, caravans(from_label, to_label, departure_at, organizer_id, organizers(name)),
           tickets(id, status, checked_in_at, qr_code)`
        )
        .ilike("reference", upperRef)
        .limit(1)
        .maybeSingle();

      if (byRef && byRef.tickets && (byRef.tickets as any[]).length > 0) {
        const t = (byRef.tickets as any[])[0];
        ticket = {
          id: t.id,
          status: t.status,
          checked_in_at: t.checked_in_at,
          qr_code: t.qr_code,
          booking_id: byRef.id,
          bookings: byRef as any,
        };
      }
    }

    if (!ticket) return { result: "unknown" as const, message: "Billet introuvable" };

    const booking = (ticket as any).bookings;
    const profile = booking?.user_id
      ? (await supabaseAdmin.from("profiles").select("full_name").eq("id", booking.user_id).maybeSingle())
          .data
      : null;

    const boardingInfo = parsePassengerBoarding(booking?.passenger_name);
    const studentName =
      boardingInfo.name && !["Voyageur", "Passager", "Étudiant"].includes(boardingInfo.name.trim())
        ? boardingInfo.name
        : profile?.full_name?.trim() || boardingInfo.name || "Étudiant";

    const info = {
      reference: booking?.reference ?? "—",
      student: studentName,
      seats: booking?.seats ?? 1,
      route: booking?.caravans
        ? `${booking.caravans.from_label} → ${booking.caravans.to_label}`
        : "—",
      departureAt: booking?.caravans?.departure_at ?? null,
    };

    if (booking?.caravans?.organizer_id && booking.caravans.organizer_id !== organizerId) {
      const otherOrgName = booking.caravans.organizers?.name || "un autre organisateur";
      return { 
        result: "wrong_caravan" as const, 
        message: `Billet refusé : Réservé chez ${otherOrgName}`,
        ...info 
      };
    }

    if (data.targetCaravanId && booking?.caravan_id && booking.caravan_id !== data.targetCaravanId) {
      return { 
        result: "wrong_caravan" as const, 
        message: `Billet refusé : Réservé pour la caravane ${booking.caravans.from_label} → ${booking.caravans.to_label}`,
        ...info 
      };
    }

    if (ticket.status === "used")
      return { result: "used" as const, message: "Billet déjà scanné", ...info };
    if (ticket.status === "void" || booking?.status === "cancelled" || booking?.status === "refunded")
      return { result: "void" as const, message: "Billet annulé", ...info };
    // Seul un paiement validé par l'organisateur rend le billet valable à l'embarquement.
    if (booking?.status !== "confirmed")
      return { result: "void" as const, message: "Paiement non confirmé par l'organisateur", ...info };

    const { error: upErr } = await supabaseAdmin
      .from("tickets")
      .update({
        status: "used",
        checked_in_at: new Date().toISOString(),
        checked_in_by: context.userId,
      } as never)
      .eq("id", ticket.id);

    if (upErr) throw new Error(upErr.message);

    return { result: "valid" as const, message: "Embarquement validé", ...info };
  });

export const organizerPayments = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requirePermission } = await import("@/lib/dash.server");
    const supabase = context.supabase;
    const organizerId = (await requirePermission(supabase, context.userId, "finance")).organizerId;

    const [org, caravans, payouts] = await Promise.all([
      supabase.from("organizers").select("commission_rate").eq("id", organizerId).maybeSingle(),
      supabase.from("caravans").select("id, from_label, to_label").eq("organizer_id", organizerId),
      supabase
        .from("payouts")
        .select("id, amount_fcfa, method, status, requested_at, processed_at, caravan_id")
        .eq("organizer_id", organizerId)
        .order("requested_at", { ascending: false }),
    ]);
    for (const r of [org, caravans, payouts]) if (r.error) throw new Error(r.error.message);

    const ids = (caravans.data ?? []).map((c) => c.id);
    const bookings = ids.length
      ? (
          await supabase
            .from("bookings")
            .select("id, caravan_id, reference, amount_fcfa, status, user_id, created_at")
            .in("caravan_id", ids)
        ).data ?? []
      : [];
    const payments = bookings.length
      ? (
          await supabase
            .from("payments")
            .select("booking_id, amount_fcfa, commission_fcfa, method, status, paid_at, created_at")
            .in(
              "booking_id",
              bookings.map((b) => b.id),
            )
        ).data ?? []
      : [];
    const userIds = [...new Set(bookings.map((b) => b.user_id))];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const profiles = userIds.length
      ? (await supabaseAdmin.from("profiles").select("id, full_name").in("id", userIds)).data ?? []
      : [];

    const commissionRate = Number(org.data?.commission_rate ?? 0.08);
    const rows = payments.map((p) => {
      const booking = bookings.find((b) => b.id === p.booking_id);
      const caravan = caravans.data?.find((c) => c.id === booking?.caravan_id);
      return {
        id: p.booking_id,
        reference: booking?.reference ?? "—",
        student: profiles.find((x) => x.id === booking?.user_id)?.full_name ?? "—",
        route: caravan ? `${caravan.from_label} → ${caravan.to_label}` : "—",
        amount: p.amount_fcfa,
        commission: p.commission_fcfa,
        net: p.amount_fcfa - p.commission_fcfa,
        method: p.method,
        status: p.status,
        date: p.paid_at ?? p.created_at,
      };
    });

    const paid = rows.filter((r) => r.status === "paid");
    const byMethod = new Map<string, number>();
    for (const r of paid) byMethod.set(r.method, (byMethod.get(r.method) ?? 0) + r.amount);

    const caravanBalances = (caravans.data ?? []).map((c) => {
      const cBookings = bookings.filter((b) => b.caravan_id === c.id);
      const cPayments = payments.filter((p) => cBookings.some((b) => b.id === p.booking_id && p.status === "paid"));
      const cGross = cPayments.reduce((a, p) => a + p.amount_fcfa, 0);
      const cCommission = cPayments.reduce((a, p) => a + p.commission_fcfa, 0);
      const cNet = cGross - cCommission;
      
      const cPayouts = (payouts.data ?? []).filter((p) => p.caravan_id === c.id);
      const cPendingPayouts = cPayouts
        .filter((p) => p.status === "requested" || p.status === "approved")
        .reduce((a, p) => a + p.amount_fcfa, 0);
      const cPaidPayouts = cPayouts
        .filter((p) => p.status === "paid")
        .reduce((a, p) => a + p.amount_fcfa, 0);
        
      const available = cNet - cPendingPayouts - cPaidPayouts;

      return {
        id: c.id,
        route: `${c.from_label} → ${c.to_label}`,
        gross: cGross,
        commission: cCommission,
        net: cNet,
        pendingPayouts: cPendingPayouts,
        paidPayouts: cPaidPayouts,
        available,
      };
    });

    return {
      commissionRate,
      totals: {
        gross: paid.reduce((a, r) => a + r.amount, 0),
        commission: paid.reduce((a, r) => a + r.commission, 0),
        net: paid.reduce((a, r) => a + r.net, 0),
        available: caravanBalances.reduce((a, c) => a + c.available, 0),
        pending: rows.filter((r) => r.status === "pending").reduce((a, r) => a + r.amount, 0),
      },
      byMethod: [...byMethod.entries()].map(([method, amount]) => ({ method, amount })),
      caravanBalances,
      payments: rows.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")),
      payouts: (payouts.data ?? []).map((p) => ({
        id: p.id,
        amount: p.amount_fcfa,
        method: p.method,
        status: p.status,
        requestedAt: p.requested_at,
        processedAt: p.processed_at,
        caravanId: p.caravan_id,
        caravanRoute: caravans.data?.find((c) => c.id === p.caravan_id)
          ? `${caravans.data.find((c) => c.id === p.caravan_id)!.from_label} → ${caravans.data.find((c) => c.id === p.caravan_id)!.to_label}`
          : "—",
      })),
    };
  });

export const organizerRequestPayout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        caravanId: z.string().uuid(),
        amount: z.number().int().min(1000),
        method: z.enum(["wave", "orange", "free"]),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { requirePermission } = await import("@/lib/dash.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const organizerId = (await requirePermission(context.supabase, context.userId, "finance")).organizerId;

    // La caravane doit appartenir à cet organisateur
    const { data: caravan } = await supabaseAdmin
      .from("caravans")
      .select("id")
      .eq("id", data.caravanId)
      .eq("organizer_id", organizerId)
      .maybeSingle();
    if (!caravan) throw new Error("Caravane introuvable");

    // Solde disponible = paiements encaissés (hors commission) - versements déjà demandés ou payés
    const { data: bookings } = await supabaseAdmin
      .from("bookings")
      .select("id")
      .eq("caravan_id", data.caravanId);
    const bookingIds = (bookings ?? []).map((b) => b.id);
    const { data: payments } = bookingIds.length
      ? await supabaseAdmin
          .from("payments")
          .select("amount_fcfa, commission_fcfa")
          .in("booking_id", bookingIds)
          .eq("status", "paid")
      : { data: [] as { amount_fcfa: number; commission_fcfa: number }[] };
    const { data: payouts } = await supabaseAdmin
      .from("payouts")
      .select("amount_fcfa")
      .eq("caravan_id", data.caravanId)
      .in("status", ["requested", "approved", "paid"]);

    const net = (payments ?? []).reduce((a, p) => a + p.amount_fcfa - p.commission_fcfa, 0);
    const alreadyRequested = (payouts ?? []).reduce((a, p) => a + p.amount_fcfa, 0);
    const available = net - alreadyRequested;
    if (data.amount > available) {
      throw new Error(
        `Montant supérieur au solde disponible (${Math.max(available, 0).toLocaleString("fr-FR")} FCFA)`,
      );
    }

    const { error } = await supabaseAdmin.from("payouts").insert({
      organizer_id: organizerId,
      caravan_id: data.caravanId,
      amount_fcfa: data.amount,
      method: data.method,
      status: "requested",
    } as never);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const organizerHistory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requirePermission } = await import("@/lib/dash.server");
    const supabase = context.supabase;
    const organizerId = (await requirePermission(supabase, context.userId, "passengers")).organizerId;

    const [caravans, reviews] = await Promise.all([
      supabase
        .from("caravans")
        .select(
          `id, from_label, to_label, departure_at, total_seats, seats_left, status,
           bookings(amount_fcfa, status)`,
        )
        .eq("organizer_id", organizerId)
        .in("status", ["completed", "cancelled"])
        .order("departure_at", { ascending: false }),
      supabase
        .from("reviews")
        .select("caravan_id, rating, status")
        .eq("organizer_id", organizerId)
        .eq("status", "published"),
    ]);
    for (const r of [caravans, reviews]) if (r.error) throw new Error(r.error.message);

    const publishedReviews = reviews.data ?? [];
    const rows = (caravans.data ?? []).map((c) => {
      const revenue = (c.bookings ?? [])
        .filter((b) => b.status === "confirmed" || b.status === "pending")
        .reduce((a, b) => a + b.amount_fcfa, 0);
      const forCaravan = publishedReviews.filter((r) => r.caravan_id === c.id);
      const rating = forCaravan.length
        ? Math.round((forCaravan.reduce((a, r) => a + r.rating, 0) / forCaravan.length) * 10) / 10
        : 0;
      return {
        id: c.id,
        route: `${c.from_label} → ${c.to_label}`,
        departureAt: c.departure_at,
        capacity: c.total_seats,
        booked: c.total_seats - c.seats_left,
        revenue,
        status: c.status as "completed" | "cancelled",
        rating,
        reviewCount: forCaravan.length,
      };
    });

    return {
      caravans: rows,
      totals: {
        count: rows.length,
        revenue: rows.reduce((a, r) => a + r.revenue, 0),
        avgRating: publishedReviews.length
          ? Math.round(
              (publishedReviews.reduce((a, r) => a + r.rating, 0) / publishedReviews.length) * 10,
            ) / 10
          : 0,
      },
    };
  });

export const organizerReputation = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requirePermission } = await import("@/lib/dash.server");
    const supabase = context.supabase;
    const organizerId = (await requirePermission(supabase, context.userId, "reviews")).organizerId;
    const { data, error } = await supabase
      .from("reviews")
      .select("id, rating, comment, status, created_at, user_id, caravans(from_label, to_label)")
      .eq("organizer_id", organizerId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const ids = [...new Set((data ?? []).map((r) => r.user_id))];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const profiles = ids.length
      ? (await supabaseAdmin.from("profiles").select("id, full_name").in("id", ids)).data ?? []
      : [];

    const published = (data ?? []).filter((r) => r.status === "published");
    const distribution = [5, 4, 3, 2, 1].map((score) => ({
      score,
      count: published.filter((r) => r.rating === score).length,
    }));

    return {
      average: published.length
        ? Math.round((published.reduce((a, r) => a + r.rating, 0) / published.length) * 10) / 10
        : 0,
      total: published.length,
      distribution,
      reviews: (data ?? []).map((r) => ({
        id: r.id,
        rating: r.rating,
        comment: r.comment ?? "",
        status: r.status,
        createdAt: r.created_at,
        author: profiles.find((p) => p.id === r.user_id)?.full_name ?? "Anonyme",
        trip: r.caravans ? `${r.caravans.from_label} → ${r.caravans.to_label}` : "—",
      })),
    };
  });

export const organizerTeam = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requirePermission } = await import("@/lib/dash.server");
    const supabase = context.supabase;
    const organizerId = (await requirePermission(supabase, context.userId, "team")).organizerId;

    const [org, members] = await Promise.all([
      supabase.from("organizers").select("owner_id").eq("id", organizerId).maybeSingle(),
      supabase
        .from("organizer_members")
        .select("id, user_id, role, created_at")
        .eq("organizer_id", organizerId),
    ]);
    for (const r of [org, members]) if (r.error) throw new Error(r.error.message);

    const ids = [
      ...new Set([...(members.data ?? []).map((m) => m.user_id), org.data?.owner_id].filter(Boolean)),
    ] as string[];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const profiles = ids.length
      ? (await supabaseAdmin.from("profiles").select("id, full_name, email, phone").in("id", ids)).data ??
        []
      : [];

    const rows = (members.data ?? []).map((m) => {
      const p = profiles.find((x) => x.id === m.user_id);
      return {
        id: m.id,
        userId: m.user_id,
        name: p?.full_name || "Membre",
        email: p?.email ?? "—",
        role: m.role as string,
        createdAt: m.created_at,
      };
    });

    if (org.data?.owner_id) {
      const p = profiles.find((x) => x.id === org.data!.owner_id);
      rows.unshift({
        id: "owner",
        userId: org.data.owner_id,
        name: p?.full_name || "Propriétaire",
        email: p?.email ?? "—",
        role: "owner",
        createdAt: "",
      });
    }
    return rows;
  });

/** Ajoute un membre à l'équipe, ou change son rôle s'il en fait déjà partie (Direction uniquement). */
export const organizerAddMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        email: z.string().trim().toLowerCase().email(),
        role: z.enum(["manager", "finance", "scanner", "support"]),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { requirePermission } = await import("@/lib/dash.server");
    const { organizerId } = await requirePermission(context.supabase, context.userId, "team");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .ilike("email", data.email)
      .maybeSingle();
    if (!profile) {
      throw new Error("Aucun compte King-Bus avec cet e-mail : la personne doit d'abord créer son compte dans l'application.");
    }
    if (profile.id === context.userId) throw new Error("Vous ne pouvez pas changer votre propre rôle.");

    const { data: org } = await supabaseAdmin.from("organizers").select("owner_id").eq("id", organizerId).maybeSingle();
    if (org?.owner_id === profile.id) throw new Error("Le propriétaire a toujours le rôle Direction.");

    const { error } = await supabaseAdmin.from("organizer_members").upsert(
      { organizer_id: organizerId, user_id: profile.id, role: data.role } as never,
      { onConflict: "organizer_id,user_id" },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Retire un membre de l'équipe (Direction uniquement ; ni soi-même, ni le propriétaire). */
export const organizerRemoveMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ memberId: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { requirePermission } = await import("@/lib/dash.server");
    const { organizerId } = await requirePermission(context.supabase, context.userId, "team");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: member } = await supabaseAdmin
      .from("organizer_members")
      .select("id, user_id")
      .eq("id", data.memberId)
      .eq("organizer_id", organizerId)
      .maybeSingle();
    if (!member) throw new Error("Membre introuvable");
    if (member.user_id === context.userId) throw new Error("Vous ne pouvez pas vous retirer vous-même de l'équipe.");

    const { data: org } = await supabaseAdmin.from("organizers").select("owner_id").eq("id", organizerId).maybeSingle();
    if (org?.owner_id === member.user_id) throw new Error("Le propriétaire ne peut pas être retiré de l'équipe.");

    const { error } = await supabaseAdmin.from("organizer_members").delete().eq("id", member.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const organizerSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requirePermission } = await import("@/lib/dash.server");
    const supabase = context.supabase;
    const organizerId = (await requirePermission(supabase, context.userId, "settings")).organizerId;
    const { data, error } = await supabase
      .from("organizers")
      .select("*")
      .eq("id", organizerId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  });

export const organizerUpdateSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        name: z.string().min(2).max(120).optional(),
        description: z.string().max(1000).optional(),
        phone: z.string().max(40).optional(),
        whatsapp: z.string().max(40).optional(),
        university_id: z.string().max(40).optional(),
        // Branding fields (King Bus 2.0 style)
        logo_url: z.string().nullable().optional(),
        slogan: z.string().max(200).nullable().optional(),
        support_phone: z.string().max(40).nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { requirePermission } = await import("@/lib/dash.server");
    const supabase = context.supabase;
    const organizerId = (await requirePermission(supabase, context.userId, "settings")).organizerId;
    const { data: row, error } = await supabase
      .from("organizers")
      .update(data as never)
      .eq("id", organizerId)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return row;
  });

export const organizerCreateSpace = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        name: z.string().min(2).max(120),
        description: z.string().max(1000).optional(),
        phone: z.string().max(40).optional(),
        whatsapp: z.string().max(40).optional(),
        university_id: z.string().max(40).optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { findOrganizerId } = await import("@/lib/dash.server");
    const supabase = context.supabase;
    const existing = await findOrganizerId(supabase, context.userId);
    if (existing) return { id: existing };
    const { data: row, error } = await supabase
      .from("organizers")
      .insert({ ...data, owner_id: context.userId, status: "pending" } as never)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return { id: row?.id ?? null };
  });
