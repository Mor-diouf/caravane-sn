/**
 * Connexion avec Google, sur le site et dans l'application Android.
 *
 * - Navigateur : redirection OAuth classique de Supabase.
 * - Application Android : Google refuse la connexion dans une vue web. Si
 *   l'application contient le module natif « SocialLogin » (version 1.1 et
 *   plus), on ouvre la fenêtre « Choisir un compte » du téléphone, puis on
 *   transmet le jeton de Google à Supabase (signInWithIdToken).
 * - Ancienne application sans ce module : pas de bouton Google.
 */
import { supabase } from "@/integrations/supabase/client";
import { BRAND } from "@/lib/brand";

export type GoogleMode = "web" | "native" | "none";

type SocialLoginPlugin = {
  initialize: (options: unknown) => Promise<unknown>;
  login: (options: unknown) => Promise<{ result?: { idToken?: string | null } }>;
};

type CapacitorGlobal = {
  isNativePlatform?: () => boolean;
  Plugins?: { SocialLogin?: SocialLoginPlugin };
};

function capacitor(): CapacitorGlobal | undefined {
  return (window as { Capacitor?: CapacitorGlobal }).Capacitor;
}

/** À appeler dans le navigateur seulement (useEffect). */
export function detectGoogleMode(): GoogleMode {
  const cap = capacitor();
  const inApp = cap?.isNativePlatform?.() === true || /; wv\)/.test(navigator.userAgent);
  if (!inApp) return "web";
  return cap?.Plugins?.SocialLogin && BRAND.googleWebClientId ? "native" : "none";
}

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Vrai si l'utilisateur a simplement fermé la fenêtre Google. */
export function isGoogleCancel(error: unknown) {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /cancel|annul|user closed/i.test(message);
}

/**
 * Lance la connexion. En mode « web », le navigateur part chez Google ; en mode
 * « native », la promesse se termine quand la session Supabase est ouverte.
 */
export async function signInWithGoogle(mode: GoogleMode) {
  if (mode === "web") {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth`,
        queryParams: { prompt: "select_account" },
      },
    });
    if (error) throw error;
    return;
  }

  const plugin = capacitor()?.Plugins?.SocialLogin;
  if (mode !== "native" || !plugin) throw new Error("Connexion Google indisponible ici.");

  // Supabase vérifie que le jeton a été demandé pour cette connexion :
  // Google reçoit l'empreinte du nonce, Supabase le nonce lui-même.
  const rawNonce = `${crypto.randomUUID()}${crypto.randomUUID()}`;
  const hashedNonce = await sha256Hex(rawNonce);

  await plugin.initialize({
    google: {
      webClientId: BRAND.googleWebClientId,
      skipAuthOnlyAuthorizationAfterSignIn: true,
    },
  });
  const response = await plugin.login({ provider: "google", options: { nonce: hashedNonce } });
  const idToken = response?.result?.idToken;
  if (!idToken) throw new Error("Google n'a pas renvoyé d'identifiant. Réessayez.");

  const { error } = await supabase.auth.signInWithIdToken({
    provider: "google",
    token: idToken,
    nonce: rawNonce,
  });
  if (error) throw error;
}
