import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import type { ComponentType, ReactNode } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Bus,
  CalendarClock,
  CheckCircle2,
  Clock,
  Plus,
  QrCode,
  RefreshCw,
  Users,
  Wallet,
} from "lucide-react";
import { EmptyState, Panel } from "@/components/organizer/ui";
import { PaymentMark } from "@/components/PaymentMark";
import { accessQuery, orgTodayQuery } from "@/lib/dash-queries";
import type { TodayDeparture, TodayPending } from "@/lib/organizer-today.functions";
import { can } from "@/lib/staff-roles";
import { fcfa } from "@/lib/organizer";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/organizer/dashboard")({
  head: () => ({ meta: [{ title: "Aujourd'hui — Espace King-Bus" }] }),
  component: TodayPage,
});

const HOLD_MS = 4 * 3600_000;

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Dakar" });
const dayLabel = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Dakar" });
const ago = (iso: string) => {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `il y a ${h} h` : `il y a ${Math.floor(h / 24)} j`;
};
const pct = (part: number, total: number) => (total ? Math.round((part / total) * 100) : 0);

function Bar({ value, tone = "yellow" }: { value: number; tone?: "yellow" | "green" }) {
  return (
    <span className="block h-2 w-full overflow-hidden rounded-full bg-[#EEF0F3]">
      <span
        className={cn("block h-full rounded-full transition-[width] duration-700", tone === "yellow" ? "bg-kb-yellow" : "bg-[#16A34A]")}
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </span>
  );
}

function Stat({ icon: Icon, label, value, hint }: { icon: ComponentType<{ className?: string }>; label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="min-w-0 rounded-[18px] bg-white/[0.06] p-3 sm:p-4">
      <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-white/50">
        <Icon className="size-3.5 text-kb-yellow" />
        {label}
      </p>
      <p className="mt-2 truncate text-xl font-black text-white sm:text-2xl">{value}</p>
      {hint && <p className="mt-0.5 truncate text-xs font-semibold text-white/50">{hint}</p>}
    </div>
  );
}

function DepartureCard({ d, canScan, seesMoney }: { d: TodayDeparture; canScan: boolean; seesMoney: boolean }) {
  const fill = pct(d.booked, d.capacity);
  const gone = new Date(d.departureAt).getTime() < Date.now();
  return (
    <article className="rounded-[20px] bg-white p-5 shadow-[0_1px_3px_rgba(14,15,19,0.06)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-brand text-3xl font-black leading-none text-[#121317]">{time(d.departureAt)}</p>
          <p className="mt-2 truncate text-sm font-extrabold text-[#121317]">
            {d.from} <span className="text-kb-yellow">→</span> {d.to}
          </p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full px-2.5 py-1 text-[11px] font-extrabold",
            gone ? "bg-[#EEF0F3] text-[#5B6070]" : fill >= 100 ? "bg-kb-ink text-kb-yellow" : "bg-kb-yellow text-kb-ink",
          )}
        >
          {gone ? "Parti" : fill >= 100 ? "Complet" : `${d.capacity - d.booked} places libres`}
        </span>
      </div>

      <div className="mt-5 space-y-4">
        <div>
          <div className="mb-1.5 flex items-baseline justify-between text-xs font-bold text-[#5B6070]">
            <span>Remplissage</span>
            <span className="text-[#121317]">
              {d.booked}/{d.capacity} · {fill}%
            </span>
          </div>
          <Bar value={fill} />
          <p className="mt-1.5 text-[11px] font-semibold text-[#5B6070]">
            {d.confirmedSeats} payée{d.confirmedSeats > 1 ? "s" : ""}
            {d.pendingSeats > 0 && ` · ${d.pendingSeats} en attente de paiement`}
          </p>
        </div>
        <div>
          <div className="mb-1.5 flex items-baseline justify-between text-xs font-bold text-[#5B6070]">
            <span>Embarquement</span>
            <span className="text-[#121317]">
              {d.boarded}/{d.tickets} à bord
            </span>
          </div>
          <Bar value={pct(d.boarded, d.tickets)} tone="green" />
        </div>
      </div>

      <div className="mt-5 flex items-center gap-2">
        {canScan && (
          <Link
            to="/organizer/scanner"
            className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-[12px] bg-kb-ink text-xs font-extrabold text-white"
          >
            <QrCode className="size-4 text-kb-yellow" /> Scanner
          </Link>
        )}
        <Link
          to="/organizer/passengers"
          className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-[12px] bg-[#F3F4F6] text-xs font-extrabold text-[#121317]"
        >
          <Users className="size-4" /> Voyageurs
        </Link>
        {seesMoney && (
          <span className="hidden shrink-0 text-right text-xs font-extrabold text-[#121317] sm:block">{fcfa(d.revenue)}</span>
        )}
      </div>
    </article>
  );
}

function PendingRow({ p }: { p: TodayPending }) {
  const late = Date.now() - new Date(p.createdAt).getTime() > HOLD_MS;
  const method = p.method === "wave" || p.method === "orange" || p.method === "free" ? p.method : null;
  return (
    <li className="flex items-center gap-3 py-3">
      {method ? (
        <PaymentMark method={method} className="size-9" />
      ) : (
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#F3F4F6]">
          <Wallet className="size-4 text-[#5B6070]" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-extrabold text-[#121317]">
          {p.passenger} <span className="font-semibold text-[#5B6070]">· {p.seats} place{p.seats > 1 ? "s" : ""}</span>
        </p>
        <p className="truncate text-xs text-[#5B6070]">
          {p.route} · {dayLabel(p.departureAt)} {time(p.departureAt)}
          {p.externalRef && ` · réf. ${p.externalRef}`}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-sm font-black text-[#121317]">{fcfa(p.amount)}</p>
        <p className={cn("text-[11px] font-bold", late ? "text-danger" : "text-[#5B6070]")}>
          {late ? "Délai dépassé" : ago(p.createdAt)}
        </p>
      </div>
    </li>
  );
}

function TodayPage() {
  const { data: access } = useQuery(accessQuery());
  const { data, isLoading, isFetching, refetch, error } = useQuery(orgTodayQuery());
  const role = access?.staffRole ?? null;
  const canScan = can(role, "scan");
  const canBook = can(role, "bookings");
  const canPlan = can(role, "departures");

  const today = data?.today ?? [];
  const expected = today.reduce((a, d) => a + d.confirmedSeats, 0);
  const tickets = today.reduce((a, d) => a + d.tickets, 0);
  const boarded = today.reduce((a, d) => a + d.boarded, 0);
  const firstName = access?.fullName?.split(" ")[0];
  const dateLabel = new Date().toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Africa/Dakar",
  });

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-[24px] bg-kb-ink p-5 text-white sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-kb-yellow first-letter:uppercase">{dateLabel}</p>
            <h1 className="mt-1 font-brand text-3xl font-black tracking-tight sm:text-4xl">
              {firstName ? `Bonjour ${firstName}` : "Aujourd'hui"}
            </h1>
            <p className="mt-1 text-sm text-white/60">Les départs du jour, les paiements à vérifier et l'embarquement en direct.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => refetch()}
              aria-label="Actualiser"
              className="grid size-10 place-items-center rounded-[12px] bg-white/10 text-white"
            >
              <RefreshCw className={cn("size-4", isFetching && "animate-spin")} />
            </button>
            {canPlan && (
              <Link
                to="/organizer/caravans"
                className="inline-flex h-10 items-center gap-2 rounded-[12px] bg-kb-yellow px-4 text-sm font-extrabold text-kb-ink"
              >
                <Plus className="size-4" /> Nouveau départ
              </Link>
            )}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat icon={Bus} label="Départs" value={isLoading ? "…" : today.length} hint="aujourd'hui" />
          <Stat icon={Users} label="Voyageurs" value={isLoading ? "…" : expected} hint="places payées" />
          <Stat
            icon={CheckCircle2}
            label="À bord"
            value={isLoading ? "…" : `${boarded}/${tickets}`}
            hint={tickets ? `${pct(boarded, tickets)} % embarqués` : "aucun billet"}
          />
          {data?.cash ? (
            <Stat
              icon={Wallet}
              label="Encaissé"
              value={fcfa(data.cash.total)}
              hint={`${data.cash.count} paiement${data.cash.count > 1 ? "s" : ""} aujourd'hui`}
            />
          ) : (
            <Stat icon={Clock} label="À vérifier" value={isLoading ? "…" : (data?.pendingCount ?? 0)} hint="paiements en attente" />
          )}
        </div>
      </section>

      {error && (
        <p className="rounded-[16px] bg-danger/10 px-4 py-3 text-sm font-semibold text-danger">
          Impossible de charger la journée : {(error as Error).message}
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          <section>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-extrabold uppercase tracking-[0.12em] text-[#5B6070]">
              <Bus className="size-4" /> Départs du jour
            </h2>
            {isLoading ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {[0, 1].map((i) => (
                  <div key={i} className="h-64 animate-pulse rounded-[20px] bg-white" />
                ))}
              </div>
            ) : today.length === 0 ? (
              <div className="rounded-[20px] bg-white">
                <EmptyState
                  icon={CalendarClock}
                  message="Aucun départ prévu aujourd'hui."
                  cta={
                    canPlan ? (
                      <Link to="/organizer/caravans" className="text-sm font-extrabold text-[#121317] underline decoration-kb-yellow decoration-2 underline-offset-4">
                        Programmer un départ
                      </Link>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {today.map((d) => (
                  <DepartureCard key={d.id} d={d} canScan={canScan} seesMoney={Boolean(data?.seesMoney)} />
                ))}
              </div>
            )}
          </section>

          <Panel title="Prochains départs" description="Les 7 prochains jours">
            {(data?.upcoming ?? []).length === 0 ? (
              <p className="py-4 text-center text-sm text-[#5B6070]">Aucun départ programmé pour la semaine.</p>
            ) : (
              <ul className="divide-y divide-[#EEF0F3]">
                {data!.upcoming.map((d) => {
                  const fill = pct(d.booked, d.capacity);
                  return (
                    <li key={d.id} className="flex items-center gap-4 py-3">
                      <div className="w-20 shrink-0">
                        <p className="text-xs font-bold capitalize text-[#5B6070]">{dayLabel(d.departureAt)}</p>
                        <p className="text-sm font-black text-[#121317]">{time(d.departureAt)}</p>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-extrabold text-[#121317]">
                          {d.from} <span className="text-kb-yellow">→</span> {d.to}
                        </p>
                        <div className="mt-1.5 flex items-center gap-2">
                          <Bar value={fill} />
                          <span className="shrink-0 text-[11px] font-bold text-[#5B6070]">
                            {d.booked}/{d.capacity}
                          </span>
                        </div>
                      </div>
                      {d.status === "draft" && (
                        <span className="shrink-0 rounded-full bg-[#EEF0F3] px-2 py-0.5 text-[10px] font-extrabold text-[#5B6070]">
                          Brouillon
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel
            title={
              <span className="flex items-center gap-2">
                Paiements à vérifier
                {(data?.pendingCount ?? 0) > 0 && (
                  <span className="grid h-5 min-w-5 place-items-center rounded-full bg-kb-yellow px-1.5 text-[10px] font-extrabold text-kb-ink">
                    {data!.pendingCount}
                  </span>
                )}
              </span>
            }
            description="Réservations payées par Wave ou Orange Money, en attente de validation"
            bodyClassName="px-5 py-1"
          >
            {(data?.pending ?? []).length === 0 ? (
              <p className="flex items-center justify-center gap-2 py-6 text-sm font-semibold text-[#5B6070]">
                <CheckCircle2 className="size-4 text-[#16A34A]" /> Tout est à jour.
              </p>
            ) : (
              <>
                <ul className="divide-y divide-[#EEF0F3]">
                  {data!.pending.map((p) => (
                    <PendingRow key={p.id} p={p} />
                  ))}
                </ul>
                {canBook && (
                  <Link
                    to="/organizer/bookings"
                    className="mb-4 mt-1 flex h-11 items-center justify-center gap-2 rounded-[12px] bg-kb-yellow text-sm font-extrabold text-kb-ink"
                  >
                    Valider les paiements <ArrowRight className="size-4" />
                  </Link>
                )}
              </>
            )}
          </Panel>

          {data?.cash && (
            <Panel title="Caisse du jour" description="Paiements confirmés aujourd'hui">
              <p className="font-brand text-3xl font-black text-[#121317]">{fcfa(data.cash.total)}</p>
              <dl className="mt-4 space-y-2 text-sm">
                {(
                  [
                    ["Wave", data.cash.wave],
                    ["Orange Money", data.cash.orange],
                    ["Autres", data.cash.other],
                  ] as const
                ).map(([label, value]) => (
                  <div key={label} className="flex justify-between">
                    <dt className="font-semibold text-[#5B6070]">{label}</dt>
                    <dd className="font-extrabold text-[#121317]">{fcfa(value)}</dd>
                  </div>
                ))}
              </dl>
              <Link
                to="/organizer/payments"
                className="mt-4 inline-flex items-center gap-1 text-xs font-extrabold text-[#121317] underline decoration-kb-yellow decoration-2 underline-offset-4"
              >
                Voir la caisse <ArrowRight className="size-3" />
              </Link>
            </Panel>
          )}

          {!canBook && (data?.pendingCount ?? 0) > 0 && (
            <p className="flex items-start gap-2 rounded-[16px] bg-white px-4 py-3 text-xs font-semibold text-[#5B6070]">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-kb-yellow" />
              La validation des paiements est faite par la direction ou le chef d'agence.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
