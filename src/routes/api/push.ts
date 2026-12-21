/**
 * Appelée par la base (fonction dispatch_push) à chaque nouvelle
 * notification : l'envoie sur les téléphones du destinataire.
 *
 * Variables d'environnement (Vercel) :
 *   PUSH_WEBHOOK_SECRET : même valeur que private.push_config.secret ;
 *   FIREBASE_SERVICE_ACCOUNT : voir src/lib/push.server.ts.
 */
import { createFileRoute } from "@tanstack/react-router";

function sameSecret(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export const Route = createFileRoute("/api/push")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const expected = process.env["PUSH_WEBHOOK_SECRET"];
        const given = request.headers.get("x-push-secret") ?? "";
        if (!expected || !sameSecret(given, expected)) {
          return Response.json({ error: "unauthorized" }, { status: 401 });
        }

        const payload = (await request.json().catch(() => null)) as { id?: unknown } | null;
        const id = typeof payload?.id === "string" ? payload.id : null;
        if (!id) return Response.json({ error: "missing id" }, { status: 400 });

        const { pushConfigured, sendPush } = await import("@/lib/push.server");
        if (!pushConfigured()) return Response.json({ skipped: "firebase not configured" });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: notification } = await supabaseAdmin
          .from("notifications")
          .select("id, user_id, title, body, link")
          .eq("id", id)
          .maybeSingle();
        if (!notification) return Response.json({ error: "not found" }, { status: 404 });

        const { data: rows } = await supabaseAdmin
          .from("push_tokens")
          .select("token")
          .eq("user_id", notification.user_id);
        const tokens = (rows ?? []).map((r) => r.token);

        try {
          const result = await sendPush(tokens, {
            id: notification.id,
            title: notification.title,
            body: notification.body ?? "",
            link: notification.link,
          });
          if (result.deadTokens.length > 0) {
            await supabaseAdmin.from("push_tokens").delete().in("token", result.deadTokens);
          }
          return Response.json({ sent: result.sent });
        } catch (error) {
          console.error("Envoi des notifications impossible :", error);
          return Response.json({ error: "push failed" }, { status: 502 });
        }
      },
    },
  },
});
