/**
 * Envoi des notifications sur les téléphones (application Android) avec
 * Firebase Cloud Messaging (API HTTP v1).
 *
 * Variable d'environnement (Vercel) :
 *   FIREBASE_SERVICE_ACCOUNT : contenu du fichier JSON du compte de service
 *   Firebase (Paramètres du projet > Comptes de service > Générer une clé).
 * Sans elle, rien n'est envoyé : les notifications restent visibles dans
 * la cloche de l'application.
 */

type ServiceAccount = {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri?: string;
};

export type PushMessage = {
  title: string;
  body: string;
  /** Page à ouvrir quand on touche la notification (ex. « /billets »). */
  link?: string | null;
  id?: string;
};

/** Canal Android créé par l'application (src/lib/push-client.ts). */
export const ANDROID_CHANNEL_ID = "voyages";

let cachedAccount: ServiceAccount | null | undefined;
let cachedToken: { value: string; expiresAt: number } | null = null;

function serviceAccount(): ServiceAccount | null {
  if (cachedAccount !== undefined) return cachedAccount;
  const raw = process.env["FIREBASE_SERVICE_ACCOUNT"];
  if (!raw) return (cachedAccount = null);
  try {
    const parsed = JSON.parse(raw) as ServiceAccount;
    if (!parsed.project_id || !parsed.client_email || !parsed.private_key)
      return (cachedAccount = null);
    // Vercel garde parfois les retours à la ligne de la clé sous forme « \n ».
    parsed.private_key = parsed.private_key.replace(/\\n/g, "\n");
    return (cachedAccount = parsed);
  } catch {
    console.error("FIREBASE_SERVICE_ACCOUNT n'est pas un JSON valide.");
    return (cachedAccount = null);
  }
}

export function pushConfigured() {
  return serviceAccount() !== null;
}

function base64url(input: ArrayBuffer | string) {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToDer(pem: string) {
  const b64 = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

/** Jeton d'accès Google (valable 1 h), gardé en mémoire entre deux envois. */
async function accessToken(account: ServiceAccount) {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;

  const tokenUri = account.token_uri || "https://oauth2.googleapis.com/token";
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(
    JSON.stringify({
      iss: account.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: tokenUri,
      iat: now,
      exp: now + 3600,
    }),
  );
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToDer(account.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(`${header}.${claims}`),
  );
  const assertion = `${header}.${claims}.${base64url(signature)}`;

  const response = await fetch(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!response.ok) throw new Error(`Google a refusé le compte de service (${response.status}).`);
  const json = (await response.json()) as { access_token: string; expires_in: number };
  cachedToken = { value: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
  return json.access_token;
}

/**
 * Envoie un message à chaque appareil. Renvoie les jetons qui ne sont plus
 * valables (application désinstallée…), à supprimer de la base.
 */
export async function sendPush(tokens: string[], message: PushMessage) {
  const account = serviceAccount();
  if (!account || tokens.length === 0) return { sent: 0, deadTokens: [] as string[] };

  const bearer = await accessToken(account);
  const url = `https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`;
  const deadTokens: string[] = [];
  let sent = 0;

  await Promise.all(
    tokens.map(async (token) => {
      const response = await fetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${bearer}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          message: {
            token,
            notification: { title: message.title, body: message.body },
            data: { link: message.link ?? "", id: message.id ?? "" },
            android: {
              priority: "high",
              notification: {
                channel_id: ANDROID_CHANNEL_ID,
                icon: "ic_stat_notification",
                color: "#F59E0B",
                sound: "default",
                default_sound: true,
                default_vibrate_timings: true,
                notification_priority: "PRIORITY_HIGH",
              },
            },
          },
        }),
      });
      if (response.ok) {
        sent++;
        return;
      }
      const text = await response.text();
      if (response.status === 404 || /UNREGISTERED|registration-token-not-registered/.test(text)) {
        deadTokens.push(token);
      } else {
        console.error(`Envoi Firebase refusé (${response.status}) :`, text.slice(0, 300));
      }
    }),
  );

  return { sent, deadTokens };
}
