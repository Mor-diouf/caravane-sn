import type { ReactNode } from "react";
import {
  ArrowLeftRight,
  BookmarkPlus,
  Bus,
  CalendarPlus,
  CheckCircle2,
  Edit3,
  MapPin,
  Monitor,
  Plug,
  Plus,
  Snowflake,
  Trash2,
  Wifi,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { ChoicePicker } from "@/components/ChoicePicker";
import type { IntermediateStop } from "@/lib/student-shared";
import type { BusLayout } from "@/features/bus-configurator/types";
import type { SavedBusTemplate } from "@/features/bus-configurator/types";
import { BUS_PRESETS } from "@/features/bus-configurator/presets";

export type DepartureStatus = "draft" | "pending" | "published" | "full" | "completed" | "cancelled";

export type DepartureFormState = {
  id: string | undefined;
  from_label: string;
  to_label: string;
  departure_at: string;
  pickup: string;
  dropoff: string;
  price_fcfa: string;
  total_seats: string;
  amenities: string[];
  about: string;
  payment_link: string;
  status: DepartureStatus;
  stops: IntermediateStop[];
  layout: BusLayout | undefined;
  /** Autres dates du même départ (création uniquement). */
  extra_dates: string[];
};

export const emptyDepartureForm: DepartureFormState = {
  id: undefined,
  from_label: "",
  to_label: "",
  departure_at: "",
  pickup: "",
  dropoff: "",
  price_fcfa: "",
  total_seats: "",
  amenities: [],
  about: "",
  payment_link: "",
  status: "draft",
  stops: [],
  layout: undefined,
  extra_dates: [],
};

export type KnownRoute = { from: string; to: string; pickup: string; dropoff: string; price: number };

const AMENITIES = {
  ac: { icon: Snowflake, label: "Climatisation" },
  wifi: { icon: Wifi, label: "Wi-Fi" },
  usb: { icon: Plug, label: "Prises USB" },
  video: { icon: Monitor, label: "Vidéo" },
} as const;

const STOP_SUGGESTIONS = [
  { city: "Fatick", pickup: "Rond-point Fatick / Station" },
  { city: "Kaolack", pickup: "Garage Nioro / Station Total" },
  { city: "Mbour", pickup: "Croisement Saly / Mbour" },
];

export const fieldCls =
  "h-11 w-full rounded-[12px] border border-[#E3E5EA] bg-white px-3 text-sm font-semibold text-[#121317] outline-none placeholder:font-medium placeholder:text-[#9BA0AC] focus:border-kb-ink";
const labelCls = "mb-1.5 block text-xs font-bold text-[#5B6070]";

function Section({ n, title, hint, children, aside }: { n: number; title: string; hint?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="rounded-[20px] bg-white p-4 shadow-[0_1px_3px_rgba(14,15,19,0.06)] sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-3">
          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-kb-ink text-xs font-black text-kb-yellow">{n}</span>
          <div>
            <h3 className="text-sm font-extrabold text-[#121317]">{title}</h3>
            {hint && <p className="mt-0.5 text-xs text-[#5B6070]">{hint}</p>}
          </div>
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

function presetLayout(id: string): BusLayout | null {
  const found = BUS_PRESETS.find((p) => p.id === id);
  if (!found) return null;
  return {
    id: "layout_" + Date.now(),
    name: found.name,
    type: found.id === "hiace-15" ? "minibus" : found.id === "tata-vip-50" ? "standard" : "custom",
    capacity: found.seats.length,
    width: found.width,
    height: found.height,
    seats: found.seats.map((s, idx) => ({ ...s, id: "seat_" + idx, number: s.number ?? idx + 1 })),
    doors: found.doors.map((d, idx) => ({ ...d, id: "door_" + idx })),
    driverArea: { ...found.driverArea },
    showGrid: true,
    snapToGrid: true,
    gridSize: 15,
  };
}

/** Ajoute 7 jours à une date « AAAA-MM-JJTHH:MM » (heure locale du champ). */
function plusWeek(value: string) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  d.setDate(d.getDate() + 7);
  const pad = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function DepartureForm({
  form,
  setForm,
  knownRoutes,
  savedTemplates,
  hasBookings,
  onOpenStudio,
  onSaveModel,
}: {
  form: DepartureFormState;
  setForm: (fn: (f: DepartureFormState) => DepartureFormState) => void;
  knownRoutes: KnownRoute[];
  savedTemplates: SavedBusTemplate[];
  hasBookings: boolean;
  onOpenStudio: () => void;
  onSaveModel: () => void;
}) {
  const set = <K extends keyof DepartureFormState>(key: K, value: DepartureFormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const updateStop = (id: string, patch: Partial<IntermediateStop>) =>
    setForm((f) => ({ ...f, stops: f.stops.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));
  const isNew = !form.id;
  const seatsFromPlan = form.layout?.seats?.length ?? 0;

  const applyTemplate = (value: string) => {
    if (!value) return;
    if (value.startsWith("custom:")) {
      const t = savedTemplates.find((x) => x.id === value.slice(7));
      if (!t) return;
      setForm((f) => ({ ...f, layout: t.layout, total_seats: String(t.capacity) }));
      toast.success(`Modèle « ${t.name} » appliqué (${t.capacity} places)`);
      return;
    }
    const layout = presetLayout(value);
    if (!layout) return;
    setForm((f) => ({ ...f, layout, total_seats: String(layout.seats.length) }));
    toast.success(`Modèle « ${layout.name} » appliqué (${layout.seats.length} places)`);
  };

  return (
    <div className="space-y-4">
      <Section n={1} title="Trajet">
        {isNew && knownRoutes.length > 0 && (
          <div className="mb-4 flex flex-wrap gap-2">
            {knownRoutes.map((r) => (
              <button
                key={`${r.from}-${r.to}`}
                type="button"
                onClick={() =>
                  setForm((f) => ({
                    ...f,
                    from_label: r.from,
                    to_label: r.to,
                    pickup: f.pickup || r.pickup,
                    dropoff: f.dropoff || r.dropoff,
                    price_fcfa: f.price_fcfa || String(r.price),
                  }))
                }
                className={cn(
                  "rounded-full border px-3 py-1.5 text-xs font-extrabold transition-colors",
                  form.from_label === r.from && form.to_label === r.to
                    ? "border-kb-ink bg-kb-ink text-kb-yellow"
                    : "border-[#E3E5EA] bg-white text-[#121317] hover:border-kb-ink",
                )}
              >
                {r.from} → {r.to}
              </button>
            ))}
          </div>
        )}
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2">
          <label className="block">
            <span className={labelCls}>Ville de départ</span>
            <input value={form.from_label} onChange={(e) => set("from_label", e.target.value)} placeholder="Dakar" className={fieldCls} />
          </label>
          <button
            type="button"
            aria-label="Inverser départ et arrivée"
            title="Inverser"
            onClick={() =>
              setForm((f) => ({ ...f, from_label: f.to_label, to_label: f.from_label, pickup: f.dropoff, dropoff: f.pickup }))
            }
            className="mb-0.5 grid size-10 place-items-center rounded-full bg-[#F3F4F6] text-[#121317] hover:bg-kb-yellow"
          >
            <ArrowLeftRight className="size-4" />
          </button>
          <label className="block">
            <span className={labelCls}>Ville d'arrivée</span>
            <input value={form.to_label} onChange={(e) => set("to_label", e.target.value)} placeholder="Ziguinchor" className={fieldCls} />
          </label>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block">
            <span className={labelCls}>Lieu de montée</span>
            <input value={form.pickup} onChange={(e) => set("pickup", e.target.value)} placeholder="Gare routière des Baux maraîchers" className={fieldCls} />
          </label>
          <label className="block">
            <span className={labelCls}>Lieu d'arrivée</span>
            <input value={form.dropoff} onChange={(e) => set("dropoff", e.target.value)} placeholder="Gare routière de Ziguinchor" className={fieldCls} />
          </label>
        </div>
      </Section>

      <Section n={2} title="Horaire, prix et places">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="block">
            <span className={labelCls}>Date et heure</span>
            <input type="datetime-local" value={form.departure_at} onChange={(e) => set("departure_at", e.target.value)} className={fieldCls} />
          </label>
          <label className="block">
            <span className={labelCls}>Prix (FCFA)</span>
            <input type="number" inputMode="numeric" min={0} value={form.price_fcfa} onChange={(e) => set("price_fcfa", e.target.value)} placeholder="10000" className={fieldCls} />
          </label>
          <label className="block">
            <span className={labelCls}>Nombre de places</span>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              value={form.total_seats}
              disabled={seatsFromPlan > 0}
              onChange={(e) => set("total_seats", e.target.value)}
              placeholder="50"
              className={cn(fieldCls, seatsFromPlan > 0 && "bg-[#F3F4F6] text-[#5B6070]")}
            />
            {seatsFromPlan > 0 && <span className="mt-1 block text-[11px] text-[#5B6070]">Fixé par le plan du bus.</span>}
          </label>
        </div>

        {isNew && (
          <div className="mt-4 rounded-[14px] bg-[#F3F4F6] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-xs font-extrabold text-[#121317]">
                <CalendarPlus className="size-4" /> Programmer aussi à d'autres dates
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={!form.departure_at}
                  onClick={() => {
                    const last = form.extra_dates.at(-1) || form.departure_at;
                    const next = plusWeek(last);
                    if (next) set("extra_dates", [...form.extra_dates, next]);
                  }}
                  className="rounded-full bg-white px-3 py-1.5 text-[11px] font-extrabold text-[#121317] disabled:opacity-40"
                >
                  + 1 semaine
                </button>
                <button
                  type="button"
                  disabled={!form.departure_at}
                  onClick={() => set("extra_dates", [...form.extra_dates, form.extra_dates.at(-1) || form.departure_at])}
                  className="rounded-full bg-white px-3 py-1.5 text-[11px] font-extrabold text-[#121317] disabled:opacity-40"
                >
                  + Autre date
                </button>
              </div>
            </div>
            {form.extra_dates.length === 0 ? (
              <p className="mt-1.5 text-[11px] text-[#5B6070]">Même trajet, même prix, même bus : un départ est créé pour chaque date.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {form.extra_dates.map((d, i) => (
                  <li key={i} className="flex items-center gap-2">
                    <input
                      type="datetime-local"
                      value={d}
                      onChange={(e) => set("extra_dates", form.extra_dates.map((x, j) => (j === i ? e.target.value : x)))}
                      className={cn(fieldCls, "h-10")}
                    />
                    <button
                      type="button"
                      aria-label="Retirer cette date"
                      onClick={() => set("extra_dates", form.extra_dates.filter((_, j) => j !== i))}
                      className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-white text-[#5B6070]"
                    >
                      <X className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Section>

      <Section
        n={3}
        title="Escales (facultatif)"
        hint="Les voyageurs peuvent monter en route, avec un prix et une heure de passage indiqués sur leur billet."
        aside={
          <button
            type="button"
            onClick={() =>
              set("stops", [
                ...form.stops,
                { id: `stop-${Date.now()}`, city: "", pickup: "", price_fcfa: Number(form.price_fcfa) || 0, time_offset: "" },
              ])
            }
            className="inline-flex items-center gap-1.5 rounded-full bg-[#F3F4F6] px-3 py-1.5 text-xs font-extrabold text-[#121317] hover:bg-kb-yellow"
          >
            <Plus className="size-3.5" /> Ajouter une escale
          </button>
        }
      >
        <div className="flex flex-wrap gap-1.5">
          {STOP_SUGGESTIONS.filter((s) => !form.stops.some((x) => x.city.toLowerCase() === s.city.toLowerCase())).map((s) => (
            <button
              key={s.city}
              type="button"
              onClick={() =>
                set("stops", [
                  ...form.stops,
                  { id: `stop-${Date.now()}-${s.city}`, city: s.city, pickup: s.pickup, price_fcfa: Number(form.price_fcfa) || 0, time_offset: "" },
                ])
              }
              className="rounded-full border border-dashed border-[#C9CDD6] px-2.5 py-1 text-[11px] font-bold text-[#5B6070] hover:border-kb-ink hover:text-[#121317]"
            >
              + {s.city}
            </button>
          ))}
        </div>
        {form.stops.length > 0 && (
          <ul className="mt-3 space-y-3">
            {form.stops.map((stop, i) => (
              <li key={stop.id} className="rounded-[14px] border border-[#E3E5EA] p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-extrabold text-[#121317]">
                    <MapPin className="size-3.5 text-kb-yellow" /> Escale {i + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => set("stops", form.stops.filter((s) => s.id !== stop.id))}
                    className="flex items-center gap-1 text-[11px] font-bold text-danger"
                  >
                    <Trash2 className="size-3" /> Retirer
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                  <input value={stop.city} onChange={(e) => updateStop(stop.id, { city: e.target.value })} placeholder="Ville" className={cn(fieldCls, "h-10")} />
                  <input value={stop.pickup} onChange={(e) => updateStop(stop.id, { pickup: e.target.value })} placeholder="Lieu de montée" className={cn(fieldCls, "h-10 sm:col-span-2")} />
                  <input value={stop.time_offset || ""} onChange={(e) => updateStop(stop.id, { time_offset: e.target.value })} placeholder="Passage ~ 09:30" className={cn(fieldCls, "h-10")} />
                  <label className="sm:col-span-2">
                    <span className="mb-1 block text-[11px] font-bold text-[#5B6070]">Prix depuis cette escale (FCFA)</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={stop.price_fcfa || ""}
                      onChange={(e) => updateStop(stop.id, { price_fcfa: Number(e.target.value) || 0 })}
                      className={cn(fieldCls, "h-10")}
                    />
                  </label>
                  <label className="sm:col-span-2">
                    <span className="mb-1 block text-[11px] font-bold text-[#5B6070]">Lien de paiement (facultatif)</span>
                    <input
                      type="url"
                      value={stop.payment_link || ""}
                      onChange={(e) => updateStop(stop.id, { payment_link: e.target.value })}
                      placeholder="https://pay.wave.com/m/…"
                      className={cn(fieldCls, "h-10")}
                    />
                  </label>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        n={4}
        title="Bus et sièges"
        hint="Avec un plan, les voyageurs choisissent leur siège."
        aside={
          <button
            type="button"
            onClick={onOpenStudio}
            className="inline-flex items-center gap-1.5 rounded-full bg-kb-ink px-3 py-1.5 text-xs font-extrabold text-white"
          >
            <Edit3 className="size-3.5 text-kb-yellow" /> {form.layout ? "Modifier dans le Studio" : "Dessiner dans le Studio"}
          </button>
        }
      >
        <ChoicePicker
          value={null}
          onChange={applyTemplate}
          title="Modèle de bus"
          description="Le plan des sièges est appliqué au départ ; vous pourrez l'ajuster dans le Studio."
          placeholder="Choisir un modèle de bus…"
          searchPlaceholder="Nom du modèle, nombre de places…"
          options={[
            ...savedTemplates.map((t) => ({
              value: `custom:${t.id}`,
              label: t.name,
              hint: `${t.capacity} places`,
              group: "Modèles de la compagnie",
              icon: <Bus className="size-4 text-kb-yellow" />,
            })),
            ...BUS_PRESETS.map((p) => ({
              value: p.id,
              label: p.name,
              hint: `${p.seats.length} places`,
              group: "Modèles standards",
              icon: <Bus className="size-4 text-[#5B6070]" />,
            })),
          ]}
          className="h-12 rounded-[14px]"
        />
        {hasBookings && (
          <p className="mt-2 text-[11px] text-[#5B6070]">
            Des sièges sont déjà réservés : ils resteront à leur place avec le même numéro.
          </p>
        )}
        {form.layout ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[14px] bg-[#F3F4F6] px-3 py-2.5">
            <span className="flex items-center gap-2 text-xs font-extrabold text-[#121317]">
              <CheckCircle2 className="size-4 text-[#16A34A]" />
              {form.layout.name || "Plan personnalisé"} · {seatsFromPlan} places
            </span>
            <span className="flex gap-3">
              <button type="button" onClick={onSaveModel} className="flex items-center gap-1 text-[11px] font-extrabold text-[#121317] underline decoration-kb-yellow decoration-2 underline-offset-2">
                <BookmarkPlus className="size-3.5" /> Enregistrer comme modèle
              </button>
              <button
                type="button"
                onClick={() => setForm((f) => ({ ...f, layout: undefined }))}
                className="text-[11px] font-bold text-[#5B6070] hover:text-danger"
              >
                Retirer le plan
              </button>
            </span>
          </div>
        ) : (
          <p className="mt-3 flex items-center gap-2 text-xs text-[#5B6070]">
            <Bus className="size-4" /> Sans plan : les places sont vendues sans choix de siège.
          </p>
        )}
      </Section>

      <Section n={5} title="Confort et informations">
        <div className="flex flex-wrap gap-2">
          {(Object.keys(AMENITIES) as Array<keyof typeof AMENITIES>).map((key) => {
            const { icon: Icon, label } = AMENITIES[key];
            const active = form.amenities.includes(key);
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => set("amenities", active ? form.amenities.filter((a) => a !== key) : [...form.amenities, key])}
                className={cn(
                  "flex items-center gap-2 rounded-full border px-3 py-2 text-xs font-extrabold transition-colors",
                  active ? "border-kb-ink bg-kb-ink text-kb-yellow" : "border-[#E3E5EA] bg-white text-[#5B6070]",
                )}
              >
                <Icon className="size-4" /> {label}
              </button>
            );
          })}
        </div>
        <label className="mt-4 block">
          <span className={labelCls}>Message aux voyageurs</span>
          <textarea
            rows={3}
            value={form.about}
            onChange={(e) => set("about", e.target.value)}
            placeholder="Présentez-vous 30 min avant le départ. Pause repas à Kaolack."
            className="w-full rounded-[12px] border border-[#E3E5EA] bg-white p-3 text-sm text-[#121317] outline-none focus:border-kb-ink"
          />
        </label>
        <label className="mt-3 block">
          <span className={labelCls}>Lien de paiement Wave ou Orange Money (facultatif)</span>
          <input type="url" value={form.payment_link} onChange={(e) => set("payment_link", e.target.value)} placeholder="https://pay.wave.com/m/…" className={fieldCls} />
        </label>
      </Section>
    </div>
  );
}
