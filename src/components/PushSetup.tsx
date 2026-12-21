import { useEffect, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { forgetPushToken, savePushToken } from "@/lib/notifications.functions";
import { pushPlugin, startPush, storePushToken, storedPushToken } from "@/lib/push-client";

/**
 * Dans l'application Android : inscrit le téléphone aux notifications quand
 * un compte est connecté, et l'oublie à la déconnexion. Ne fait rien dans
 * un navigateur.
 */
export function PushSetup() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const userId = user?.id;
  const previousUser = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (loading || !pushPlugin()) return;

    // Déconnexion : ce téléphone ne doit plus recevoir les notifications de l'ancien compte.
    if (!userId) {
      const token = storedPushToken();
      if (previousUser.current && token) {
        storePushToken(null);
        void forgetPushToken({ data: { token } }).catch(() => {});
      }
      previousUser.current = undefined;
      return;
    }
    previousUser.current = userId;

    let stop: (() => void) | undefined;
    let cancelled = false;
    void startPush({
      onToken: (token) => {
        storePushToken(token);
        void savePushToken({ data: { token, platform: "android" } }).catch((e) =>
          console.warn("Téléphone non enregistré pour les notifications :", e),
        );
      },
      // L'application affiche elle-même la notification (son, icône) :
      // on met seulement la cloche à jour.
      onReceived: () => {
        void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      },
      onOpened: (link) => {
        void queryClient.invalidateQueries({ queryKey: ["notifications"] });
        void navigate({ to: link as never });
      },
    }).then((s) => {
      if (cancelled) s();
      else stop = s;
    });

    return () => {
      cancelled = true;
      stop?.();
    };
  }, [userId, loading, navigate, queryClient]);

  return null;
}
