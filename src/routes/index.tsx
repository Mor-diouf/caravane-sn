import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useSuspenseQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import {
  ArrowLeftRight,
  Armchair,
  Bell,
  Briefcase,
  Bus,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Loader2,
  LogIn,
  MapPin,
  Phone,
  X,
  Search,
  ShieldCheck,
  Snowflake,
} from "lucide-react";
import { DepartRow } from "@/components/DepartRow";
import { ChoicePicker, type Choice } from "@/components/ChoicePicker";
import { DateCalendarPicker, type DayAvailability } from "@/components/DateCalendarPicker";
import { KingBusWordmark } from "@/components/KingBusWordmark";
import { BRAND } from "@/lib/brand";
import { formatPrice } from "@/lib/student-shared";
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

/** Recherche dans l'adresse : ?de=Dakar&vers=Ziguinchor&date=2026-12-09 (partageable). */
const searchSchema = z.object({
  de: z.string().trim().max(60).optional().catch(undefined),
  vers: z.string().trim().max(60).optional().catch(undefined),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .catch(undefined),
});

export const Route = createFileRoute("/")({
  validateSearch: (search) => searchSchema.parse(search),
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

const dayLabelFmt = new Intl.DateTimeFormat("fr-FR", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "Africa/Dakar",
});

/** Jour du départ (AAAA-MM-JJ, heure de Dakar = UTC). */
const dayKey = (c: CaravanView) => new Date(c.departureAt).toISOString().slice(0, 10);
const todayKey = () => new Date().toISOString().slice(0, 10);

const dayLabel = (key: string) => {
  const label = dayLabelFmt.format(new Date(`${key}T12:00:00Z`));
  return label.charAt(0).toUpperCase() + label.slice(1).replace(/\./g, "");
};
const dayTitle = (key: string) => {
  const today = todayKey();
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  if (key === today) return "Aujourd'hui";
  if (key === tomorrow) return "Demain";
  return dayLabel(key);
};

const norm = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

/** On monte au départ du car ou à une de ses escales. */
const boardsAt = (c: CaravanView, city: string) =>
  !city || norm(c.from) === norm(city) || c.stops.some((s) => norm(s.city) === norm(city));
const goesTo = (c: CaravanView, city: string) => !city || norm(c.to) === norm(city);
/** Prix pour la ville de montée choisie (le prix d'une escale peut différer). */
const priceFrom = (c: CaravanView, city: string) => {
  if (!city || norm(c.from) === norm(city)) return c.price;
  return c.stops.find((s) => norm(s.city) === norm(city))?.price_fcfa || c.price;
};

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

  const queryClient = useQueryClient();
  const navigate = Route.useNavigate();
  const search = Route.useSearch();
  const applied = { from: search.de ?? "", to: search.vers ?? "", date: search.date ?? "" };
  const isFiltered = !!(applied.from || applied.to || applied.date);

  // Le formulaire garde ses choix jusqu'à « Rechercher »
  const [from, setFrom] = useState(applied.from);
  const [to, setTo] = useState(applied.to);
  const [day, setDay] = useState(applied.date);
  const [error, setError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    setFrom(search.de ?? "");
    setTo(search.vers ?? "");
    setDay(search.date ?? "");
  }, [search.de, search.vers, search.date]);

  const { favorites, toggle } = useStudentFavorites();
  const upcoming = useMemo(() => caravanes.filter((c) => dayKey(c) >= todayKey()), [caravanes]);

  // Villes proposées : départs, escales (montée possible) et arrivées
  const cities = useMemo(() => {
    const origin = new Map<string, { name: string; count: number; stop: boolean }>();
    const dest = new Map<string, { name: string; count: number }>();
    for (const c of upcoming) {
      const o = origin.get(norm(c.from));
      origin.set(norm(c.from), { name: c.from.trim(), count: (o?.count ?? 0) + 1, stop: false });
      for (const st of c.stops) {
        if (!st.city.trim()) continue;
        const k = norm(st.city);
        const e = origin.get(k);
        origin.set(k, { name: e?.name ?? st.city.trim(), count: (e?.count ?? 0) + 1, stop: e ? e.stop : true });
      }
      const d = dest.get(norm(c.to));
      dest.set(norm(c.to), { name: c.to.trim(), count: (d?.count ?? 0) + 1 });
    }
    const plural = (n: number) => `${n} départ${n > 1 ? "s" : ""} à venir`;
    const all = { value: "", label: "Toutes les villes", icon: <MapPin className="size-4 text-[#9BA0AC]" /> };
    return {
      from: [
        all,
        ...[...origin.values()]
          .sort((a, b) => Number(a.stop) - Number(b.stop) || b.count - a.count)
          .map((o) => ({
            value: o.name,
            label: o.name,
            hint: o.stop ? `Escale · montée possible · ${plural(o.count)}` : plural(o.count),
            group: o.stop ? "Escales" : "Gares de départ",
            icon: <MapPin className="size-4 text-kb-yellow" />,
          })),
      ] as Choice[],
      to: [
        all,
        ...[...dest.values()]
          .sort((a, b) => b.count - a.count)
          .map((d) => ({ value: d.name, label: d.name, hint: plural(d.count), icon: <MapPin className="size-4 text-kb-yellow" /> })),
      ] as Choice[],
    };
  }, [upcoming]);

  // Jours disponibles pour le trajet choisi dans le formulaire
  const availability = useMemo(() => {
    const m = new Map<string, DayAvailability>();
    for (const c of upcoming) {
      if (!boardsAt(c, from) || !goesTo(c, to) || c.seatsLeft === 0) continue;
      const k = dayKey(c);
      const e = m.get(k);
      m.set(k, { count: (e?.count ?? 0) + 1, minPrice: Math.min(e?.minPrice ?? Infinity, priceFrom(c, from)) });
    }
    return m;
  }, [upcoming, from, to]);

  const routeMatches = useMemo(
    () =>
      upcoming
        .filter((c) => boardsAt(c, applied.from) && goesTo(c, applied.to))
        .sort((a, b) => a.departureAt.localeCompare(b.departureAt)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [upcoming, applied.from, applied.to],
  );
  const results = useMemo(
    () => (applied.date ? routeMatches.filter((c) => dayKey(c) === applied.date) : routeMatches),
    [routeMatches, applied.date],
  );
  const groups = useMemo(() => {
    const g: { key: string; items: CaravanView[] }[] = [];
    for (const c of results) {
      const k = dayKey(c);
      const last = g.at(-1);
      if (last && last.key === k) last.items.push(c);
      else g.push({ key: k, items: [c] });
    }
    return g;
  }, [results]);
  // Pas de départ ce jour-là : les jours les plus proches sur ce trajet
  const otherDays = useMemo(() => {
    if (!applied.date || results.length > 0) return [];
    const days = [...new Set(routeMatches.filter((c) => c.seatsLeft > 0).map(dayKey))];
    const target = Date.parse(`${applied.date}T00:00:00Z`);
    return days.sort((a, b) => Math.abs(Date.parse(a) - target) - Math.abs(Date.parse(b) - target)).slice(0, 4).sort();
  }, [routeMatches, results.length, applied.date]);

  const swap = () => {
    setError(null);
    if (!from && !to) {
      const first = upcoming[0];
      if (first) {
        setFrom(first.to.trim());
        setTo(first.from.trim());
      }
      return;
    }
    setFrom(to);
    setTo(from);
  };

  const runSearch = async (next = { from, to, date: day }) => {
    if (next.from && next.to && norm(next.from) === norm(next.to)) {
      setError("La ville de départ et la ville d'arrivée sont identiques.");
      return;
    }
    setError(null);
    setSearching(true);
    try {
      // Places restantes à jour au moment de la recherche
      await queryClient.refetchQueries({ queryKey: caravansQuery.queryKey });
    } catch {
      // On garde les données déjà affichées
    }
    await navigate({
      search: { de: next.from || undefined, vers: next.to || undefined, date: next.date || undefined },
      resetScroll: false,
    });
    setSearching(false);
    document.getElementById("departures")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const clearSearch = () => {
    setError(null);
    void navigate({ search: {}, resetScroll: false });
  };

  const summary = [
    applied.from || applied.to ? `${applied.from || "Toutes villes"} → ${applied.to || "toutes villes"}` : null,
    applied.date ? dayLabel(applied.date) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const firstName = profile?.full_name?.trim().split(/\s+/)[0];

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
                <Link
                  to="/organizer/studio"
                  className={cn(headerButton, "hidden sm:inline-flex")}
                  title="Dessiner les plans de bus"
                >
                  <Armchair className="size-4 text-kb-yellow" />
                  <span>Studio Bus</span>
                </Link>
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
                src={BRAND.heroImage}
                alt="Car King-Bus sur la route au coucher du soleil"
                className="absolute inset-0 size-full object-cover object-[58%_55%]"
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
        <form
          role="search"
          aria-label="Rechercher un départ"
          onSubmit={(e) => {
            e.preventDefault();
            void runSearch();
          }}
          className="mx-auto flex max-w-2xl flex-col gap-2.5 rounded-[22px] bg-card p-3.5 shadow-[0_12px_30px_rgba(14,15,19,0.14)]"
        >
          <div className="relative flex items-stretch gap-2">
            <ChoicePicker
              value={from}
              onChange={(v) => {
                setFrom(v);
                setError(null);
              }}
              options={cities.from}
              title="Ville de départ"
              description="Vous pouvez aussi monter à une escale."
              searchPlaceholder="Dakar, Kaolack…"
              aria-label={`Ville de départ : ${from || "toutes les villes"}`}
              className="flex min-w-0 flex-1 flex-col rounded-[14px] bg-[#F3F4F6] px-3 py-2 transition-colors hover:bg-[#E9EBEF]"
              renderTrigger={() => (
                <>
                  <span className="text-[10.5px] font-bold tracking-[0.04em] text-muted-foreground">DÉPART</span>
                  <span className={cn("truncate text-[15px] font-extrabold", !from && "text-[#9BA0AC]")}>
                    {from || "Toutes villes"}
                  </span>
                </>
              )}
            />
            <button
              type="button"
              aria-label="Inverser départ et arrivée"
              onClick={swap}
              className="grid size-10 shrink-0 self-center place-items-center rounded-full bg-kb-ink text-kb-yellow transition-transform active:rotate-180"
            >
              <ArrowLeftRight className="size-[18px]" strokeWidth={2.4} />
            </button>
            <ChoicePicker
              value={to}
              onChange={(v) => {
                setTo(v);
                setError(null);
              }}
              options={cities.to}
              title="Ville d'arrivée"
              searchPlaceholder="Ziguinchor…"
              align="end"
              aria-label={`Ville d'arrivée : ${to || "toutes les villes"}`}
              className="flex min-w-0 flex-1 flex-col rounded-[14px] bg-[#F3F4F6] px-3 py-2 text-right transition-colors hover:bg-[#E9EBEF]"
              renderTrigger={() => (
                <>
                  <span className="text-[10.5px] font-bold tracking-[0.04em] text-muted-foreground">ARRIVÉE</span>
                  <span className={cn("truncate text-[15px] font-extrabold", !to && "text-[#9BA0AC]")}>
                    {to || "Toutes villes"}
                  </span>
                </>
              )}
            />
          </div>

          <DateCalendarPicker
            value={day}
            onChange={setDay}
            availability={availability}
            trigger={(open) => (
              <button
                type="button"
                aria-label={`Date du voyage : ${day ? dayLabel(day) : "toutes les dates"}`}
                className="flex items-center gap-2.5 rounded-[14px] bg-[#F3F4F6] px-3 py-2 text-left transition-colors hover:bg-[#E9EBEF]"
              >
                <CalendarDays className="size-[18px] shrink-0" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-[10.5px] font-bold tracking-[0.04em] text-muted-foreground">DATE</span>
                  <span className="truncate text-sm font-extrabold">
                    {day ? dayTitle(day) : "Toutes les dates"}
                    {day && availability.get(day) && (
                      <span className="font-semibold text-muted-foreground">
                        {" "}
                        · {availability.get(day)!.count} départ{availability.get(day)!.count > 1 ? "s" : ""}
                      </span>
                    )}
                  </span>
                </span>
                <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
              </button>
            )}
          />

          {error && (
            <p role="alert" className="px-1 text-xs font-bold text-red-700">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={searching}
            className="flex h-[50px] items-center justify-center gap-2 rounded-[14px] bg-kb-yellow text-[15px] font-extrabold tracking-[0.04em] text-kb-ink transition-[filter] hover:brightness-105 disabled:opacity-80"
          >
            {searching ? (
              <>
                <Loader2 className="size-[18px] animate-spin" strokeWidth={2.6} /> RECHERCHE…
              </>
            ) : (
              <>
                <Search className="size-[18px]" strokeWidth={2.6} /> RECHERCHER
              </>
            )}
          </button>
        </form>
      </div>

      <main className="mx-auto max-w-5xl space-y-8 px-4 pt-6">

        {/* Départs / résultats */}
        <section id="departures" aria-live="polite" className="scroll-mt-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-[17px] font-extrabold tracking-tight text-foreground">
                {isFiltered ? "Résultats" : "Prochains départs"}
              </h2>
              {isFiltered && <p className="truncate text-xs font-semibold text-muted-foreground">{summary}</p>}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="text-xs font-bold text-muted-foreground">
                {results.length} départ{results.length > 1 ? "s" : ""}
              </span>
              {isFiltered && (
                <button
                  type="button"
                  onClick={clearSearch}
                  className="inline-flex h-8 items-center gap-1 rounded-full bg-card px-3 text-xs font-extrabold text-foreground shadow-[0_1px_3px_rgba(14,15,19,0.08)]"
                >
                  <X className="size-3.5" /> Effacer
                </button>
              )}
            </div>
          </div>

          {results.length === 0 ? (
            <div className="rounded-[18px] border border-dashed border-border bg-card p-6 text-center sm:p-8">
              <p className="text-base font-extrabold text-foreground">
                {applied.date && routeMatches.length > 0
                  ? `Aucun départ disponible le ${dayLabel(applied.date).toLowerCase()}`
                  : "Aucun départ programmé sur ce trajet pour le moment"}
              </p>
              {otherDays.length > 0 ? (
                <>
                  <p className="mt-1 text-xs text-muted-foreground">Les dates les plus proches avec des places :</p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    {otherDays.map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => void runSearch({ from: applied.from, to: applied.to, date: k })}
                        className="rounded-[12px] bg-kb-ink px-4 py-2 text-xs font-extrabold text-white"
                      >
                        {dayTitle(k)}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">
                  King-Bus roule tous les jours entre Dakar et Ziguinchor. Essayez l'autre sens ou une autre ville.
                </p>
              )}
              <button
                type="button"
                onClick={clearSearch}
                className="mt-4 inline-flex items-center rounded-[14px] bg-kb-yellow px-5 py-2.5 text-xs font-extrabold text-kb-ink transition-[filter] hover:brightness-105"
              >
                Voir tous les départs
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {groups.map((g) => (
                <div key={g.key} className="space-y-2">
                  <h3 className="flex items-baseline gap-2 px-1 text-xs font-extrabold uppercase tracking-[0.12em] text-muted-foreground">
                    {dayTitle(g.key)}
                    <span className="font-bold normal-case tracking-normal text-[#9BA0AC]">
                      · dès {formatPrice(Math.min(...g.items.map((c) => priceFrom(c, applied.from))))} F
                    </span>
                  </h3>
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                    {g.items.map((c) => (
                      <DepartRow key={c.id} caravane={{ ...c, price: priceFrom(c, applied.from) }} favorite={favorites.includes(c.id)} onToggleFavorite={toggle} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Pourquoi choisir King-Bus */}
        <section className="rounded-[22px] bg-kb-ink p-5 text-white sm:p-7">
          <h2 className="text-lg font-extrabold tracking-tight sm:text-xl">
            Pourquoi choisir <span className="font-black">KING-<span className="text-kb-yellow">BUS</span></span> ?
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

    </div>
  );
}
