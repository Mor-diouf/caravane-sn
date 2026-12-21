/**
 * Notifications sur le téléphone, dans l'application Android (Capacitor).
 *
 * L'application ouvre le site de production ; si elle contient le module
 * natif « PushNotifications » (version 1.2 et plus), le site demande
 * l'autorisation, inscrit le téléphone et ouvre la bonne page quand on
 * touche une notification. Navigateur ou ancienne application : rien.
 */

type Permission = "prompt" | "prompt-with-rationale" | "granted" | "denied";
type Listener = { remove: () => Promise<void> };

type PushNotificationsPlugin = {
  checkPermissions: () => Promise<{ receive: Permission }>;
  requestPermissions: () => Promise<{ receive: Permission }>;
  register: () => Promise<void>;
  createChannel?: (channel: {
    id: string;
    name: string;
    description?: string;
    importance?: number;
    visibility?: number;
  }) => Promise<void>;
  addListener: (event: string, callback: (data: never) => void) => Promise<Listener>;
};

type CapacitorGlobal = {
  isNativePlatform?: () => boolean;
  Plugins?: { PushNotifications?: PushNotificationsPlugin };
};

export type ReceivedPush = { title?: string; body?: string; data?: { link?: string } };

const TOKEN_KEY = "push-token";

/** Même identifiant que ANDROID_CHANNEL_ID dans push.server.ts. */
const CHANNEL_ID = "voyages";

export function pushPlugin(): PushNotificationsPlugin | null {
  if (typeof window === "undefined") return null;
  const cap = (window as { Capacitor?: CapacitorGlobal }).Capacitor;
  return cap?.isNativePlatform?.() ? (cap.Plugins?.PushNotifications ?? null) : null;
}

export function storedPushToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function storePushToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // stockage indisponible : le jeton sera redemandé au prochain lancement
  }
}

/**
 * Branche les écouteurs puis inscrit le téléphone. Renvoie une fonction qui
 * retire les écouteurs.
 */
export async function startPush(handlers: {
  onToken: (token: string) => void;
  onReceived: (push: ReceivedPush) => void;
  onOpened: (link: string) => void;
}) {
  const plugin = pushPlugin();
  if (!plugin) return () => {};

  const listeners = await Promise.all([
    plugin.addListener("registration", ((t: { value: string }) => handlers.onToken(t.value)) as (
      d: never,
    ) => void),
    plugin.addListener("registrationError", ((e: unknown) =>
      console.warn("Inscription aux notifications impossible :", e)) as (d: never) => void),
    plugin.addListener("pushNotificationReceived", ((n: ReceivedPush) =>
      handlers.onReceived(n)) as (d: never) => void),
    plugin.addListener("pushNotificationActionPerformed", ((a: { notification?: ReceivedPush }) => {
      const link = a.notification?.data?.link;
      if (link && link.startsWith("/")) handlers.onOpened(link);
    }) as (d: never) => void),
  ]);
  const stop = () => {
    for (const l of listeners) void l.remove();
  };

  try {
    let permission = (await plugin.checkPermissions()).receive;
    if (permission === "prompt" || permission === "prompt-with-rationale") {
      permission = (await plugin.requestPermissions()).receive;
    }
    if (permission !== "granted") return stop;

    await plugin.createChannel?.({
      id: CHANNEL_ID,
      name: "Voyages et billets",
      description: "Confirmations, rappels de départ et changements d'horaire",
      importance: 4,
      visibility: 1,
    });
    await plugin.register();
  } catch (error) {
    console.warn("Notifications indisponibles :", error);
  }
  return stop;
}
