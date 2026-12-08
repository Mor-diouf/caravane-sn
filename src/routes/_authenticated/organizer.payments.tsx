import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Banknote, CalendarDays, Clock, Undo2, Wallet } from "lucide-react";
import { EmptyState, KpiCard, PageHeader, Panel } from "@/components/organizer/ui";
import { PaymentMark } from "@/components/PaymentMark";
import { orgPaymentsQuery } from "@/lib/dash-queries";
import { dateTimeFr, methodLabels } from "@/lib/dash-shared";
import { fcfa } from "@/lib/organizer";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/organizer/payments")({
  head: () => ({ meta: [{ title: "Caisse & recettes — Espace King-Bus" }] }),
  component: CashPage,
});

const INK = "#2A2D36";
const YELLOW = "#F59E0B";

const dayFr = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
const shortFcfa = (v: number) => (v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)} M` : v >= 1000 ? `${Math.round(v / 1000)} k` : `${v}`);

const statusStyle: Record<string, { label: string; cls: string }> = {
  paid: { label: "Payé", cls: "bg-[#16A34A]/10 text-[#16A34A]" },
  pending: { label: "En attente", cls: "bg-kb-yellow/25 text-[#8A6500]" },
  failed: { label: "Échoué", cls: "bg-danger/10 text-danger" },
  refunded: { label: "Remboursé", cls: "bg-[#EEF0F3] text-[#5B6070]" },
};

function isMethod(m: string): m is "wave" | "orange" | "free" {
  return m === "wave" || m === "orange" || m === "free";
}

function CashPage() {
  const { data, isLoading, error } = useQuery({ ...orgPaymentsQuery(), refetchInterval: 30_000 });
  const totals = data?.totals;
  const methodTotal = (data?.byMethod ?? []).reduce((a, m) => a + m.amount, 0);
  const months = data?.months ?? [];
  const lastIndex = months.length - 1;

  return (
    <>
      <PageHeader
        title="Caisse & recettes"
        subtitle="Tout ce qui a été encaissé par Wave, Orange Money ou au guichet, jour par jour et départ par départ."
      />

      {error && (
        <p className="mb-4 rounded-[16px] bg-danger/10 px-4 py-3 text-sm font-semibold text-danger">
          Impossible de charger la caisse : {(error as Error).message}
        </p>
      )}

      <div className="grid grid-cols-2 gap-2 sm:gap-4 xl:grid-cols-4">
        <KpiCard title="Aujourd'hui" value={isLoading ? "…" : fcfa(totals?.today ?? 0)} icon={Banknote} />
        <KpiCard title="Ce mois-ci" value={isLoading ? "…" : fcfa(totals?.month ?? 0)} icon={CalendarDays} />
        <KpiCard
          title="En attente"
          value={isLoading ? "…" : fcfa(totals?.pending ?? 0)}
          secondary="Paiements à vérifier"
          icon={Clock}
          accent="warning"
        />
        <KpiCard
          title="Remboursé"
          value={isLoading ? "…" : fcfa(totals?.refunded ?? 0)}
          secondary={`${totals?.refundedCount ?? 0} dossier${(totals?.refundedCount ?? 0) > 1 ? "s" : ""}`}
          icon={Undo2}
          accent="info"
        />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Panel
          className="xl:col-span-2"
          title="Recettes par mois"
          description={`6 derniers mois · total encaissé depuis le début : ${fcfa(totals?.total ?? 0)}`}
        >
          <div className="h-64" role="img" aria-label="Recettes encaissées par mois sur les 6 derniers mois">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={months} margin={{ left: -8, right: 8, top: 8 }} barCategoryGap="28%">
                <CartesianGrid stroke="#EEF0F3" vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#5B6070" }} />
                <YAxis
                  tickFormatter={shortFcfa}
                  tickLine={false}
                  axisLine={false}
                  width={48}
                  tick={{ fontSize: 11, fill: "#5B6070" }}
                />
                <Tooltip
                  cursor={{ fill: "#F3F4F6" }}
                  formatter={(v: number) => [fcfa(v), "Encaissé"]}
                  contentStyle={{ borderRadius: 12, border: "none", fontSize: 12, boxShadow: "0 6px 20px rgba(14,15,19,0.12)" }}
                />
                <Bar dataKey="amount" radius={[4, 4, 0, 0]} maxBarSize={48}>
                  {months.map((m, i) => (
                    <Cell key={m.label} fill={i === lastIndex ? YELLOW : INK} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-[11px] font-semibold text-[#5B6070]">
            <span className="mr-1.5 inline-block size-2 rounded-full bg-kb-yellow align-middle" />
            Mois en cours
          </p>
        </Panel>

        <Panel title="Par moyen de paiement" description="Montants encaissés depuis le début">
          {(data?.byMethod ?? []).length === 0 ? (
            <p className="py-6 text-center text-sm text-[#5B6070]">Aucun paiement encaissé.</p>
          ) : (
            <ul className="space-y-4">
              {[...(data?.byMethod ?? [])]
                .sort((a, b) => b.amount - a.amount)
                .map((m) => {
                  const share = methodTotal ? Math.round((m.amount / methodTotal) * 100) : 0;
                  return (
                    <li key={m.method}>
                      <div className="flex items-center gap-3">
                        {isMethod(m.method) ? (
                          <PaymentMark method={m.method} className="size-9" />
                        ) : (
                          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#F3F4F6]">
                            <Wallet className="size-4 text-[#5B6070]" />
                          </span>
                        )}
                        <span className="flex-1 text-sm font-bold text-[#121317]">{methodLabels[m.method] ?? m.method}</span>
                        <span className="text-right">
                          <span className="block text-sm font-black text-[#121317]">{fcfa(m.amount)}</span>
                          <span className="block text-[11px] font-semibold text-[#5B6070]">{share} %</span>
                        </span>
                      </div>
                      <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-[#EEF0F3]">
                        <span className="block h-full rounded-full bg-kb-ink" style={{ width: `${share}%` }} />
                      </span>
                    </li>
                  );
                })}
            </ul>
          )}
        </Panel>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Panel title="Recettes par jour" description="Les 14 derniers jours avec des encaissements" bodyClassName="p-0">
          {(data?.days ?? []).length === 0 ? (
            <EmptyState icon={CalendarDays} message="Aucun encaissement pour le moment." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#EEF0F3] text-left text-[11px] uppercase tracking-wide text-[#5B6070]">
                    <th className="px-4 py-3 font-bold sm:px-5">Jour</th>
                    <th className="px-3 py-3 text-right font-bold">Paiements</th>
                    <th className="hidden px-3 py-3 text-right font-bold sm:table-cell xl:hidden 2xl:table-cell">Wave</th>
                    <th className="hidden px-3 py-3 text-right font-bold sm:table-cell xl:hidden 2xl:table-cell">Orange</th>
                    <th className="px-4 py-3 text-right font-bold sm:px-5">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF0F3]">
                  {data!.days.map((d) => (
                    <tr key={d.date}>
                      <td className="whitespace-nowrap px-4 py-3 font-bold capitalize text-[#121317] sm:px-5">{dayFr(d.date)}</td>
                      <td className="px-3 py-3 text-right text-[#5B6070]">{d.count}</td>
                      <td className="hidden whitespace-nowrap px-3 py-3 text-right text-[#5B6070] sm:table-cell xl:hidden 2xl:table-cell">{fcfa(d.wave)}</td>
                      <td className="hidden whitespace-nowrap px-3 py-3 text-right text-[#5B6070] sm:table-cell xl:hidden 2xl:table-cell">{fcfa(d.orange + d.other)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-black text-[#121317] sm:px-5">{fcfa(d.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title="Recettes par départ" description="Les derniers départs programmés" bodyClassName="p-0">
          {(data?.departures ?? []).length === 0 ? (
            <EmptyState icon={Banknote} message="Aucun départ pour le moment." />
          ) : (
            <ul className="max-h-[420px] divide-y divide-[#EEF0F3] overflow-y-auto">
              {data!.departures.map((d) => (
                <li key={d.id} className="flex items-center gap-3 px-4 py-3 sm:gap-4 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-extrabold text-[#121317]">{d.route}</p>
                    <p className="text-xs text-[#5B6070]">
                      {dateTimeFr(d.departureAt)} · {d.seatsSold}/{d.capacity} places payées
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-black text-[#121317]">{fcfa(d.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="mt-4">
        <Panel title="Derniers paiements" description="Les 40 derniers mouvements" bodyClassName="p-0">
          {(data?.payments ?? []).length === 0 ? (
            <EmptyState icon={Wallet} message="Aucun paiement pour le moment." />
          ) : (
            <>
            <ul className="divide-y divide-[#EEF0F3] md:hidden">
              {data!.payments.map((p) => {
                const st = statusStyle[p.status] ?? statusStyle["pending"]!;
                return (
                  <li key={`m-${p.id}-${p.date}`} className="px-4 py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-extrabold text-[#121317]">{p.passenger}</p>
                        <p className="truncate text-xs text-[#5B6070]">{p.route}</p>
                      </div>
                      <span className="shrink-0 text-sm font-black text-[#121317]">{fcfa(p.amount)}</span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#5B6070]">
                      <span className={cn("rounded-full px-2 py-0.5 font-extrabold", st.cls)}>{st.label}</span>
                      <span>{methodLabels[p.method] ?? p.method}</span>
                      <span>·</span>
                      <span>{dateTimeFr(p.date)}</span>
                      <span className="ml-auto font-mono">{p.reference}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-[#EEF0F3] text-left text-[11px] uppercase tracking-wide text-[#5B6070]">
                    <th className="px-5 py-3 font-bold">Référence</th>
                    <th className="px-3 py-3 font-bold">Voyageur</th>
                    <th className="px-3 py-3 font-bold">Trajet</th>
                    <th className="px-3 py-3 font-bold">Moyen</th>
                    <th className="px-3 py-3 font-bold">Date</th>
                    <th className="px-3 py-3 font-bold">Statut</th>
                    <th className="px-5 py-3 text-right font-bold">Montant</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF0F3]">
                  {data!.payments.map((p) => {
                    const st = statusStyle[p.status] ?? statusStyle["pending"]!;
                    return (
                      <tr key={`${p.id}-${p.date}`}>
                        <td className="px-5 py-3 font-mono text-xs text-[#5B6070]">{p.reference}</td>
                        <td className="px-3 py-3 font-bold text-[#121317]">{p.passenger}</td>
                        <td className="px-3 py-3 text-[#5B6070]">{p.route}</td>
                        <td className="px-3 py-3 text-[#5B6070]">{methodLabels[p.method] ?? p.method}</td>
                        <td className="px-3 py-3 text-[#5B6070]">{dateTimeFr(p.date)}</td>
                        <td className="px-3 py-3">
                          <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-extrabold", st.cls)}>{st.label}</span>
                        </td>
                        <td className="px-5 py-3 text-right font-black text-[#121317]">{fcfa(p.amount)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </>
          )}
        </Panel>
      </div>
    </>
  );
}
