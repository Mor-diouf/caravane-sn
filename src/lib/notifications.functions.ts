/**
 * Notifications : appareils qui reçoivent les notifications sur le téléphone,
 * et annonces de la compagnie aux voyageurs.
 * Les notifications elles-mêmes sont créées par la base
 * (migration 20261221120000_notifications.sql).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const tokenSchema = z.string().min(20).max(4096);

/** Enregistre le téléphone de l'utilisateur connecté. */
export const savePushToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        token: tokenSchema,
        platform: z.enum(["android", "ios", "web"]).default("android"),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Le même téléphone passe au compte connecté s'il servait à un autre compte.
    const { error } = await supabaseAdmin.from("push_tokens").upsert(
      {
        token: data.token,
        user_id: context.userId,
        platform: data.platform,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "token" },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/**
 * Oublie un téléphone (déconnexion). Pas de session nécessaire : seul le
 * téléphone connaît son propre jeton.
 */
export const forgetPushToken = createServerFn({ method: "POST" })
  .validator((d) => z.object({ token: tokenSchema }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("push_tokens").delete().eq("token", data.token);
    return { ok: true };
  });

/** Annonce à tous les voyageurs qui acceptent les offres et nouveautés (Direction). */
export const sendAnnouncement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        title: z.string().trim().min(3, "Titre trop court").max(80),
        body: z.string().trim().min(5, "Message trop court").max(300),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    const { requirePermission } = await import("@/lib/dash.server");
    await requirePermission(context.supabase, context.userId, "settings");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: count, error } = await supabaseAdmin.rpc("send_announcement", {
      _title: data.title,
      _body: data.body,
    });
    if (error) throw new Error(error.message);
    return { recipients: count ?? 0 };
  });
