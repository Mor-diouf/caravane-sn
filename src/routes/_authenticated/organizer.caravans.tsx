import { createFileRoute, Link } from "@tanstack/react-router";
import { lazy, Suspense, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  ArrowLeftRight,
  Ban,
  BookmarkPlus,
  Bus,
  CalendarCheck,
  Copy,
  Eye,
  EyeOff,
  FileText,
  MoreHorizontal,
  Navigation,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState, PageHeader } from "@/components/organizer/ui";
import {
  DepartureForm,
  emptyDepartureForm,
  fieldCls,
  type DepartureFormState,
  type DepartureStatus,
  type KnownRoute,
} from "@/components/organizer/departures/DepartureForm";
import { DuplicateSheet, type DuplicateChoice } from "@/components/organizer/departures/DuplicateSheet";
import { orgBookingsQuery, orgCaravansQuery } from "@/lib/dash-queries";
import {
  organizerCaravanReservedSeats,
  organizerDeleteCaravan,
  organizerListCaravans,
  organizerSaveCaravan,
  organizerSetCaravanStatus,
} from "@/lib/organizer.functions";
import { fmt } from "@/lib/organizer";
import { cn } from "@/lib/utils";
import { exportPassengerManifestPdf } from "@/lib/pdf-export";
import { findStopForBoarding, type IntermediateStop } from "@/lib/student-shared";
import type { BusLayout } from "@/features/bus-configurator/types";
import { useSavedBusTemplates } from "@/features/bus-configurator/savedTemplates";

// Le Studio n'est téléchargé qu'au moment où on l'ouvre
const BusConfigurator = lazy(() =>
  import("@/features/bus-configurator/BusConfigurator").then((m) => ({ default: m.BusConfigurator })),
);

export const Route = createFileRoute("/_authenticated/organizer/caravans")({
  head: () => ({ meta: [{ title: "Départs — Espace King-Bus" }] }),
  component: DeparturesPage,
});

type Departure = Awaited<ReturnType<typeof organizerListCaravans>>[number];
type Tab = "upcoming" | "drafts" | "past" | "cancelled";

const TABS: { id: Tab; label: string }[] = [
  { id: "upcoming", label: "À venir" },
  { id: "drafts", label: "Brouillons" },
  { id: "past", label: "Passés" },
  { id: "cancelled", label: "Annulés" },
];

const STATUS: Record<DepartureStatus, { label: string; cls: string }> = {
  draft: { label: "Brouillon", cls: "bg-[#EEF0F3] text-[#5B6070]" },
  pending: { label: "À publier", cls: "bg-[#EEF0F3] text-[#5B6070]" },
  published: { label: "En vente", cls: "bg-[#16A34A]/10 text-[#16A34A]" },
  full: { label: "Complet", cls: "bg-kb-ink text-kb-yellow" },
  completed: { label: "Terminé", cls: "bg-[#EEF0F3] text-[#5B6070]" },
  cancelled: { label: "Annulé", cls: "bg-danger/10 text-danger" },
};

const DAY = 86_400_000;
const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
const tz = { timeZone: "Africa/Dakar" } as const;
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", ...tz });
const dayKey = (iso: string) => new Date(iso).toLocaleDateString("fr-CA", tz);
function dayTitle(iso: string) {
  const key = dayKey(iso);
  const today = new Date().toLocaleDateString("fr-CA", tz);
  const tomorrow = new Date(Date.now() + DAY).toLocaleDateString("fr-CA", tz);
  const yesterday = new Date(Date.now() - DAY).toLocaleDateString("fr-CA", tz);
  if (key === today) return "Aujourd'hui";
  if (key === tomorrow) return "Demain";
  if (key === yesterday) return "Hier";
  return new Date(iso).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", ...tz });
}
/** « AAAA-MM-JJTHH:MM » pour un champ datetime-local (heure de Dakar = UTC). */
const toInput = (iso: string | null | undefined) => (iso ? new Date(iso).toISOString().slice(0, 16) : "");
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

function formFrom(c: Departure): DepartureFormState {
  return {
    id: c.id,
    from_label: c.from_label.trim(),
    to_label: c.to_label.trim(),
    departure_at: toInput(c.departure_at),
    pickup: c.pickup ?? "",
    dropoff: c.dropoff ?? "",
    price_fcfa: String(c.price_fcfa ?? ""),
    total_seats: String(c.total_seats ?? ""),
    amenities: c.amenities ?? [],
    about: c.cleanAbout ?? "",
    payment_link: c.payment_link ?? "",
    status: c.status as DepartureStatus,
    stops: (c.stops ?? []) as IntermediateStop[],
    layout: (c.layout as BusLayout | null) ?? undefined,
    extra_dates: [],
  };
}

function DeparturesPage() {
  const queryClient = useQueryClient();
  const { data: caravans, isLoading } = useQuery(orgCaravansQuery());
  const { data: bookings } = useQuery(orgBookingsQuery());
  const saveFn = useServerFn(organizerSaveCaravan);
  const setStatusFn = useServerFn(organizerSetCaravanStatus);
  const deleteFn = useServerFn(organizerDeleteCaravan);
  const reservedSeatsFn = useServerFn(organizerCaravanReservedSeats);
  const { templates: savedTemplates, saveTemplate } = useSavedBusTemplates();

  const [tab, setTab] = useState<Tab>("upcoming");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setFormState] = useState<DepartureFormState>(emptyDepartureForm);
  const setForm = (fn: (f: DepartureFormState) => DepartureFormState) => setFormState(fn);
  const [studioOpen, setStudioOpen] = useState(false);
  const [modelDialog, setModelDialog] = useState(false);
  const [modelName, setModelName] = useState("");
  const [savingModel, setSavingModel] = useState(false);
  const [confirm, setConfirm] = useState<{ mode: "cancel" | "delete"; c: Departure } | null>(null);
  const [dup, setDup] = useState<{ open: boolean; source: Departure | null; reverse: boolean }>({
    open: false,
    source: null,
    reverse: false,
  });

  // Sièges déjà réservés du départ ouvert dans le Studio : ils y sont verrouillés
  const { data: reservedSeats } = useQuery({
    queryKey: ["organizer", "reserved-seats", form.id],
    queryFn: () => reservedSeatsFn({ data: { caravanId: form.id! } }),
    enabled: studioOpen && !!form.id,
    staleTime: 0,
  });

  const all = caravans ?? [];
  const activeSeats = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of bookings ?? []) {
      if (b.status === "pending" || b.status === "confirmed") m.set(b.caravanId, (m.get(b.caravanId) ?? 0) + b.seats);
    }
    return m;
  }, [bookings]);
  const bookedOf = (c: Departure) => Math.max(c.total_seats - c.seats_left, activeSeats.get(c.id) ?? 0);

  const knownRoutes = useMemo<KnownRoute[]>(() => {
    const seen = new Map<string, KnownRoute>();
    for (const c of [...all].sort((a, b) => b.departure_at.localeCompare(a.departure_at))) {
      const key = `${c.from_label.trim()}→${c.to_label.trim()}`;
      if (!seen.has(key))
        seen.set(key, { from: c.from_label.trim(), to: c.to_label.trim(), pickup: c.pickup, dropoff: c.dropoff, price: c.price_fcfa });
    }
    return [...seen.values()].slice(0, 4);
  }, [all]);

  const today0 = startOfToday();
  const inTab = (c: Departure, t: Tab) => {
    const t0 = new Date(c.departure_at).getTime();
    if (t === "cancelled") return c.status === "cancelled";
    if (t === "drafts") return c.status === "draft" || c.status === "pending";
    if (c.status === "cancelled" || c.status === "draft" || c.status === "pending") return false;
    if (t === "past") return c.status === "completed" || t0 < today0;
    return c.status !== "completed" && t0 >= today0;
  };
  const counts = Object.fromEntries(TABS.map((t) => [t.id, all.filter((c) => inTab(c, t.id)).length])) as Record<Tab, number>;

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = all.filter(
      (c) => inTab(c, tab) && (!q || `${c.from_label} ${c.to_label} ${c.pickup} ${c.dropoff}`.toLowerCase().includes(q)),
    );
    list.sort((a, b) =>
      tab === "past" || tab === "cancelled" ? b.departure_at.localeCompare(a.departure_at) : a.departure_at.localeCompare(b.departure_at),
    );
    const groups: { title: string; items: Departure[] }[] = [];
    for (const c of list) {
      const title = dayTitle(c.departure_at);
      const g = groups.at(-1);
      if (g && g.title === title) g.items.push(c);
      else groups.push({ title, items: [c] });
    }
    return groups;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, tab, query, today0]);

  const upcoming = all.filter((c) => inTab(c, "upcoming"));
  const week = upcoming.filter((c) => new Date(c.departure_at).getTime() < today0 + 7 * DAY);
  const weekSold = week.reduce((a, c) => a + bookedOf(c), 0);
  const weekCap = week.reduce((a, c) => a + c.total_seats, 0);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["organizer"] });

  const saveMutation = useMutation({
    mutationFn: async ({ f, status }: { f: DepartureFormState; status: DepartureStatus }) => {
      const base = {
        from_label: f.from_label.trim(),
        to_label: f.to_label.trim(),
        pickup: f.pickup.trim(),
        dropoff: f.dropoff.trim(),
        price_fcfa: Number(f.price_fcfa) || 0,
        total_seats: f.layout?.seats?.length || Number(f.total_seats) || 1,
        amenities: f.amenities,
        about: f.about,
        payment_link: f.payment_link.trim(),
        status,
        stops: f.stops.filter((s) => s.city.trim() && s.pickup.trim()),
        layout: f.layout,
      };
      await saveFn({ data: { ...base, id: f.id, departure_at: new Date(f.departure_at).toISOString() } });
      const extra = f.id ? [] : f.extra_dates.filter(Boolean);
      for (const d of extra) {
        await saveFn({ data: { ...base, departure_at: new Date(d).toISOString() } });
      }
      return 1 + extra.length;
    },
    onSuccess: (n, { f, status }) => {
      invalidate();
      setOpen(false);
      if (f.id) toast.success("Départ enregistré");
      else if (status === "draft") toast.success(n > 1 ? `${n} brouillons enregistrés` : "Brouillon enregistré");
      else toast.success(n > 1 ? `${n} départs programmés et mis en vente` : "Départ programmé et mis en vente");
    },
    onError: (e: Error) => {
      invalidate();
      toast.error(e.message);
    },
  });

  const statusMutation = useMutation({
    mutationFn: (data: { caravanId: string; status?: DepartureStatus; hidden?: boolean }) => setStatusFn({ data }),
    onSuccess: (_r, v) => {
      invalidate();
      setConfirm(null);
      toast.success(
        v.status === "cancelled"
          ? "Départ annulé"
          : v.status === "published"
            ? "Départ mis en vente"
            : v.status === "completed"
              ? "Départ marqué comme terminé"
              : v.hidden
                ? "Départ masqué dans l'application"
                : "Départ visible dans l'application",
      );
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (caravanId: string) => deleteFn({ data: { caravanId } }),
    onSuccess: () => {
      invalidate();
      setConfirm(null);
      setOpen(false);
      toast.success("Départ supprimé");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const openCreate = () => {
    setFormState(emptyDepartureForm);
    setOpen(true);
  };
  const openEdit = (c: Departure) => {
    setFormState(formFrom(c));
    setOpen(true);
  };
  /** Copie d'un départ (ou de son retour) pour les jours choisis. */
  const copyForm = ({ source, reverse, dates }: DuplicateChoice): DepartureFormState => {
    const f = formFrom(source as Departure);
    return {
      ...f,
      id: undefined,
      status: "draft",
      departure_at: dates[0] ?? "",
      extra_dates: dates.slice(1),
      ...(reverse
        ? {
            from_label: f.to_label,
            to_label: f.from_label,
            pickup: f.dropoff,
            dropoff: f.pickup,
            stops: [...f.stops].reverse().map((s) => ({ ...s, id: `${s.id}-r`, time_offset: "" })),
          }
        : {}),
    };
  };
  const openDup = (source: Departure | null, reverse = false) => setDup({ open: true, source, reverse });
  const closeDup = () => setDup((d) => ({ ...d, open: false }));

  const submit = (target: "draft" | "publish" | "keep") => {
    const f = form;
    const missing = [
      f.from_label.trim().length < 2 && "la ville de départ",
      f.to_label.trim().length < 2 && "la ville d'arrivée",
      !f.departure_at && "la date et l'heure",
      f.pickup.trim().length < 2 && "le lieu de montée",
      f.dropoff.trim().length < 2 && "le lieu d'arrivée",
      f.price_fcfa === "" && "le prix",
    ].filter(Boolean);
    if (missing.length) {
      toast.error(`À compléter : ${missing.join(", ")}.`);
      return;
    }
    const status: DepartureStatus = target === "draft" ? "draft" : target === "publish" ? "published" : f.status;
    saveMutation.mutate({ f, status });
  };

  const exportList = (c: Departure) => {
    const list = (bookings ?? []).filter((b) => b.caravanId === c.id && b.status === "confirmed");
    if (list.length === 0) {
      toast.info("Aucun voyageur confirmé sur ce départ pour l'instant.");
      return;
    }
    exportPassengerManifestPdf({
      organizerName: "KING-BUS",
      caravanTitle: `${c.from_label.trim()} → ${c.to_label.trim()}`,
      departureDate: new Date(c.departure_at).toLocaleString("fr-FR", tz),
      pickupLocation: c.pickup,
      passengers: list.map((b) => {
        const stop = findStopForBoarding(c.stops, b.pickupStop ?? undefined);
        return {
          name: b.student || "Voyageur",
          phone: b.phone || "—",
          university: b.university || "—",
          pickupStop: stop ? `${stop.city} (${stop.pickup}${stop.time_offset ? ` · ${stop.time_offset}` : ""})` : b.pickupStop,
          reference: b.reference,
          seats: b.seats,
          amount: b.amount,
          paymentStatus: b.paymentStatus,
          status: b.status,
        };
      }),
    });
    toast.success(`Liste de ${list.length} voyageur${list.length > 1 ? "s" : ""} téléchargée`);
  };

  const isEditingLive = !!form.id && form.status !== "draft" && form.status !== "pending";
  const editingBooked = form.id ? (activeSeats.get(form.id) ?? 0) : 0;
  const editing = form.id ? all.find((c) => c.id === form.id) : undefined;

  return (
    <>
      <PageHeader
        title="Départs"
        subtitle="Programmez les trajets, suivez le remplissage et gérez chaque bus."
        actions={
          <div className="flex w-full gap-2 sm:w-auto">
            <button
              type="button"
              onClick={() => openDup(null)}
              disabled={all.length === 0}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-[12px] border border-[#E3E5EA] bg-white px-4 text-sm font-extrabold text-[#121317] disabled:opacity-50 sm:flex-none"
            >
              <Copy className="size-4" /> Dupliquer
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex h-11 flex-[1.6] items-center justify-center gap-2 rounded-[12px] bg-kb-yellow px-4 text-sm font-extrabold text-kb-ink sm:flex-none"
            >
              <Plus className="size-4" /> <span className="sm:hidden">Nouveau départ</span>
              <span className="hidden sm:inline">Programmer un départ</span>
            </button>
          </div>
        }
      />

      <div className="mb-4 grid grid-cols-3 gap-2 sm:gap-3">
        {[
          { label: "7 jours", value: isLoading ? "…" : String(week.length), hint: "départs en vente" },
          { label: "Vendues", value: isLoading ? "…" : `${weekSold}/${weekCap}`, hint: `${pct(weekSold, weekCap)} % des places` },
          { label: "Brouillons", value: isLoading ? "…" : String(counts.drafts), hint: "à publier" },
        ].map((s) => (
          <div key={s.label} className="min-w-0 rounded-[18px] bg-white p-3 shadow-[0_1px_3px_rgba(14,15,19,0.06)] sm:p-4">
            <p className="truncate text-[10px] font-bold uppercase tracking-[0.12em] text-[#5B6070] sm:text-[11px]">{s.label}</p>
            <p className="mt-1 truncate text-xl font-black text-[#121317] sm:text-2xl">{s.value}</p>
            <p className="truncate text-[11px] text-[#5B6070]">{s.hint}</p>
          </div>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex gap-1 overflow-x-auto rounded-full bg-white p-1 shadow-[0_1px_3px_rgba(14,15,19,0.06)]">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                "flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-extrabold transition-colors",
                tab === t.id ? "bg-kb-ink text-white" : "text-[#5B6070] hover:text-[#121317]",
              )}
            >
              {t.label}
              <span className={cn("text-[10px]", tab === t.id ? "text-kb-yellow" : "text-[#9BA0AC]")}>{counts[t.id]}</span>
            </button>
          ))}
        </div>
        <label className="relative ml-auto flex w-full items-center sm:w-64">
          <Search className="pointer-events-none absolute left-3 size-4 text-[#9BA0AC]" />
          <span className="sr-only">Rechercher un départ</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ville, gare…"
            className={cn(fieldCls, "h-10 rounded-full pl-9")}
          />
        </label>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-[20px] bg-white" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-[20px] bg-white">
          <EmptyState
            icon={Bus}
            message={
              query
                ? "Aucun départ ne correspond à cette recherche."
                : tab === "upcoming"
                  ? "Aucun départ à venir. Programmez le prochain pour ouvrir la vente."
                  : tab === "drafts"
                    ? "Aucun brouillon."
                    : tab === "past"
                      ? "Aucun départ passé."
                      : "Aucun départ annulé."
            }
            cta={
              tab === "upcoming" && !query ? (
                <button type="button" onClick={openCreate} className="rounded-[12px] bg-kb-yellow px-4 py-2.5 text-sm font-extrabold text-kb-ink">
                  Programmer un départ
                </button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="space-y-6">
          {rows.map((g) => (
            <section key={g.title}>
              <h2 className="mb-2 px-1 text-xs font-extrabold uppercase tracking-[0.12em] text-[#5B6070] first-letter:uppercase">
                {g.title} <span className="text-[#9BA0AC]">· {g.items.length}</span>
              </h2>
              <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                {g.items.map((c) => (
                  <DepartureCard
                    key={c.id}
                    c={c}
                    booked={bookedOf(c)}
                    hasActiveBookings={(activeSeats.get(c.id) ?? 0) > 0}
                    onEdit={() => openEdit(c)}
                    onCopy={(reverse) => openDup(c, reverse)}
                    onExport={() => exportList(c)}
                    onStatus={(data) => statusMutation.mutate({ caravanId: c.id, ...data })}
                    onCancel={() => setConfirm({ mode: "cancel", c })}
                    onDelete={() => setConfirm({ mode: "delete", c })}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {/* Formulaire : plein écran sur téléphone */}
      <Dialog open={open} onOpenChange={(o) => !saveMutation.isPending && setOpen(o)}>
        <DialogContent className="flex h-[100dvh] max-h-[100dvh] w-full max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 bg-[#F3F4F6] p-0 sm:h-[92vh] sm:max-w-3xl sm:rounded-[24px] [&>button]:hidden">
          <div className="flex items-center gap-3 bg-kb-ink px-4 py-3 text-white sm:px-6 sm:py-4">
            <div className="min-w-0 flex-1">
              <DialogTitle className="truncate font-brand text-lg font-black sm:text-xl">
                {form.id ? "Modifier le départ" : "Programmer un départ"}
              </DialogTitle>
              <DialogDescription className="truncate text-xs text-white/55">
                {form.id
                  ? `${form.from_label} → ${form.to_label}${editingBooked ? ` · ${editingBooked} place${editingBooked > 1 ? "s" : ""} réservée${editingBooked > 1 ? "s" : ""}` : ""}`
                  : "Remplissez le trajet, l'horaire et le prix : le reste est facultatif."}
              </DialogDescription>
            </div>
            <button
              type="button"
              aria-label="Fermer"
              onClick={() => setOpen(false)}
              className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-white/10"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-3 py-4 sm:px-6">
            <DepartureForm
              form={form}
              setForm={setForm}
              knownRoutes={knownRoutes}
              savedTemplates={savedTemplates}
              hasBookings={editingBooked > 0}
              onOpenStudio={() => setStudioOpen(true)}
              onSaveModel={() => {
                setModelName(form.layout?.name || `${form.from_label || "Bus"} ${form.layout?.seats.length ?? 0} places`);
                setModelDialog(true);
              }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-[#E3E5EA] bg-white px-4 py-3 pb-[max(env(safe-area-inset-bottom),12px)] sm:px-6">
            {editing && (
              <button
                type="button"
                onClick={() => setConfirm({ mode: editingBooked > 0 ? "cancel" : "delete", c: editing })}
                className="mr-auto inline-flex h-11 items-center gap-1.5 rounded-[12px] px-2 text-xs font-extrabold text-danger"
              >
                {editingBooked > 0 ? <Ban className="size-4" /> : <Trash2 className="size-4" />}
                <span className="hidden sm:inline">{editingBooked > 0 ? "Annuler le départ" : "Supprimer"}</span>
              </button>
            )}
            <div className="ml-auto flex flex-1 items-center justify-end gap-2 sm:flex-none">
              {!isEditingLive && (
                <button
                  type="button"
                  disabled={saveMutation.isPending}
                  onClick={() => submit("draft")}
                  className="h-11 rounded-[12px] bg-[#F3F4F6] px-4 text-sm font-extrabold text-[#121317] disabled:opacity-60"
                >
                  Brouillon
                </button>
              )}
              <button
                type="button"
                disabled={saveMutation.isPending}
                onClick={() => submit(isEditingLive ? "keep" : "publish")}
                className="h-11 flex-1 rounded-[12px] bg-kb-yellow px-5 text-sm font-extrabold text-kb-ink disabled:opacity-60 sm:flex-none"
              >
                {saveMutation.isPending
                  ? "Enregistrement…"
                  : isEditingLive
                    ? "Enregistrer"
                    : form.extra_dates.length > 0
                      ? `Mettre en vente (${form.extra_dates.length + 1} départs)`
                      : "Mettre en vente"}
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dupliquer rapidement */}
      <DuplicateSheet
        open={dup.open}
        source={dup.source}
        initialReverse={dup.reverse}
        departures={all}
        pending={saveMutation.isPending}
        onClose={closeDup}
        onPublish={(choice, status) => saveMutation.mutate({ f: copyForm(choice), status }, { onSuccess: closeDup })}
        onCustomize={(choice) => {
          setFormState(copyForm(choice));
          closeDup();
          setOpen(true);
        }}
      />

      {/* Studio plein écran */}
      <Dialog open={studioOpen} onOpenChange={setStudioOpen}>
        <DialogContent
          aria-describedby={undefined}
          className="!fixed !inset-0 !left-0 !top-0 !translate-x-0 !translate-y-0 !w-auto !h-auto !max-w-none !max-h-none !rounded-none !border-0 !p-0 !gap-0 overflow-hidden bg-[#F3F4F6] data-[state=open]:!zoom-in-100 data-[state=closed]:!zoom-out-100 [&>button]:hidden"
        >
          <DialogTitle className="sr-only">Studio KING-BUS : plan du bus</DialogTitle>
          {studioOpen && (
            <Suspense
              fallback={<div className="grid h-full place-items-center bg-kb-ink text-sm font-bold text-white">Ouverture du Studio…</div>}
            >
              <BusConfigurator
                initialLayout={form.layout as BusLayout}
                lockedSeatIds={reservedSeats?.seatIds ?? []}
                onClose={() => setStudioOpen(false)}
                onSave={(layout) => {
                  setForm((f) => ({ ...f, layout, total_seats: String(layout.seats.length) }));
                  setStudioOpen(false);
                  toast.success(`Plan appliqué (${layout.seats.length} places). Enregistrez le départ pour le valider.`);
                }}
              />
            </Suspense>
          )}
        </DialogContent>
      </Dialog>

      {/* Enregistrer le plan comme modèle */}
      <Dialog open={modelDialog} onOpenChange={setModelDialog}>
        <DialogContent className="max-w-md rounded-[24px] p-6">
          <DialogTitle className="flex items-center gap-2 text-base font-extrabold">
            <BookmarkPlus className="size-5" /> Enregistrer comme modèle de bus
          </DialogTitle>
          <DialogDescription className="text-xs text-[#5B6070]">
            Le modèle sera proposé à toute l'équipe pour les prochains départs.
          </DialogDescription>
          <input
            autoFocus
            value={modelName}
            onChange={(e) => setModelName(e.target.value)}
            placeholder="Ex. Tata VIP 55 places"
            className={fieldCls}
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModelDialog(false)} className="h-10 rounded-[12px] px-4 text-sm font-bold text-[#5B6070]">
              Annuler
            </button>
            <button
              type="button"
              disabled={!modelName.trim() || !form.layout || savingModel}
              onClick={async () => {
                if (!form.layout) return;
                setSavingModel(true);
                try {
                  const saved = await saveTemplate(modelName.trim(), form.layout);
                  if (!saved) return;
                  setModelDialog(false);
                  toast.success(`Modèle « ${saved.name} » enregistré`);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Le modèle n'a pas pu être enregistré");
                } finally {
                  setSavingModel(false);
                }
              }}
              className="h-10 rounded-[12px] bg-kb-yellow px-4 text-sm font-extrabold text-kb-ink disabled:opacity-50"
            >
              {savingModel ? "Enregistrement…" : "Enregistrer"}
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Annuler / supprimer */}
      <Dialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent className="max-w-md rounded-[24px] p-6">
          {confirm && (
            <ConfirmBody
              mode={confirm.mode}
              c={confirm.c}
              booked={activeSeats.get(confirm.c.id) ?? 0}
              pending={statusMutation.isPending || deleteMutation.isPending}
              onClose={() => setConfirm(null)}
              onConfirm={() =>
                confirm.mode === "cancel"
                  ? statusMutation.mutate({ caravanId: confirm.c.id, status: "cancelled" })
                  : deleteMutation.mutate(confirm.c.id)
              }
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function DepartureCard({
  c,
  booked,
  hasActiveBookings,
  onEdit,
  onCopy,
  onExport,
  onStatus,
  onCancel,
  onDelete,
}: {
  c: Departure;
  booked: number;
  hasActiveBookings: boolean;
  onEdit: () => void;
  onCopy: (reverse: boolean) => void;
  onExport: () => void;
  onStatus: (data: { status?: DepartureStatus; hidden?: boolean }) => void;
  onCancel: () => void;
  onDelete: () => void;
}) {
  const status = STATUS[c.status as DepartureStatus] ?? STATUS.draft;
  const fill = pct(booked, c.total_seats);
  const isDraft = c.status === "draft" || c.status === "pending";
  const isPast = new Date(c.departure_at).getTime() < Date.now();
  const layout = c.layout as BusLayout | null;
  const stops = c.stops ?? [];

  return (
    <li className={cn("rounded-[20px] bg-white p-4 shadow-[0_1px_3px_rgba(14,15,19,0.06)]", c.status === "cancelled" && "opacity-70")}>
      <div className="flex items-start gap-4">
        <div className="w-16 shrink-0">
          <p className="font-brand text-2xl font-black leading-none text-[#121317]">{timeOf(c.departure_at)}</p>
          <p className="mt-1 whitespace-nowrap text-[11px] font-bold text-[#5B6070]">{fmt(c.price_fcfa)} F</p>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <button type="button" onClick={onEdit} className="min-w-0 text-left">
              <p className="truncate text-[15px] font-extrabold text-[#121317]">
                {c.from_label.trim()} <span className="text-kb-yellow">→</span> {c.to_label.trim()}
              </p>
              <p className="truncate text-xs text-[#5B6070]">{c.pickup}</p>
            </button>
            <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-[11px] font-extrabold", status.cls)}>{status.label}</span>
          </div>

          <div className="mt-2 flex flex-wrap gap-1.5">
            {c.is_hidden && c.status === "published" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#EEF0F3] px-2 py-0.5 text-[10px] font-extrabold text-[#5B6070]">
                <EyeOff className="size-3" /> Masqué
              </span>
            )}
            {stops.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-kb-yellow/20 px-2 py-0.5 text-[10px] font-extrabold text-[#121317]">
                <Navigation className="size-3" /> {stops.map((s) => s.city).join(", ")}
              </span>
            )}
            {layout?.seats?.length ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#EEF0F3] px-2 py-0.5 text-[10px] font-extrabold text-[#5B6070]">
                <Bus className="size-3" /> {layout.name || "Plan"}
              </span>
            ) : null}
          </div>

          <div className="mt-3 flex items-center gap-3">
            <span className="block h-2 flex-1 overflow-hidden rounded-full bg-[#EEF0F3]">
              <span className="block h-full rounded-full bg-kb-yellow" style={{ width: `${Math.min(100, fill)}%` }} />
            </span>
            <span className="shrink-0 text-xs font-extrabold text-[#121317]">
              {booked}/{c.total_seats} <span className="font-semibold text-[#5B6070]">places</span>
            </span>
          </div>
        </div>
      </div>

          <div className="mt-3 flex items-center gap-2 border-t border-[#EEF0F3] pt-3">
            {isDraft ? (
              <button
                type="button"
                onClick={() => onStatus({ status: "published" })}
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-[10px] bg-kb-yellow px-3 text-xs font-extrabold text-kb-ink"
              >
                <Send className="size-3.5" /> Mettre en vente
              </button>
            ) : (
              <Link
                to="/organizer/passengers"
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-[10px] bg-kb-ink px-3 text-xs font-extrabold text-white"
              >
                <Users className="size-3.5 text-kb-yellow" /> Voyageurs
              </Link>
            )}
            {c.status !== "cancelled" && (
              <button
                type="button"
                onClick={onEdit}
                aria-label="Modifier"
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#F3F4F6] px-3 text-xs font-extrabold text-[#121317]"
              >
                <Pencil className="size-3.5" /> <span className="hidden sm:inline">Modifier</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onCopy(false)}
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-[10px] bg-[#F3F4F6] px-3 text-xs font-extrabold text-[#121317]"
            >
              <Copy className="size-3.5" /> Dupliquer
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label="Plus d'actions"
                className="ml-auto grid size-9 place-items-center rounded-[10px] bg-[#F3F4F6] text-[#121317]"
              >
                <MoreHorizontal className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60 rounded-2xl">
                <DropdownMenuItem onClick={onExport} className="gap-2">
                  <FileText className="size-4" /> Liste des voyageurs (PDF)
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onCopy(true)} className="gap-2">
                  <ArrowLeftRight className="size-4" /> Programmer le retour
                </DropdownMenuItem>
                {c.status === "published" && (
                  <DropdownMenuItem onClick={() => onStatus({ hidden: !c.is_hidden })} className="gap-2">
                    {c.is_hidden ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                    {c.is_hidden ? "Afficher dans l'application" : "Masquer dans l'application"}
                  </DropdownMenuItem>
                )}
                {isPast && (c.status === "published" || c.status === "full") && (
                  <DropdownMenuItem onClick={() => onStatus({ status: "completed" })} className="gap-2">
                    <CalendarCheck className="size-4" /> Marquer comme terminé
                  </DropdownMenuItem>
                )}
                {(c.status !== "cancelled" || !hasActiveBookings) && <DropdownMenuSeparator />}
                {c.status !== "cancelled" && c.status !== "completed" && (
                  <DropdownMenuItem onClick={onCancel} className="gap-2 text-danger focus:bg-danger/10 focus:text-danger">
                    <Ban className="size-4" /> Annuler le départ
                  </DropdownMenuItem>
                )}
                {!hasActiveBookings && (
                  <DropdownMenuItem onClick={onDelete} className="gap-2 text-danger focus:bg-danger/10 focus:text-danger">
                    <Trash2 className="size-4" /> Supprimer
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
    </li>
  );
}

function ConfirmBody({
  mode,
  c,
  booked,
  pending,
  onClose,
  onConfirm,
}: {
  mode: "cancel" | "delete";
  c: Departure;
  booked: number;
  pending: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const cancel = mode === "cancel";
  return (
    <>
      <DialogTitle className="flex items-center gap-2 text-lg font-extrabold">
        <span className="grid size-10 place-items-center rounded-2xl bg-danger/10 text-danger">
          {cancel ? <Ban className="size-5" /> : <Trash2 className="size-5" />}
        </span>
        {cancel ? "Annuler ce départ ?" : "Supprimer ce départ ?"}
      </DialogTitle>
      <DialogDescription className="text-sm text-[#5B6070]">
        {c.from_label.trim()} → {c.to_label.trim()} ·{" "}
        {new Date(c.departure_at).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", ...tz })}
      </DialogDescription>
      {cancel ? (
        <p className="rounded-[14px] bg-[#F3F4F6] p-3 text-xs leading-relaxed text-[#121317]">
          La vente s'arrête et le départ n'apparaît plus dans l'application.
          {booked > 0 && (
            <>
              {" "}
              <strong className="text-danger">
                {booked} place{booked > 1 ? "s" : ""} déjà réservée{booked > 1 ? "s" : ""} :
              </strong>{" "}
              prévenez ces voyageurs et remboursez-les depuis « Réservations ».
            </>
          )}
        </p>
      ) : (
        <p className="flex items-start gap-2 rounded-[14px] bg-[#F3F4F6] p-3 text-xs leading-relaxed text-[#121317]">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-kb-yellow" />
          Le départ est effacé définitivement. Aucune réservation active ne sera touchée.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" disabled={pending} onClick={onClose} className="h-10 rounded-[12px] px-4 text-sm font-bold text-[#5B6070]">
          Retour
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={onConfirm}
          className="h-10 rounded-[12px] bg-danger px-4 text-sm font-extrabold text-white disabled:opacity-60"
        >
          {pending ? "Patientez…" : cancel ? "Annuler le départ" : "Supprimer"}
        </button>
      </div>
    </>
  );
}
