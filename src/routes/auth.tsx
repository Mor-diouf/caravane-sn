import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, Loader2, LogIn, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import {
  detectGoogleMode,
  isGoogleCancel,
  signInWithGoogle,
  type GoogleMode,
} from "@/lib/google-login";
import { cn } from "@/lib/utils";

const AFTER_LOGIN_KEY = "apres-connexion";

/** Seulement un chemin de ce site (« /caravane/… »), jamais une autre adresse. */
function safePath(value: unknown) {
  return typeof value === "string" &&
    value.startsWith("/") &&
    !value.startsWith("//") &&
    !value.startsWith("/auth")
    ? value
    : undefined;
}

export const Route = createFileRoute("/auth")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => {
    const redirect = safePath(search["redirect"]);
    return redirect ? { redirect } : {};
  },
  head: () => ({
    meta: [
      { title: "Connexion — KING-BUS" },
      {
        name: "description",
        content:
          "Connectez-vous ou créez votre compte pour réserver vos places Dakar ⇄ Ziguinchor et retrouver vos billets QR.",
      },
      { property: "og:title", content: "Connexion — KING-BUS" },
      {
        property: "og:description",
        content: "Accédez à vos réservations, favoris et billets électroniques.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [pending, setPending] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  // Navigateur : OAuth classique. Application Android : module Google natif s'il est
  // présent (nouvelle version de l'app), sinon pas de bouton.
  const [googleMode, setGoogleMode] = useState<GoogleMode>("none");
  useEffect(() => setGoogleMode(detectGoogleMode()), []);

  // Page à rouvrir après la connexion (ex. le départ qu'on réservait). Gardée
  // aussi dans la session, car la connexion Google sur le site quitte la page.
  const { redirect: redirectTo } = Route.useSearch();
  useEffect(() => {
    if (redirectTo) sessionStorage.setItem(AFTER_LOGIN_KEY, redirectTo);
  }, [redirectTo]);

  // Une fois connecté : retour à la page demandée, sinon à l'accueil.
  useEffect(() => {
    if (loading || !user) return;
    const target = safePath(redirectTo) ?? safePath(sessionStorage.getItem(AFTER_LOGIN_KEY)) ?? "/";
    sessionStorage.removeItem(AFTER_LOGIN_KEY);
    void navigate({ to: target as never, replace: true });
  }, [loading, user, redirectTo, navigate]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setPending(true);
    try {
      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/`,
            data: { full_name: fullName, phone },
          },
        });
        if (error) throw error;
        toast.success("Compte créé", {
          description: "Vérifiez votre boîte mail si une confirmation est demandée.",
        });
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        toast.success("Connexion réussie");
      }
    } catch (error) {
      toast.error("Échec de l'authentification", {
        description: error instanceof Error ? error.message : "Réessayez plus tard.",
      });
    } finally {
      setPending(false);
    }
  };

  const continueWithGoogle = async () => {
    setGooglePending(true);
    try {
      await signInWithGoogle(googleMode);
      // Navigateur : la page part chez Google. Application : la session est ouverte,
      // la redirection se fait plus haut dès que l'utilisateur est connu.
      if (googleMode === "native") {
        setGooglePending(false);
        toast.success("Connexion réussie");
      }
    } catch (error) {
      setGooglePending(false);
      if (isGoogleCancel(error)) return;
      toast.error("Connexion Google impossible", {
        description: error instanceof Error ? error.message : undefined,
      });
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="relative overflow-hidden bg-gradient-primary px-5 pb-16 pt-6 text-primary-foreground">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-16 -top-20 size-56 rounded-full bg-primary-foreground/10 blur-2xl"
        />
        <div className="relative mx-auto max-w-lg">
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-2xl bg-primary-foreground/15 px-3 py-2 text-xs font-semibold backdrop-blur"
          >
            <ArrowLeft className="size-4" /> Retour à l'accueil
          </Link>
          <h1 className="mt-6 text-[24px] font-extrabold leading-tight tracking-tight">
            Espace voyageur
          </h1>
          <p className="mt-1 text-sm text-primary-foreground/80">
            Réservez, payez et retrouvez vos billets sur tous vos appareils.
          </p>
        </div>
      </header>

      <main className="relative z-10 mx-auto -mt-10 max-w-lg px-5 pb-16">
        <div className="rounded-3xl border border-border/70 bg-card p-5 shadow-lifted">
          {googleMode !== "none" && (
            <>
              <button
                type="button"
                onClick={continueWithGoogle}
                disabled={googlePending || pending}
                className="flex w-full items-center justify-center gap-3 rounded-2xl border border-border bg-white px-5 py-3.5 text-sm font-bold text-[#1F1F1F] shadow-sm transition-colors hover:bg-[#F8F9FA] disabled:opacity-70"
              >
                {googlePending ? <Loader2 className="size-4 animate-spin" /> : <GoogleIcon />}
                Continuer avec Google
              </button>

              <div className="my-5 flex items-center gap-3 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                <span className="h-px flex-1 bg-border" />
                ou avec votre e-mail
                <span className="h-px flex-1 bg-border" />
              </div>
            </>
          )}

          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-accent p-1">
            {(["signin", "signup"] as const).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setMode(value)}
                className={cn(
                  "rounded-xl px-3 py-2 text-xs font-bold transition-colors",
                  mode === value ? "bg-card text-primary shadow-ambient" : "text-muted-foreground",
                )}
              >
                {value === "signin" ? "Connexion" : "Créer un compte"}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="mt-5 space-y-4">
            {mode === "signup" && (
              <>
                <Field label="Nom complet">
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="field"
                    placeholder="Mamadou Diop"
                  />
                </Field>
                <Field label="Téléphone">
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="field"
                    placeholder="+221 77 000 00 00"
                  />
                </Field>
              </>
            )}
            <Field label="Adresse e-mail">
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="field"
                placeholder="etudiant@univ.sn"
                autoComplete="email"
              />
            </Field>
            <Field label="Mot de passe">
              <input
                required
                type="password"
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="field"
                placeholder="••••••••"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
              />
            </Field>

            <button
              type="submit"
              disabled={pending}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-primary px-5 py-3.5 text-sm font-bold text-primary-foreground shadow-lifted transition-transform active:scale-[0.99] disabled:opacity-70"
            >
              {pending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : mode === "signin" ? (
                <LogIn className="size-4" />
              ) : (
                <UserPlus className="size-4" />
              )}
              {mode === "signin" ? "Se connecter" : "Créer mon compte"}
            </button>
          </form>
        </div>
        <p className="mt-4 text-center text-xs leading-relaxed text-muted-foreground">
          En continuant, vous acceptez les{" "}
          <Link to="/conditions" className="font-semibold underline">
            conditions d'utilisation
          </Link>{" "}
          et la{" "}
          <Link to="/confidentialite" className="font-semibold underline">
            politique de confidentialité
          </Link>
          .
        </p>
      </main>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
      />
    </svg>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      <div className="mt-1.5 [&_input]:w-full [&_input]:rounded-2xl [&_input]:border [&_input]:border-border [&_input]:bg-background [&_input]:px-4 [&_input]:py-3 [&_input]:text-sm [&_input]:font-medium [&_input]:outline-none [&_input]:transition-colors [&_input:focus]:border-primary-accent">
        {children}
      </div>
    </label>
  );
}
