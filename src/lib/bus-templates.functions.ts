import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { BusLayout } from "@/features/bus-configurator/types";

/**
 * Modèles de bus du Studio, partagés par l'équipe d'un organisateur
 * (table public.bus_templates).
 *
 * Tant que la migration 20261207130000_modeles_de_bus.sql n'est pas
 * appliquée, la liste répond `available: false` et le Studio garde les
 * modèles dans le navigateur, comme avant.
 */

const seatSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  number: z.union([z.number().int(), z.string().trim().max(8)]),
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().positive().max(400),
  height: z.number().positive().max(400),
  category: z.enum(["standard", "window", "aisle", "vip", "disabled"]).default("standard"),
  price: z.number().int().min(0).nullish(),
});

const doorSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().positive().max(400),
  height: z.number().positive().max(400),
  side: z.enum(["left", "right"]).default("right"),
  label: z.string().max(30).default("Porte"),
});

const layoutSchema = z.object({
  type: z.enum(["minibus", "standard", "vip", "custom"]).default("custom"),
  width: z.number().min(100).max(2000),
  height: z.number().min(100).max(4000),
  seats: z.array(seatSchema).min(1, "Le plan doit contenir au moins un siège").max(150),
  doors: z.array(doorSchema).max(8).default([]),
  driverArea: z.object({
    x: z.number().finite(),
    y: z.number().finite(),
    width: z.number().positive().max(400),
    height: z.number().positive().max(400),
    label: z.string().max(30).optional(),
  }),
  showGrid: z.boolean().default(true),
  snapToGrid: z.boolean().default(true),
  gridSize: z.number().int().min(1).max(100).default(15),
});

const nameSchema = z.string().trim().min(1, "Donnez un nom au modèle").max(80);

type Row = {
  id: string;
  name: string;
  capacity: number;
  layout: BusLayout;
  created_at: string;
  updated_at: string;
};

/** Plan prêt à ranger : sièges tous libres, nom et identifiant du modèle. */
function toStoredLayout(layout: z.infer<typeof layoutSchema>, templateId: string, name: string) {
  return {
    ...layout,
    id: templateId,
    name,
    capacity: layout.seats.length,
    seats: layout.seats.map((s, i) => ({
      ...s,
      id: s.id ?? `seat_${i}`,
      price: s.price ?? undefined,
      status: "available" as const,
    })),
    doors: layout.doors.map((d, i) => ({ ...d, id: d.id ?? `door_${i}` })),
  };
}

const toTemplate = (r: Row) => ({
  id: r.id,
  name: r.name,
  capacity: r.capacity,
  layout: r.layout,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** La table n'existe pas encore (migration pas appliquée). */
const isMissingTable = (error: { code?: string; message?: string } | null) =>
  !!error &&
  (error.code === "42P01" || error.code === "PGRST205" || /bus_templates/.test(error.message ?? ""));

async function context_(ctx: { supabase: any; userId: string }, permission: "passengers" | "departures") {
  const { requirePermission } = await import("@/lib/dash.server");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { organizerId } = await requirePermission(ctx.supabase, ctx.userId, permission);
  return { organizerId, client: (supabaseAdmin || ctx.supabase) as any };
}

export const listBusTemplates = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { organizerId, client } = await context_(context, "passengers");
    const { data, error } = await client
      .from("bus_templates")
      .select("id, name, capacity, layout, created_at, updated_at")
      .eq("organizer_id", organizerId)
      .order("updated_at", { ascending: false });
    if (isMissingTable(error)) return { available: false as const, templates: [] };
    if (error) throw new Error(error.message);
    return { available: true as const, templates: ((data ?? []) as Row[]).map(toTemplate) };
  });

export const saveBusTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z.object({ name: nameSchema, layout: layoutSchema, replace: z.boolean().default(false) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const { organizerId, client } = await context_(context, "departures");

    const { data: existingRows, error: listError } = await client
      .from("bus_templates")
      .select("id, name")
      .eq("organizer_id", organizerId);
    if (listError) throw new Error(listError.message);
    const existing = ((existingRows ?? []) as { id: string; name: string }[]).find(
      (t) => t.name.trim().toLowerCase() === data.name.toLowerCase(),
    );

    // Même nom : on ne remplace qu'avec l'accord explicite de l'utilisateur
    if (existing && !data.replace) return { conflict: true as const, template: null };

    const id = existing?.id ?? globalThis.crypto.randomUUID();
    const layout = toStoredLayout(data.layout, id, data.name);
    const now = new Date().toISOString();

    const query = existing
      ? client
          .from("bus_templates")
          .update({ name: data.name, capacity: layout.seats.length, layout, updated_at: now })
          .eq("id", id)
          .eq("organizer_id", organizerId)
      : client.from("bus_templates").insert({
          id,
          organizer_id: organizerId,
          name: data.name,
          capacity: layout.seats.length,
          layout,
          created_by: context.userId,
        });

    const { data: row, error } = await query
      .select("id, name, capacity, layout, created_at, updated_at")
      .single();
    // Un autre membre vient d'enregistrer un modèle du même nom
    if (error?.code === "23505") return { conflict: true as const, template: null };
    if (error) throw new Error(error.message);
    return { conflict: false as const, template: toTemplate(row as Row) };
  });

export const deleteBusTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    const { organizerId, client } = await context_(context, "departures");
    const { error } = await client
      .from("bus_templates")
      .delete()
      .eq("id", data.id)
      .eq("organizer_id", organizerId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/**
 * Reprise des modèles gardés jusqu'ici dans le navigateur.
 * Les noms déjà pris et les plans invalides sont ignorés.
 */
export const importBusTemplates = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({ templates: z.array(z.object({ name: z.string(), layout: z.unknown() })).max(100) })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { organizerId, client } = await context_(context, "departures");

    const { data: existingRows, error: listError } = await client
      .from("bus_templates")
      .select("name")
      .eq("organizer_id", organizerId);
    if (listError) throw new Error(listError.message);
    const taken = new Set(
      ((existingRows ?? []) as { name: string }[]).map((t) => t.name.trim().toLowerCase()),
    );

    const rows: Record<string, unknown>[] = [];
    const skipped: string[] = [];
    for (const t of data.templates) {
      const name = nameSchema.safeParse(t.name);
      const layout = layoutSchema.safeParse(t.layout);
      if (!name.success || !layout.success || taken.has(name.data.toLowerCase())) {
        skipped.push(String(t.name));
        continue;
      }
      taken.add(name.data.toLowerCase());
      const id = globalThis.crypto.randomUUID();
      const stored = toStoredLayout(layout.data, id, name.data);
      rows.push({
        id,
        organizer_id: organizerId,
        name: name.data,
        capacity: stored.seats.length,
        layout: stored,
        created_by: context.userId,
      });
    }

    if (rows.length > 0) {
      const { error } = await client.from("bus_templates").insert(rows);
      if (error) throw new Error(error.message);
    }
    return { imported: rows.length, skipped };
  });
