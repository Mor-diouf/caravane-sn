import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useSuspenseQuery, useQuery } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  Armchair,
  Bell,
  Briefcase,
  Bus,
  CalendarDays,
  CheckCircle2,
  LogIn,
  Phone,
  Search,
  ShieldCheck,
  Snowflake,
} from "lucide-react";
import { DepartRow } from "@/components/DepartRow";
import { KingBusWordmark } from "@/components/KingBusWordmark";
import { BusConfigurator } from "@/features/bus-configurator";
import {
  caravansQuery,
  profileQuery,
  universitiesQuery,
} from "@/lib/student-queries";
import type { CaravanView } from "@/lib/student-shared";
import { accessQuery } from "@/lib/dash-queries";
import { useStudentFavorites } from "@/hooks/use-student-favorites";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(caravansQuery),
      context.queryClient.ensureQueryData(universitiesQuery),
    ]);
  },
  head: () => ({
    meta: [
      { title: "KING-BUS 2.0 — Plateforme Officielle de Réservation" },
      {
        name: "description",
        content:
          "Voyagez avec confort, voyagez avec classe. Réservez votre billet de bus Dakar ⇄ Ziguinchor en quelques clics. Paiement sécurisé Wave, Orange Money et CB. Assistance WhatsApp : 78 188 01 02.",
      },
      { property: "og:site_name", content: "KING-BUS 2.0" },
      { property: "og:title", content: "KING-BUS 2.0 — Voyagez avec confort et classe" },
      {
        property: "og:description",
        content:
          "Départs quotidiens Dakar ⇄ Ziguinchor. Bus climatisés, confort maximal, sécurité assurée et billet électronique immédiat.",
      },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "https://caravane-sn-indol.vercel.app/images/king-bus/logo.jpg" },
      { property: "og:image:secure_url", content: "https://caravane-sn-indol.vercel.app/images/king-bus/logo.jpg" },
      { property: "og:image:type", content: "image/jpeg" },
      { property: "og:image:width", content: "800" },
      { property: "og:image:height", content: "800" },
      { property: "og:image:alt", content: "Logo Officiel KING-BUS 2.0" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "KING-BUS 2.0 — Voyagez avec confort et classe" },
      {
        name: "twitter:description",
        content:
          "Départs quotidiens Dakar ⇄ Ziguinchor. Bus climatisés, confort maximal, sécurité assurée et billet électronique immédiat.",
      },
      { name: "twitter:image", content: "https://caravane-sn-indol.vercel.app/images/king-bus/logo.jpg" },
    ],
  }),
  errorComponent: () => (
    <div className="grid min-h-screen place-items-center px-6 text-center">
      <p className="text-sm text-muted-foreground">
        Les départs King-Bus n'ont pas pu être chargés. Réessayez dans un instant.
      </p>
    </div>
  ),
  notFoundComponent: () => (
    <div className="grid min-h-screen place-items-center px-6 text-center">
      <p className="text-sm text-muted-foreground">Page introuvable.</p>
    </div>
  ),
  component: Index,
});

type Direction = "all" | "dkr-zig" | "zig-dkr";

const dayLabelFmt = new Intl.DateTimeFormat("fr-FR", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "Africa/Dakar",
});

/** Jour du départ (AAAA-MM-JJ, heure de Dakar = UTC). */
const dayKey = (c: CaravanView) => new Date(c.departureAt).toISOString().slice(0, 10);

const dayLabel = (key: string) => {
  const label = dayLabelFmt.format(new Date(`${key}T12:00:00Z`));
  return label.charAt(0).toUpperCase() + label.slice(1);
};

const isDirection = (c: CaravanView, from: string, to: string) =>
  c.from.toLowerCase().includes(from) && c.to.toLowerCase().includes(to);

function Index() {
  const { data: caravanes } = useSuspenseQuery(caravansQuery);
  const { user } = useAuth();
  const { data: profile } = useQuery({
    ...profileQuery,
    enabled: !!user,
  });
  const { data: access } = useQuery({
    ...accessQuery(),
    enabled: !!user,
  });

  const canAccessKingBus = Boolean(
    access?.isAdmin || access?.isOrganizer || access?.roles?.includes("organizer")
  );

  const [direction, setDirection] = useState<Direction>("all");
  const [day, setDay] = useState<string>("all");
  const { favorites, toggle } = useStudentFavorites();
  const [showBusStudio, setShowBusStudio] = useState(() => {
    if (typeof window !== "undefined") {
      return new URLSearchParams(window.location.search).get("studio") === "true";
    }
    return false;
  });

  const days = useMemo(
    () => Array.from(new Set(caravanes.map(dayKey))).sort(),
    [caravanes],
  );

  const results = useMemo(() => {
    return caravanes
      .filter((c) => {
        if (direction === "dkr-zig" && !isDirection(c, "dakar", "ziguinchor")) return false;
        if (direction === "zig-dkr" && !isDirection(c, "ziguinchor", "dakar")) return false;
        if (day !== "all" && dayKey(c) !== day) return false;
        return true;
      })
      .sort((a, b) => a.departureAt.localeCompare(b.departureAt));
  }, [direction, day, caravanes]);

  const firstName = profile?.full_name?.trim().split(/\s+/)[0];
  const [fromCity, toCity] = direction === "zig-dkr" ? ["Ziguinchor", "Dakar"] : ["Dakar", "Ziguinchor"];

  if (showBusStudio) {
    return (
      <div className="min-h-screen bg-[#0b0d12] flex flex-col">
        {/* Barre de retour et mode test */}
        <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-2.5 flex items-center justify-between text-xs text-amber-300 sticky top-0 z-50 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>
              <strong>Mode Studio KING-BUS Actif :</strong> Configurez visuellement votre bus.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowBusStudio(false)}
            className="flex items-center gap-1.5 px-3 py-1 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-lg transition-colors cursor-pointer"
          >
            ← Fermer le Studio (Retour au site)
          </button>
        </div>
        <div className="flex-1">
          <BusConfigurator />
        </div>
      </div>
    );
  }

  const headerButton =
    "inline-flex h-11 items-center gap-1.5 rounded-[14px] border border-kb-line bg-kb-ink-2 px-3 text-xs font-extrabold text-white transition-colors hover:bg-kb-line";

  return (
    <div className="min-h-screen bg-[#F3F4F6] pb-28 text-foreground selection:bg-kb-yellow selection:text-kb-ink">

      {/* En-tête style flyer : logotype, titre et photo du car */}
      <header className="relative overflow-hidden bg-kb-ink text-white">
        <div className="mx-auto max-w-5xl px-5 pt-5">
          <div className="flex items-start justify-between gap-3">
            <Link to="/" aria-label="KING-BUS, accueil" className="text-[30px]">
              <KingBusWordmark />
            </Link>

            <div className="flex items-center gap-2">
              <a
                href="https://wa.me/221781880102?text=Bonjour%20King-Bus,%20je%20souhaite%20des%20informations"
                target="_blank"
                rel="noreferrer"
                className={cn(headerButton, "hidden sm:inline-flex")}
              >
                <Phone className="size-3.5 text-kb-yellow" /> 78 188 01 02
              </a>

              {canAccessKingBus && (
                <Link
                  to="/organizer/dashboard"
                  className={headerButton}
                  title="Accéder au Portail Exploitation King-Bus"
                >
                  <Bus className="size-4 text-kb-yellow" />
                  <span className="hidden sm:inline">Espace King-Bus</span>
                  <span className="sm:hidden">Staff</span>
                </Link>
              )}

              {canAccessKingBus && (
                <button
                  type="button"
                  onClick={() => setShowBusStudio(true)}
                  className={cn(headerButton, "hidden sm:inline-flex cursor-pointer")}
                  title="Tester le Studio de configuration de bus"
                >
                  <Armchair className="size-4 text-kb-yellow" />
                  <span>Studio Bus</span>
                </button>
              )}

              {user ? (
                <Link
                  to="/billets"
                  aria-label="Mes billets"
                  className={cn(headerButton, "relative w-11 justify-center px-0")}
                >
                  <Bell className="size-5" />
                  <span className="absolute right-2.5 top-2.5 size-2 rounded-full bg-kb-yellow" />
                </Link>
              ) : (
                <Link
                  to="/auth"
                  className="inline-flex h-11 items-center gap-1.5 rounded-[14px] bg-kb-yellow px-3.5 text-xs font-extrabold text-kb-ink transition-[filter] hover:brightness-105"
                >
                  <LogIn className="size-4" /> Connexion
                </Link>
              )}
            </div>
          </div>

          <p className="mt-1.5 text-[9.5px] font-bold uppercase tracking-[0.16em] text-kb-mute">
            Voyagez avec confort, voyagez avec classe
          </p>

          <div className="mt-4 sm:mt-6 sm:grid sm:grid-cols-[1fr_1.1fr] sm:items-end sm:gap-6">
            <div className="relative z-10 sm:pb-16">
              <p className="text-[13px] font-semibold text-kb-mute">
                Bonjour{firstName ? `, ${firstName}` : ""} · Dakar ⇄ Ziguinchor tous les jours
              </p>
              <h1 className="mt-1 text-[25px] font-extrabold leading-tight text-white sm:text-4xl">
                Réservez votre <span className="text-kb-yellow">voyage</span>
              </h1>
            </div>

            <div className="relative -mx-5 h-[206px] sm:mx-0 sm:h-[270px]">
              <img
                src="/images/king-bus/bus-flyer.jpg"
                alt="Car King Bus noir et jaune"
                className="absolute inset-0 size-full object-cover"
              />
              <div aria-hidden className="absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-kb-ink to-transparent" />
              <div aria-hidden className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-kb-ink to-transparent" />
              <div aria-hidden className="absolute inset-y-0 left-0 hidden w-16 bg-gradient-to-r from-kb-ink to-transparent sm:block" />
            </div>
          </div>
        </div>
      </header>

      {/* Carte de recherche */}
      <div className="relative z-10 mx-auto -mt-5 max-w-5xl px-4">
        <div className="mx-auto flex max-w-2xl flex-col gap-2.5 rounded-[22px] bg-card p-3.5 shadow-[0_12px_30px_rgba(14,15,19,0.14)]">
          <div className="flex items-center gap-2">
            <div className="flex flex-1 flex-col rounded-[14px] bg-[#F3F4F6] px-3 py-2">
              <span className="text-[10.5px] font-bold tracking-[0.04em] text-muted-foreground">DÉPART</span>
              <span className="text-[15px] font-extrabold">{fromCity}</span>
            </div>
            <button
              type="button"
              aria-label="Inverser le trajet"
              onClick={() => setDirection(direction === "zig-dkr" ? "dkr-zig" : "zig-dkr")}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-kb-ink text-kb-yellow transition-transform active:rotate-180"
            >
              <ArrowLeftRight className="size-[18px]" strokeWidth={2.4} />
            </button>
            <div className="flex flex-1 flex-col rounded-[14px] bg-[#F3F4F6] px-3 py-2 text-right">
              <span className="text-[10.5px] font-bold tracking-[0.04em] text-muted-foreground">ARRIVÉE</span>
              <span className="text-[15px] font-extrabold">{toCity}</span>
            </div>
          </div>

          <p className="-mt-0.5 px-1 text-xs font-semibold text-muted-foreground">
            {direction === "all" ? (
              "Les deux sens sont affichés · touchez ⇄ pour choisir"
            ) : (
              <button
                type="button"
                onClick={() => setDirection("all")}
                className="font-bold text-[#8A6400] underline-offset-2 hover:underline"
              >
                Afficher les deux sens
              </button>
            )}
          </p>

          <label className="flex items-center gap-2.5 rounded-[14px] bg-[#F3F4F6] px-3 py-2">
            <CalendarDays className="size-[18px] shrink-0" />
            <span className="flex flex-1 flex-col">
              <span className="text-[10.5px] font-bold tracking-[0.04em] text-muted-foreground">DATE</span>
              <select
                value={day}
                onChange={(e) => setDay(e.target.value)}
                className="-ml-1 w-full cursor-pointer appearance-none bg-transparent text-sm font-extrabold focus:outline-none"
              >
                <option value="all">Toutes les dates</option>
                {days.map((d) => (
                  <option key={d} value={d}>
                    {dayLabel(d)}
                  </option>
                ))}
              </select>
            </span>
          </label>

          <a
            href="#departures"
            className="flex h-[50px] items-center justify-center gap-2 rounded-[14px] bg-kb-yellow text-[15px] font-extrabold tracking-[0.04em] text-kb-ink transition-[filter] hover:brightness-105"
          >
            <Search className="size-[18px]" strokeWidth={2.6} />
            RECHERCHER
          </a>
        </div>
      </div>

      <main className="mx-auto max-w-5xl space-y-8 px-4 pt-6">

        {/* Prochains départs */}
        <section id="departures" className="scroll-mt-4 space-y-2.5">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-[17px] font-extrabold tracking-tight text-foreground">
              Prochains départs
            </h2>
            <span className="text-xs font-bold text-muted-foreground">
              {results.length} départ{results.length > 1 ? "s" : ""}
            </span>
          </div>

          {results.length === 0 ? (
            <div className="rounded-[18px] border border-dashed border-border bg-card p-8 text-center">
              <p className="text-base font-extrabold text-foreground">
                Aucun départ pour cette recherche.
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                King-Bus roule tous les jours entre Dakar et Ziguinchor. Essayez l'autre sens ou une autre date.
              </p>
              <button
                type="button"
                onClick={() => {
                  setDirection("all");
                  setDay("all");
                }}
                className="mt-4 inline-flex items-center rounded-[14px] bg-kb-yellow px-5 py-2.5 text-xs font-extrabold text-kb-ink transition-[filter] hover:brightness-105"
              >
                Afficher tous les départs
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {results.map((c) => (
                <DepartRow
                  key={c.id}
                  caravane={c}
                  favorite={favorites.includes(c.id)}
                  onToggleFavorite={toggle}
                />
              ))}
            </div>
          )}
        </section>

        {/* Pourquoi choisir King-Bus */}
        <section className="rounded-[22px] bg-kb-ink p-5 text-white sm:p-7">
          <h2 className="text-lg font-extrabold tracking-tight sm:text-xl">
            Pourquoi choisir <span className="font-brand font-black italic">KING-<span className="text-kb-yellow">BUS</span></span> ?
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-2.5 md:grid-cols-4">
            {[
              { icon: Armchair, title: "Confort maximal", subtitle: "Sièges spacieux et inclinables" },
              { icon: ShieldCheck, title: "Sécurité assurée", subtitle: "Chauffeurs pros et suivi GPS" },
              { icon: Snowflake, title: "Climatisation", subtitle: "Température régulée à bord" },
              { icon: Briefcase, title: "Bagages inclus", subtitle: "25 kg en soute sécurisée" },
            ].map(({ icon: Icon, title, subtitle }) => (
              <div key={title} className="rounded-[16px] border border-kb-line bg-kb-ink-2 p-3.5">
                <div className="mb-2.5 grid size-10 place-items-center rounded-[12px] bg-kb-yellow text-kb-ink">
                  <Icon className="size-5" />
                </div>
                <h3 className="text-sm font-extrabold">{title}</h3>
                <p className="mt-0.5 text-xs font-medium text-kb-mute">{subtitle}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Paiement Wave */}
        <section className="flex flex-col gap-4 rounded-[22px] border border-border bg-card p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800">
              <ShieldCheck className="size-3" /> 0 FCFA de frais
            </span>
            <h3 className="text-lg font-extrabold tracking-tight text-foreground">
              Paiement 100 % sécurisé avec Wave
            </h3>
            <p className="max-w-xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
              Réglez votre place depuis votre application Wave Sénégal. Votre billet avec QR code est disponible tout de suite.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3 rounded-[16px] border border-[#1dc3ec]/40 bg-white px-4 py-3">
            <img
              src="/payment/wave.png"
              alt="Wave Sénégal"
              className="h-10 w-auto rounded-lg object-contain"
            />
            <div className="border-l border-border pl-3">
              <p className="flex items-center gap-1 text-xs font-extrabold text-foreground">
                Wave Sénégal <CheckCircle2 className="size-3.5 text-[#1dc3ec]" />
              </p>
              <p className="text-[10px] font-semibold text-muted-foreground">Instantané et sans frais</p>
            </div>
          </div>
        </section>

      </main>

      {/* Accès rapide au Studio de configuration (équipe King-Bus) */}
      {canAccessKingBus && (
        <button
          type="button"
          onClick={() => setShowBusStudio(true)}
          className="fixed bottom-24 right-4 z-40 flex items-center gap-2 rounded-full bg-kb-ink px-4 py-2.5 text-xs font-extrabold text-white shadow-2xl ring-2 ring-kb-yellow transition-transform hover:scale-105 active:scale-95 cursor-pointer"
        >
          <Armchair className="size-4 text-kb-yellow" />
          <span>Studio KING-BUS</span>
        </button>
      )}

    </div>
  );
}
