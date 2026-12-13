import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Clock, Copy, Gift, Loader2, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import { EmptyState, KpiCard, PageHeader, Panel } from "@/components/organizer/ui";
import { orgGainWithdrawalsQuery } from "@/lib/dash-queries";
import { dateTimeFr } from "@/lib/dash-shared";
import { organizerProcessGainWithdrawal, type WithdrawalRequestRow } from "@/lib/gains.functions";
import { fcfa } from "@/lib/organizer";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/organizer/gains")({
  head: () => ({ meta: [{ title: "Gains voyageurs — Espace King-Bus" }] }),
  component: GainsPage,
});

const statusStyle = {
  requested: { label: "À payer", cls: "bg-kb-yellow/25 text-[#8A6500]" },
  paid: { label: "Envoyé", cls: "bg-[#16A34A]/10 text-[#16A34A]" },
  rejected: { label: "Refusé", cls: "bg-danger/10 text-danger" },
} as const;

function GainsPage() {
  const { data, isLoading, error } = useQuery({
    ...orgGainWithdrawalsQuery(),
    refetchInterval: 30_000,
  });
  const [tab, setTab] = useState<"requested" | "done">("requested");
  const [rejecting, setRejecting] = useState<WithdrawalRequestRow | null>(null);
  const list = data?.list ?? [];
  const shown = list.filter((r) =>
    tab === "requested" ? r.status === "requested" : r.status !== "requested",
  );
  const s = data?.settings;

  return (
    <>
      <PageHeader
        title="Gains voyageurs"
        subtitle={
          s
            ? `Chaque billet acheté dans l'application rapporte ${fcfa(s.perTicket)} au client à l'embarquement. Il retire par tranches de ${fcfa(s.step)} : envoyez-lui l'argent sur Wave, puis marquez la demande « Envoyé ».`
            : "Demandes de retrait des voyageurs, à payer sur Wave."
        }
      />

      {error && (
        <p className="mb-4 rounded-[16px] bg-danger/10 px-4 py-3 text-sm font-semibold text-danger">
          Impossible de charger les demandes : {(error as Error).message}
        </p>
      )}

      <div className="grid grid-cols-2 gap-2 sm:gap-4 xl:grid-cols-3">
        <KpiCard
          title="À payer"
          value={isLoading ? "…" : fcfa(data?.totals.requestedAmount ?? 0)}
          secondary={`${data?.totals.requestedCount ?? 0} demande${(data?.totals.requestedCount ?? 0) > 1 ? "s" : ""}`}
          icon={Clock}
          accent="warning"
        />
        <KpiCard
          title="Envoyé ce mois-ci"
          value={isLoading ? "…" : fcfa(data?.totals.paidThisMonth ?? 0)}
          icon={Wallet}
        />
        <KpiCard
          title="Envoyé depuis le début"
          value={isLoading ? "…" : fcfa(data?.totals.paidTotal ?? 0)}
          icon={Gift}
          accent="mint"
        />
      </div>

      <Panel
        className="mt-4"
        bodyClassName="p-0"
        title="Demandes de retrait"
        actions={
          <div className="grid grid-cols-2 gap-1 rounded-[12px] bg-[#F3F4F6] p-1">
            {(
              [
                ["requested", `À payer (${data?.totals.requestedCount ?? 0})`],
                ["done", "Traitées"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setTab(value)}
                className={cn(
                  "rounded-[9px] px-3 py-1.5 text-xs font-extrabold",
                  tab === value ? "bg-white text-[#121317] shadow-sm" : "text-[#5B6070]",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        }
      >
        {isLoading ? (
          <div className="grid place-items-center py-14">
            <Loader2 className="size-5 animate-spin text-[#5B6070]" />
          </div>
        ) : shown.length === 0 ? (
          <EmptyState
            icon={Gift}
            message={
              tab === "requested"
                ? "Aucune demande à payer pour le moment."
                : "Aucune demande traitée."
            }
          />
        ) : (
          <ul className="divide-y divide-[#EEF0F3]">
            {shown.map((r) => (
              <WithdrawalRow key={r.id} row={r} onReject={() => setRejecting(r)} />
            ))}
          </ul>
        )}
      </Panel>

      {rejecting && <RejectDialog row={rejecting} onClose={() => setRejecting(null)} />}
    </>
  );
}

function useProcess() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; action: "paid" | "rejected"; note?: string }) =>
      organizerProcessGainWithdrawal({ data: input }),
    onSuccess: async (_res, input) => {
      await queryClient.invalidateQueries({ queryKey: ["organizer", "gains"] });
      toast.success(input.action === "paid" ? "Retrait marqué « Envoyé »" : "Demande refusée", {
        description:
          input.action === "rejected" ? "Le montant est rendu au solde du client." : undefined,
      });
    },
    onError: (error) =>
      toast.error("Action impossible", {
        description: error instanceof Error ? error.message : undefined,
      }),
  });
}

function WithdrawalRow({ row, onReject }: { row: WithdrawalRequestRow; onReject: () => void }) {
  const process = useProcess();
  const [confirming, setConfirming] = useState(false);
  const st = statusStyle[row.status];
  const contact = [row.customerPhone, row.customerEmail].filter(Boolean).join(" · ");

  return (
    <li className="px-4 py-4 sm:px-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words text-[15px] font-extrabold leading-snug text-[#121317]">
            {row.customer}
          </p>
          {contact && <p className="mt-0.5 break-all text-xs text-[#5B6070]">{contact}</p>}
        </div>
        <div className="shrink-0 text-right">
          <p className="text-lg font-black leading-none text-[#121317]">{fcfa(row.amount)}</p>
          <span
            className={cn(
              "mt-1.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-extrabold",
              st.cls,
            )}
          >
            {st.label}
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={() => {
          void navigator.clipboard?.writeText(row.wavePhone.replace(/\s/g, ""));
          toast.success("Numéro Wave copié");
        }}
        className="mt-3 flex w-full items-center justify-between gap-3 rounded-[12px] bg-[#F3F4F6] px-3 py-2.5 text-left sm:w-auto sm:min-w-[260px]"
        title="Copier le numéro Wave"
      >
        <span className="min-w-0">
          <span className="block text-[10px] font-bold uppercase tracking-wide text-[#5B6070]">
            Envoyer sur Wave
          </span>
          <span className="block font-mono text-sm font-extrabold text-[#121317]">
            {row.wavePhone}
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold text-[#5B6070]">
          <Copy className="size-3.5" /> Copier
        </span>
      </button>

      <p className="mt-2 text-xs text-[#5B6070]">
        Demandé le {dateTimeFr(row.requestedAt)}
        {row.processedAt &&
          ` · traité le ${dateTimeFr(row.processedAt)}${row.processedBy ? ` par ${row.processedBy}` : ""}`}
      </p>
      {row.note && <p className="mt-1 text-xs font-semibold text-[#5B6070]">Note : {row.note}</p>}

      {row.status === "requested" &&
        (confirming ? (
          <div className="mt-3 rounded-[12px] border border-kb-yellow bg-kb-yellow/10 p-3">
            <p className="text-xs font-bold text-[#121317]">
              Avez-vous bien envoyé {fcfa(row.amount)} sur le Wave {row.wavePhone} ?
            </p>
            <div className="mt-2.5 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="h-10 flex-1 rounded-[12px] border border-[#E5E7EB] bg-white text-xs font-extrabold text-[#5B6070]"
              >
                Pas encore
              </button>
              <button
                type="button"
                disabled={process.isPending}
                onClick={() => process.mutate({ id: row.id, action: "paid" })}
                className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-[12px] bg-kb-yellow text-xs font-extrabold text-kb-ink"
              >
                {process.isPending ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Check className="size-3.5" />
                )}
                Oui, c'est envoyé
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={process.isPending}
              onClick={onReject}
              className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-[12px] border border-[#E5E7EB] px-3 text-xs font-extrabold text-[#5B6070] hover:bg-[#F3F4F6] sm:flex-none"
            >
              <X className="size-3.5" /> Refuser
            </button>
            <button
              type="button"
              disabled={process.isPending}
              onClick={() => setConfirming(true)}
              className="inline-flex h-10 flex-[2] items-center justify-center gap-1.5 rounded-[12px] bg-kb-yellow px-4 text-xs font-extrabold text-kb-ink sm:flex-none"
            >
              <Check className="size-3.5" /> Envoyé sur Wave
            </button>
          </div>
        ))}
    </li>
  );
}

function RejectDialog({ row, onClose }: { row: WithdrawalRequestRow; onClose: () => void }) {
  const process = useProcess();
  const [note, setNote] = useState("");
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4">
      <div className="w-full max-w-md rounded-t-3xl bg-white p-5 sm:rounded-3xl">
        <h2 className="text-base font-extrabold text-[#121317]">
          Refuser la demande de {row.customer}
        </h2>
        <p className="mt-1 text-sm text-[#5B6070]">
          Les {fcfa(row.amount)} sont rendus au solde du client. Indiquez-lui la raison, il la verra
          dans son compte.
        </p>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ex : numéro Wave introuvable"
          className="mt-4 h-11 w-full rounded-[12px] border border-[#E5E7EB] px-3 text-sm outline-none focus:border-kb-ink"
        />
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-[12px] border border-[#E5E7EB] px-4 text-xs font-extrabold"
          >
            Annuler
          </button>
          <button
            type="button"
            disabled={!note.trim() || process.isPending}
            onClick={() =>
              process.mutate(
                { id: row.id, action: "rejected", note: note.trim() },
                { onSuccess: onClose },
              )
            }
            className="h-10 rounded-[12px] bg-danger px-4 text-xs font-extrabold text-white disabled:opacity-50"
          >
            Refuser
          </button>
        </div>
      </div>
    </div>
  );
}
