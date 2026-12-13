import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownToLine,
  Check,
  Clock,
  Gift,
  HelpCircle,
  Hourglass,
  Loader2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { requestGainsWithdrawal, type MyGains } from "@/lib/gains.functions";
import { formatPrice } from "@/lib/student-shared";
import { cn } from "@/lib/utils";

const F = (value: number) => `${formatPrice(value)} F`;
const dateFr = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

/** Carte principale de « Mon compte » : solde, progression vers le prochain retrait, bouton Retirer. */
export function GainsCard({ gains, defaultPhone }: { gains: MyGains; defaultPhone: string }) {
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const { step, validityMonths } = gains.settings;
  const perTicket = Math.max(1, gains.settings.perTicket);

  const ticketsPerStep = Math.max(1, Math.round(step / perTicket));
  const withdrawable = Math.floor(gains.available / step) * step;
  const progressInStep = gains.available - withdrawable;
  const ticketsDone = Math.floor(progressInStep / perTicket);
  const ticketsLeft = Math.ceil((step - progressInStep) / perTicket);
  const nextTarget = withdrawable + step;
  const inProgress = gains.withdrawals.find((w) => w.status === "requested");

  return (
    <section className="overflow-hidden rounded-[20px] bg-kb-ink text-white">
      <div className="p-4">
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-xs font-bold text-kb-mute">
            <Gift className="size-4 text-kb-yellow" /> Mes gains King-Bus
          </p>
          <button
            type="button"
            onClick={() => setHelpOpen((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-kb-mute hover:text-white"
            aria-expanded={helpOpen}
          >
            <HelpCircle className="size-3.5" /> Comment ça marche
          </button>
        </div>

        <p className="mt-2 text-[34px] font-extrabold leading-none text-kb-yellow">
          {formatPrice(gains.available)} <span className="text-base font-bold text-white">F</span>
        </p>
        <p className="mt-1 text-[12px] font-semibold text-kb-mute">
          {withdrawable > 0
            ? `Vous pouvez retirer ${F(withdrawable)} dès maintenant.`
            : "Disponibles sur votre compte."}
        </p>

        {/* Progression vers le prochain palier de retrait */}
        <div className="mt-4">
          <div className="flex gap-1.5" aria-hidden>
            {Array.from({ length: ticketsPerStep }).map((_, i) => (
              <span
                key={i}
                className={cn(
                  "h-2.5 flex-1 rounded-full",
                  i < ticketsDone ? "bg-kb-yellow" : "bg-kb-line",
                )}
              />
            ))}
          </div>
          <p className="mt-2 text-[12px] font-semibold text-white">
            {ticketsDone}/{ticketsPerStep} billets ·{" "}
            <span className="text-kb-mute">
              encore {ticketsLeft} billet{ticketsLeft > 1 ? "s" : ""} pour atteindre {F(nextTarget)}
            </span>
          </p>
        </div>

        {gains.pendingTickets > 0 && (
          <p className="mt-3 flex items-start gap-2 rounded-[12px] bg-kb-ink-2 px-3 py-2 text-[12px] font-semibold text-kb-mute">
            <Hourglass className="mt-0.5 size-3.5 shrink-0 text-kb-yellow" />
            <span>
              <span className="text-white">+{F(gains.pendingTickets * perTicket)} à venir</span> :{" "}
              {gains.pendingTickets} billet{gains.pendingTickets > 1 ? "s" : ""} payé
              {gains.pendingTickets > 1 ? "s" : ""}, ajouté{gains.pendingTickets > 1 ? "s" : ""} à
              l'embarquement.
            </span>
          </p>
        )}

        {gains.expiringSoon > 0 && gains.nextExpiry && (
          <p className="mt-2 flex items-start gap-2 rounded-[12px] bg-kb-yellow/15 px-3 py-2 text-[12px] font-semibold text-kb-yellow">
            <Clock className="mt-0.5 size-3.5 shrink-0" />
            {F(gains.expiringSoon)} expirent le {dateFr(gains.nextExpiry)}. Pensez à les retirer.
          </p>
        )}

        {helpOpen && (
          <ul className="mt-3 space-y-1.5 rounded-[12px] bg-kb-ink-2 p-3 text-[12px] font-medium leading-snug text-kb-mute">
            <li>
              • Chaque billet acheté dans l'application avec votre compte vous rapporte{" "}
              <b className="text-white">{F(perTicket)}</b>, le vôtre comme ceux de vos amis.
            </li>
            <li>• Le gain est ajouté quand le voyageur monte dans le car (billet scanné).</li>
            <li>
              • Vous retirez par tranches de <b className="text-white">{F(step)}</b> (
              {ticketsPerStep} billets) : King-Bus vous envoie l'argent sur Wave.
            </li>
            <li>• Chaque gain reste valable {validityMonths} mois.</li>
          </ul>
        )}
      </div>

      <div className="border-t border-kb-line p-3">
        {inProgress ? (
          <p className="flex items-start gap-2 px-1 text-[12px] font-semibold text-kb-mute">
            <Clock className="mt-0.5 size-4 shrink-0 text-kb-yellow" />
            <span>
              <span className="text-white">Retrait de {F(inProgress.amount)} en cours.</span>{" "}
              King-Bus vous l'envoie sur Wave au {inProgress.wavePhone}.
            </span>
          </p>
        ) : (
          <button
            type="button"
            disabled={withdrawable < step}
            onClick={() => setWithdrawOpen(true)}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-kb-yellow text-sm font-extrabold text-kb-ink transition-[filter] hover:brightness-105 disabled:cursor-not-allowed disabled:bg-kb-line disabled:text-kb-mute"
          >
            <ArrowDownToLine className="size-4" />
            {withdrawable >= step ? "Retirer mes gains" : `Retrait possible à partir de ${F(step)}`}
          </button>
        )}
      </div>

      {withdrawOpen && (
        <WithdrawSheet
          step={step}
          withdrawable={withdrawable}
          defaultPhone={defaultPhone}
          onClose={() => setWithdrawOpen(false)}
        />
      )}
    </section>
  );
}

function WithdrawSheet({
  step,
  withdrawable,
  defaultPhone,
  onClose,
}: {
  step: number;
  withdrawable: number;
  defaultPhone: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const amounts = useMemo(() => {
    const list: number[] = [];
    for (let a = step; a <= withdrawable && list.length < 8; a += step) list.push(a);
    if (list[list.length - 1] !== withdrawable) list.push(withdrawable);
    return list;
  }, [step, withdrawable]);
  const [amount, setAmount] = useState(withdrawable);
  const [phone, setPhone] = useState(defaultPhone);

  const submit = useMutation({
    mutationFn: () => requestGainsWithdrawal({ data: { amount, wavePhone: phone } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["gains"] });
      toast.success("Demande envoyée", {
        description: `King-Bus vous envoie ${F(amount)} sur Wave.`,
      });
      onClose();
    },
    onError: (error) =>
      toast.error("Retrait impossible", {
        description: error instanceof Error ? error.message : undefined,
      }),
  });

  // Rendue directement dans <body> : sinon la barre du bas du téléphone passe par-dessus
  // et cache le bouton « Demander ».
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Retirer mes gains"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-card p-5 pb-[max(env(safe-area-inset-bottom),20px)] text-foreground shadow-lifted sm:rounded-3xl sm:pb-5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold tracking-tight">Retirer mes gains</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="grid size-9 place-items-center rounded-xl border border-border/70 hover:bg-accent"
          >
            <X className="size-4" />
          </button>
        </div>

        <p className="mt-4 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
          Montant
        </p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {amounts.map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => setAmount(a)}
              className={cn(
                "h-11 rounded-[12px] border text-sm font-extrabold transition-colors",
                amount === a
                  ? "border-kb-ink bg-kb-ink text-kb-yellow"
                  : "border-border hover:border-kb-ink/50",
              )}
            >
              {F(a)}
            </button>
          ))}
        </div>

        <label className="mt-4 block">
          <span className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
            Numéro Wave
          </span>
          <input
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="77 123 45 67"
            className="mt-1.5 w-full rounded-2xl border border-border bg-background px-4 py-3 text-sm font-semibold outline-none focus:border-kb-ink"
          />
        </label>
        <p className="mt-2 text-[12px] text-muted-foreground">
          King-Bus vous envoie {F(amount)} sur ce numéro Wave. Vous recevrez l'argent dès que la
          demande est traitée.
        </p>

        <button
          type="button"
          disabled={submit.isPending || phone.trim().length < 9}
          onClick={() => submit.mutate()}
          className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-kb-yellow text-sm font-extrabold text-kb-ink transition-[filter] hover:brightness-105 disabled:opacity-60"
        >
          {submit.isPending ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Check className="size-4" />
          )}
          Demander {F(amount)}
        </button>
      </div>
    </div>,
    document.body,
  );
}

const withdrawalLabel = {
  requested: { text: "En cours", cls: "bg-amber-100 text-amber-800" },
  paid: { text: "Envoyé", cls: "bg-emerald-100 text-emerald-800" },
  rejected: { text: "Refusé", cls: "bg-red-100 text-red-700" },
} as const;

/** Historique : gains reçus et retraits, du plus récent au plus ancien. */
export function GainsHistory({ gains }: { gains: MyGains }) {
  const [showAll, setShowAll] = useState(false);
  const items = useMemo(
    () =>
      [
        ...gains.gains.map((g) => ({
          key: `g-${g.id}`,
          date: g.earnedAt,
          title: g.route ?? "Billet embarqué",
          detail: g.reference ? `Billet ${g.reference}` : "Billet embarqué",
          amount: `+${F(g.amount)}`,
          badge: null as null | { text: string; cls: string },
          positive: true,
          struck: false,
        })),
        ...gains.withdrawals.map((w) => ({
          key: `w-${w.id}`,
          date: w.requestedAt,
          title: "Retrait Wave",
          detail:
            w.status === "rejected" && w.note ? `Refusé : ${w.note}` : `Vers le ${w.wavePhone}`,
          amount: w.status === "rejected" ? F(w.amount) : `−${F(w.amount)}`,
          badge: withdrawalLabel[w.status],
          positive: false,
          struck: w.status === "rejected",
        })),
      ].sort((a, b) => b.date.localeCompare(a.date)),
    [gains],
  );

  if (items.length === 0) {
    return (
      <p className="px-3.5 py-5 text-center text-[13px] font-medium text-muted-foreground">
        Vos gains apparaîtront ici après votre premier voyage.
      </p>
    );
  }

  const visible = showAll ? items : items.slice(0, 5);
  return (
    <>
      <ul className="divide-y divide-border">
        {visible.map((item) => (
          <li key={item.key} className="flex items-center gap-3 px-3.5 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-bold">{item.title}</p>
              <p className="truncate text-[11px] font-medium text-muted-foreground">
                {dateFr(item.date)} · {item.detail}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <span
                className={cn(
                  "text-[13px] font-extrabold",
                  item.positive ? "text-emerald-700" : "text-foreground",
                  item.struck && "text-muted-foreground line-through",
                )}
              >
                {item.amount}
              </span>
              {item.badge && (
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[10px] font-extrabold",
                    item.badge.cls,
                  )}
                >
                  {item.badge.text}
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
      {items.length > 5 && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="w-full border-t border-border py-2.5 text-[12px] font-extrabold text-[#8A6400] hover:bg-[#F3F4F6]"
        >
          {showAll ? "Voir moins" : `Voir tout (${items.length})`}
        </button>
      )}
    </>
  );
}
