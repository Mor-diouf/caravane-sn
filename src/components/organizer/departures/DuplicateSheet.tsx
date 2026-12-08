import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, ArrowRight, ChevronLeft, Copy, Info, Pencil, Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { fmt } from "@/lib/organizer";
import { cn } from "@/lib/utils";

/** Ce qu'il faut d'un départ pour le reprendre. */
export type DuplicateSource = {
  id: string;
  from_label: string;
  to_label: string;
  departure_at: string;
  pickup: string;
  dropoff: string;
  price_fcfa: number;
  status: string;
  stops?: { city: string }[] | null;
};

export type DuplicateChoice = {
  source: DuplicateSource;
  reverse: boolean;
  /** « AAAA-MM-JJTHH:MM », heure de Dakar (= UTC), triées. */
  dates: string[];
};

const DAY = 86_400_000;
const DAYS_SHOWN = 14;
/** Dakar vit à l'heure UTC toute l'année : les dates « locales » se calculent en UTC. */
const keyOf = (t: number) => new Date(t).toISOString().slice(0, 10);
const timeOf = (iso: string) => new Date(iso).toISOString().slice(11, 16);
const routeKey = (from: string, to: string) => `${from.trim().toLowerCase()}→${to.trim().toLowerCase()}`;
const weekday = (key: string) =>
  new Date(`${key}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "short", timeZone: "UTC" }).replace(".", "");
const dayNum = (key: string) => Number(key.slice(8, 10));
const longDay = (key: string) =>
  new Date(`${key}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export function DuplicateSheet({
  open,
  source,
  initialReverse,
  departures,
  pending,
  onClose,
  onPublish,
  onCustomize,
}: {
  open: boolean;
  /** null : on commence par choisir le départ à reprendre. */
  source: DuplicateSource | null;
  initialReverse: boolean;
  departures: DuplicateSource[];
  pending: boolean;
  onClose: () => void;
  onPublish: (choice: DuplicateChoice, status: "draft" | "published") => void;
  onCustomize: (choice: DuplicateChoice) => void;
}) {
  const [picked, setPicked] = useState<DuplicateSource | null>(source);
  const [reverse, setReverse] = useState(initialReverse);
  const [time, setTime] = useState("");
  const [days, setDays] = useState<string[]>([]);
  const [query, setQuery] = useState("");

  const from = picked ? (reverse ? picked.to_label : picked.from_label).trim() : "";
  const to = picked ? (reverse ? picked.from_label : picked.to_label).trim() : "";

  // Jours où ce trajet (dans ce sens) a déjà un départ, avec ses heures
  const taken = useMemo(() => {
    const m = new Map<string, string[]>();
    if (!picked) return m;
    const k = routeKey(from, to);
    for (const d of departures) {
      if (d.status === "cancelled" || routeKey(d.from_label, d.to_label) !== k) continue;
      const day = d.departure_at.slice(0, 10);
      m.set(day, [...(m.get(day) ?? []), timeOf(d.departure_at)].sort());
    }
    return m;
  }, [departures, picked, from, to]);

  const today = keyOf(Date.now());
  const span = useMemo(() => Array.from({ length: DAYS_SHOWN }, (_, i) => keyOf(Date.parse(`${today}T00:00:00Z`) + i * DAY)), [today]);
  const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
  /** Ce trajet a déjà un départ ce jour-là à moins d'une heure de l'horaire choisi. */
  const clash = (key: string, hhmm: string) => (taken.get(key) ?? []).some((t) => Math.abs(minutes(t) - minutes(hhmm)) < 60);
  const isPast = (key: string, hhmm: string) => Date.parse(`${key}T${hhmm || "00:00"}:00Z`) <= Date.now();

  // À l'ouverture : on part du départ choisi, au premier jour libre
  useEffect(() => {
    if (!open) return;
    setPicked(source);
    setReverse(initialReverse);
    setQuery("");
  }, [open, source, initialReverse]);

  useEffect(() => {
    if (!picked) return;
    const t = timeOf(picked.departure_at);
    setTime(t);
    const free = span.find((k) => !isPast(k, t) && !clash(k, t));
    setDays(free ? [free] : []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked, reverse]);

  const choices = useMemo(() => {
    // Un modèle par trajet + heure + gare, du plus récent au plus ancien
    const seen = new Map<string, DuplicateSource>();
    for (const d of [...departures].sort((a, b) => b.departure_at.localeCompare(a.departure_at))) {
      if (d.status === "cancelled") continue;
      const k = `${routeKey(d.from_label, d.to_label)}|${timeOf(d.departure_at)}|${d.pickup.trim().toLowerCase()}`;
      if (!seen.has(k)) seen.set(k, d);
    }
    const q = query.trim().toLowerCase();
    return [...seen.values()].filter((d) => !q || `${d.from_label} ${d.to_label} ${d.pickup}`.toLowerCase().includes(q)).slice(0, 12);
  }, [departures, query]);

  const valid = days.filter((k) => !isPast(k, time)).sort();
  const choice = picked && time && valid.length ? { source: picked, reverse, dates: valid.map((k) => `${k}T${time}`) } : null;
  const hasStops = (picked?.stops?.length ?? 0) > 0;

  const toggle = (k: string) => setDays((d) => (d.includes(k) ? d.filter((x) => x !== k) : [...d, k]));

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="bottom-0 top-auto max-h-[92dvh] w-full max-w-none translate-y-0 gap-0 overflow-y-auto rounded-t-[24px] border-0 bg-white p-0 data-[state=closed]:slide-out-to-bottom data-[state=open]:slide-in-from-bottom sm:bottom-auto sm:top-[50%] sm:max-w-lg sm:translate-y-[-50%] sm:rounded-[24px] [&>button]:hidden">
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-[#E3E5EA] sm:hidden" aria-hidden />

        {!picked ? (
          <div className="p-5 sm:p-6">
            <DialogTitle className="flex items-center gap-2 font-brand text-lg font-black text-[#121317]">
              <Copy className="size-5 text-kb-yellow" /> Dupliquer un départ
            </DialogTitle>
            <DialogDescription className="mt-1 text-xs text-[#5B6070]">
              Choisissez le départ à reprendre : trajet, gare, prix, escales et plan du bus sont recopiés.
            </DialogDescription>

            <label className="relative mt-4 flex items-center">
              <Search className="pointer-events-none absolute left-3 size-4 text-[#9BA0AC]" />
              <span className="sr-only">Rechercher un trajet</span>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ville, gare…"
                className="h-11 w-full rounded-[12px] border border-[#E3E5EA] bg-white pl-9 pr-3 text-sm outline-none focus:border-kb-ink"
              />
            </label>

            {choices.length === 0 ? (
              <p className="py-10 text-center text-sm text-[#5B6070]">Aucun départ à reprendre pour le moment.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {choices.map((d) => (
                  <li key={d.id}>
                    <button
                      type="button"
                      onClick={() => setPicked(d)}
                      className="flex w-full items-center gap-3 rounded-[16px] border border-[#E3E5EA] p-3 text-left transition-colors hover:border-kb-ink"
                    >
                      <span className="w-14 shrink-0 font-brand text-lg font-black text-[#121317]">{timeOf(d.departure_at)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-extrabold text-[#121317]">
                          {d.from_label.trim()} <span className="text-kb-yellow">→</span> {d.to_label.trim()}
                        </span>
                        <span className="block truncate text-xs text-[#5B6070]">
                          {d.pickup} · {fmt(d.price_fcfa)} F
                        </span>
                      </span>
                      <ArrowRight className="size-4 shrink-0 text-[#9BA0AC]" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="p-5 sm:p-6">
            <div className="flex items-start gap-2">
              {!source && (
                <button
                  type="button"
                  aria-label="Choisir un autre départ"
                  onClick={() => setPicked(null)}
                  className="-ml-1 grid size-9 shrink-0 place-items-center rounded-[10px] text-[#5B6070] hover:bg-[#F3F4F6]"
                >
                  <ChevronLeft className="size-5" />
                </button>
              )}
              <div className="min-w-0">
                <DialogTitle className="truncate font-brand text-lg font-black text-[#121317]">
                  {from} <span className="text-kb-yellow">→</span> {to}
                </DialogTitle>
                <DialogDescription className="truncate text-xs text-[#5B6070]">
                  {(reverse ? picked.dropoff : picked.pickup) || "—"} · {fmt(picked.price_fcfa)} F
                </DialogDescription>
              </div>
            </div>

            {/* Sens */}
            <div className="mt-4 grid grid-cols-2 gap-1 rounded-[14px] bg-[#F3F4F6] p-1">
              {[
                { r: false, label: "Même trajet", icon: Copy },
                { r: true, label: "Trajet retour", icon: ArrowLeftRight },
              ].map(({ r, label, icon: Icon }) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setReverse(r)}
                  className={cn(
                    "inline-flex h-10 items-center justify-center gap-1.5 rounded-[10px] text-xs font-extrabold transition-colors",
                    reverse === r ? "bg-kb-ink text-white" : "text-[#5B6070]",
                  )}
                >
                  <Icon className={cn("size-3.5", reverse === r && "text-kb-yellow")} /> {label}
                </button>
              ))}
            </div>

            {/* Jours */}
            <div className="mt-5 flex items-end justify-between gap-3">
              <p className="text-xs font-extrabold uppercase tracking-[0.12em] text-[#5B6070]">Jours</p>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setDays(span.filter((k) => !isPast(k, time) && !clash(k, time)).slice(0, 7))}
                  className="h-8 rounded-full bg-[#F3F4F6] px-3 text-[11px] font-extrabold text-[#121317]"
                >
                  7 prochains jours libres
                </button>
                {days.length > 0 && (
                  <button type="button" onClick={() => setDays([])} className="h-8 px-2 text-[11px] font-bold text-[#5B6070]">
                    Effacer
                  </button>
                )}
              </div>
            </div>
            <div className="mt-2 grid grid-cols-7 gap-1.5">
              {span.map((k) => {
                const on = days.includes(k);
                const past = isPast(k, time);
                const existing = taken.get(k);
                return (
                  <button
                    key={k}
                    type="button"
                    disabled={past}
                    aria-pressed={on}
                    aria-label={`${longDay(k)}${existing ? `, déjà un départ à ${existing.join(", ")}` : ""}`}
                    onClick={() => toggle(k)}
                    className={cn(
                      "flex h-[58px] flex-col items-center justify-center rounded-[12px] border text-center transition-colors",
                      on ? "border-kb-ink bg-kb-ink text-white" : "border-[#E3E5EA] bg-white text-[#121317]",
                      past && "cursor-not-allowed border-transparent bg-[#F7F8FA] text-[#C9CDD6]",
                    )}
                  >
                    <span className={cn("text-[10px] font-bold capitalize", on ? "text-white/60" : "text-[#9BA0AC]")}>
                      {k === today ? "auj." : weekday(k)}
                    </span>
                    <span className="text-[15px] font-black leading-tight">{dayNum(k)}</span>
                    {existing && !past ? (
                      <span className={cn("text-[9px] font-bold leading-none", on ? "text-kb-yellow" : "text-[#16A34A]")}>
                        {existing[0]}
                        {existing.length > 1 ? "+" : ""}
                      </span>
                    ) : (
                      <span className="h-[9px]" />
                    )}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[11px] text-[#5B6070]">
              Une heure <span className="font-bold text-[#16A34A]">en vert</span> sous un jour : ce trajet y a déjà un départ à cette heure-là.
            </p>

            {/* Heure */}
            <label className="mt-4 flex items-center justify-between gap-3 rounded-[14px] bg-[#F3F4F6] px-4 py-2.5">
              <span className="text-sm font-extrabold text-[#121317]">Heure de départ</span>
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="h-9 rounded-[10px] border border-[#E3E5EA] bg-white px-2 text-sm font-extrabold text-[#121317] outline-none focus:border-kb-ink"
              />
            </label>

            {reverse && hasStops && (
              <p className="mt-3 flex gap-2 rounded-[12px] bg-kb-yellow/15 p-3 text-xs text-[#121317]">
                <Info className="mt-0.5 size-4 shrink-0" />
                Les escales sont reprises dans l'ordre inverse, sans heure de passage : ajoutez-les avec « Modifier avant ».
              </p>
            )}

            <p className="mt-4 text-sm text-[#121317]">
              {valid.length === 0 ? (
                <span className="text-[#5B6070]">Choisissez au moins un jour.</span>
              ) : (
                <>
                  <strong>
                    {valid.length} départ{valid.length > 1 ? "s" : ""}
                  </strong>{" "}
                  à {time} : {valid.map(longDay).join(", ")}
                </>
              )}
            </p>

            <div className="mt-4 flex flex-col gap-2 pb-[env(safe-area-inset-bottom)] sm:flex-row-reverse">
              <button
                type="button"
                disabled={!choice || pending}
                onClick={() => choice && onPublish(choice, "published")}
                className="h-12 w-full shrink-0 rounded-[12px] bg-kb-yellow px-5 text-sm font-extrabold text-kb-ink disabled:opacity-50 sm:w-auto sm:flex-1"
              >
                {pending ? "Enregistrement…" : valid.length > 1 ? `Mettre en vente (${valid.length})` : "Mettre en vente"}
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={!choice || pending}
                  onClick={() => choice && onPublish(choice, "draft")}
                  className="h-12 flex-1 rounded-[12px] bg-[#F3F4F6] px-4 text-sm font-extrabold text-[#121317] disabled:opacity-50"
                >
                  Brouillon
                </button>
                <button
                  type="button"
                  disabled={!choice || pending}
                  onClick={() => choice && onCustomize(choice)}
                  className="inline-flex h-12 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[12px] border border-[#E3E5EA] px-4 text-sm font-extrabold text-[#121317] disabled:opacity-50"
                >
                  <Pencil className="size-3.5" /> Modifier avant
                </button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
