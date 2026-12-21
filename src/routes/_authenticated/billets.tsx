import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  CheckCircle2,
  Download,
  Loader2,
  MessageSquareQuote,
  Phone,
  Share2,
  Star,
  Clock,
} from "lucide-react";
import { QrCode } from "@/components/QrCode";
import { formatPrice, findStopForBoarding } from "@/lib/student-shared";
import { ticketsQuery, profileQuery } from "@/lib/student-queries";
import { submitCaravanReview, cancelBooking } from "@/lib/student.functions";
import { BrandMark } from "@/components/KingBusWordmark";
import { NotificationBell } from "@/components/NotificationBell";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toPng, toBlob } from "html-to-image";
import { toast } from "sonner";
import confetti from "canvas-confetti";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/billets")({
  head: () => ({
    meta: [
      { title: "Mes billets officiels — KING-BUS 2.0" },
      {
        name: "description",
        content:
          "Retrouvez vos billets électroniques King-Bus 2.0 avec QR Code de validation pour l'embarquement Dakar ⇄ Ziguinchor.",
      },
      { property: "og:site_name", content: "KING-BUS 2.0" },
      { property: "og:title", content: "Mes billets — KING-BUS 2.0" },
      {
        property: "og:description",
        content: "Vos billets King-Bus avec QR Code sécurisé prêts pour l'embarquement.",
      },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "https://caravane-sn-indol.vercel.app/images/king-bus/logo.jpg" },
      { property: "og:image:secure_url", content: "https://caravane-sn-indol.vercel.app/images/king-bus/logo.jpg" },
      { property: "og:image:type", content: "image/jpeg" },
      { property: "og:image:width", content: "800" },
      { property: "og:image:height", content: "800" },
      { property: "og:image:alt", content: "Logo Officiel KING-BUS 2.0" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "Mes billets — KING-BUS 2.0" },
      { name: "twitter:image", content: "https://caravane-sn-indol.vercel.app/images/king-bus/logo.jpg" },
    ],
  }),
  component: Billets,
});

const shortDateFmt = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  timeZone: "Africa/Dakar",
});

type ReviewModalState = {
  open: boolean;
  caravanId: string;
  organizerName: string;
  route: string;
  rating: number;
  comment: string;
};

function Billets() {
  const queryClient = useQueryClient();
  const { data: bookings, isLoading, isError } = useQuery(ticketsQuery);
  const { data: profile } = useQuery(profileQuery);
  const submitReviewFn = useServerFn(submitCaravanReview);

  const [reviewModal, setReviewModal] = useState<ReviewModalState>({
    open: false,
    caravanId: "",
    organizerName: "",
    route: "",
    rating: 5,
    comment: "",
  });
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [tab, setTab] = useState<"upcoming" | "past">("upcoming");

  const reviewMutation = useMutation({
    mutationFn: (data: any) => submitReviewFn({ data }),
    onSuccess: () => {
      toast.success("Votre avis a été publié !");
      setReviewModal((prev) => ({ ...prev, open: false }));
      queryClient.invalidateQueries({ queryKey: ["tickets"] });
      // Trigger a mini-confetti for positive review
      if (reviewModal.rating >= 4) {
        confetti({
          particleCount: 50,
          spread: 60,
          origin: { y: 0.8 },
          colors: ["#fbbf24", "#f59e0b", "#10b981"],
          disableForReducedMotion: true,
          zIndex: 100,
        });
      }
    },
    onError: (error) => toast.error("Erreur", { description: error.message }),
  });

  const cancelBookingFn = useServerFn(cancelBooking);
  const cancelMutation = useMutation({
    mutationFn: (id: string) => cancelBookingFn({ data: { bookingId: id } }),
    onSuccess: () => {
      toast.success("Réservation annulée. Les places ont été libérées.");
      queryClient.invalidateQueries({ queryKey: ["tickets"] });
    },
    onError: (err) => toast.error("Erreur", { description: err.message }),
  });

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("payment") === "success") {
      toast.success("Paiement validé avec succès !");
      confetti({
        particleCount: 150,
        spread: 80,
        origin: { y: 0.6 },
        colors: ["#22c55e", "#3b82f6", "#f59e0b"],
      });
      window.history.replaceState({}, "", "/billets");
    }
  }, []);

  const downloadTicket = async (id: string, ref: string) => {
    const el = document.getElementById(`ticket-card-${id}`);
    if (!el) return;
    const toastId = toast.loading("Génération de l'image ultra haute définition...");
    try {
      const dataUrl = await toPng(el, {
        cacheBust: true,
        pixelRatio: 5, // HD export
      });
      toast.dismiss(toastId);
      const a = document.createElement("a");
      a.download = `Billet-KingBus-${ref}.png`;
      a.href = dataUrl;
      a.click();
      toast.success("Billet HD téléchargé avec succès !");
    } catch (err) {
      toast.dismiss(toastId);
      toast.error("Erreur lors du téléchargement de l'image");
    }
  };

  const shareTicket = async (id: string, ref: string, text: string) => {
    const el = document.getElementById(`ticket-card-${id}`);
    if (!el) return;
    const toastId = toast.loading("Préparation du partage HD...");
    try {
      const blob = await toBlob(el, {
        cacheBust: true,
        pixelRatio: 5, // HD export
      });
      toast.dismiss(toastId);
      if (!blob) return;
      const file = new File([blob], `Billet-KingBus-${ref}.png`, { type: "image/png" });
      if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: "Mon Billet King-Bus 2.0",
          text: text,
        });
      } else {
        const dataUrl = await toPng(el, { cacheBust: true, pixelRatio: 5 });
        const a = document.createElement("a");
        a.download = `Billet-KingBus-${ref}.png`;
        a.href = dataUrl;
        a.click();
        window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank");
      }
    } catch (err) {
      toast.dismiss(toastId);
      toast.error("Erreur lors du partage");
    }
  };

  const openReviewDialog = (
    caravanId: string,
    orgName: string,
    routeName: string,
    existingRating?: number,
    existingComment?: string
  ) => {
    setReviewModal({
      open: true,
      caravanId,
      organizerName: orgName,
      route: routeName,
      rating: existingRating || 5,
      comment: existingComment || "",
    });
  };

  type Booking = NonNullable<typeof bookings>[number];

  /** Numéros des sièges du billet (même logique qu'avant, regroupée ici). */
  const seatLabel = (b: Booking) => {
    const c = b.caravan;
    const layoutSeats = c?.layout?.seats && Array.isArray(c.layout.seats) ? c.layout.seats : null;
    const toNumber = (seatId: string) => {
      const seat = layoutSeats?.find((s: any) => s.id === seatId);
      return seat?.number ? seat.number : seatId;
    };
    const selected: string[] = (b as any).selected_seats ?? [];
    if (b.status === "pending" && selected.length > 0) return selected.map(toNumber).join(", ");
    const tickets: any[] = (b as any).tickets ?? [];
    if (tickets.some((t) => t.seat_number)) {
      return tickets.map((t) => (t.seat_number ? toNumber(t.seat_number) : null)).filter(Boolean).join(", ");
    }
    return "—";
  };

  // Un billet passe dans « Passés » 12 h après le départ, ou une fois scanné.
  const now = Date.now();
  const isPast = (b: Booking) =>
    b.ticket?.status === "used" ||
    (!!b.caravan && new Date(b.caravan.departureAt).getTime() + 12 * 3600 * 1000 < now);
  const upcoming = (bookings ?? []).filter((b) => b.caravan && !isPast(b));
  const past = (bookings ?? []).filter((b) => b.caravan && isPast(b));
  const shown = tab === "upcoming" ? upcoming : past;

  return (
    <div className="min-h-screen bg-[#F3F4F6] pb-28">
      {/* En-tête style flyer */}
      <header className="bg-kb-ink px-4 pb-4 pt-5 text-white">
        <div className="mx-auto max-w-3xl space-y-3.5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight">Mes billets</h1>
              <p className="mt-0.5 text-xs font-semibold text-kb-mute">
                Présentez le QR code au contrôleur King-Bus à l'embarquement.
              </p>
            </div>
            <NotificationBell />
          </div>
          <div role="tablist" className="grid grid-cols-2 gap-1.5 rounded-[14px] bg-kb-ink-2 p-1">
            {(
              [
                { id: "upcoming", label: `À venir (${upcoming.length})` },
                { id: "past", label: `Passés (${past.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={cn(
                  "h-[38px] rounded-[10px] text-[13px] font-extrabold transition-colors",
                  tab === t.id ? "bg-kb-yellow text-kb-ink" : "text-kb-mute hover:text-white",
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="mx-auto mt-4 max-w-3xl space-y-6 px-4">
        {isLoading ? (
          <div className="grid place-items-center rounded-[22px] bg-card p-12">
            <Loader2 className="size-6 animate-spin text-kb-ink" />
          </div>
        ) : isError ? (
          <p className="rounded-[22px] border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">
            Vos billets n'ont pas pu être chargés.
          </p>
        ) : shown.length === 0 ? (
          <div className="rounded-[22px] border border-dashed border-border bg-card p-8 text-center">
            <p className="text-sm font-extrabold text-foreground">
              {tab === "upcoming" ? "Aucun billet à venir." : "Aucun voyage passé pour l'instant."}
            </p>
            {tab === "upcoming" && (
              <>
                <p className="mt-1 text-xs text-muted-foreground">Réservez votre trajet Dakar ⇄ Ziguinchor.</p>
                <Link
                  to="/"
                  className="mt-4 inline-flex items-center rounded-[14px] bg-kb-yellow px-5 py-3 text-xs font-extrabold text-kb-ink hover:brightness-105"
                >
                  Voir les départs King-Bus
                </Link>
              </>
            )}
          </div>
        ) : (
          shown.map((b) => {
            const c = b.caravan;
            if (!c) return null;
            const used = b.ticket?.status === "used";
            const pending = b.status === "pending";
            const existingReview = (b as any).review;
            const pickupStop = (b as any).pickup_stop;
            const matchedStop = findStopForBoarding(c.stops, pickupStop);

            return (
              <div key={b.id} className="mx-auto max-w-[380px]">
                {/* ── Billet (exporté en image HD) ── */}
                <article
                  id={`ticket-card-${b.id}`}
                  aria-label={`Billet ${c.from} vers ${c.to}`}
                  className="overflow-hidden rounded-[22px] shadow-[0_10px_28px_rgba(14,15,19,0.12)]"
                >
                  <div className="flex flex-col gap-3.5 bg-kb-ink px-[18px] pb-[18px] pt-4 text-white">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5">
                        <BrandMark className="size-6" />
                        <span className="text-base font-black tracking-tight">
                          KING-BUS <span className="text-kb-yellow">2.0</span>
                        </span>
                      </span>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold",
                          used && "bg-kb-line text-kb-mute",
                          !used && pending && "bg-orange-100 text-orange-800",
                          !used && !pending && "bg-emerald-100 text-emerald-800",
                        )}
                      >
                        {!used && !pending && <CheckCircle2 className="size-3" />}
                        {used ? "Scanné" : pending ? "En attente de paiement" : "Confirmé"}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[22px] font-extrabold leading-tight">
                          {matchedStop ? matchedStop.city : c.from}
                        </p>
                        <p className="truncate text-xs font-semibold text-kb-mute">
                          {matchedStop ? matchedStop.pickup : c.pickup}
                        </p>
                      </div>
                      <svg width="56" height="20" viewBox="0 0 56 20" fill="none" aria-hidden className="shrink-0">
                        <path d="M2 10h46" stroke="currentColor" strokeWidth="2.4" strokeDasharray="4 4" className="text-kb-yellow" />
                        <path d="m44 4 8 6-8 6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="text-kb-yellow" />
                      </svg>
                      <div className="min-w-0 text-right">
                        <p className="truncate text-[22px] font-extrabold leading-tight">{c.to}</p>
                        <p className="truncate text-xs font-semibold text-kb-mute">Arrivée</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2">
                      {[
                        { k: "DATE", v: shortDateFmt.format(new Date(c.departureAt)), yellow: false },
                        { k: "DÉPART", v: matchedStop?.time_offset || c.time, yellow: true },
                        { k: "SIÈGE", v: seatLabel(b), yellow: false },
                        { k: "PLACES", v: String(b.seats), yellow: false },
                      ].map((cell) => (
                        <div key={cell.k} className="min-w-0 rounded-[12px] bg-kb-ink-2 px-2.5 py-2">
                          <p className="text-[10px] font-bold tracking-[0.04em] text-kb-mute">{cell.k}</p>
                          <p className={cn("mt-0.5 truncate text-[13px] font-extrabold", cell.yellow ? "text-kb-yellow" : "text-white")}>
                            {cell.v}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Perforation */}
                  <div aria-hidden className="relative h-[18px] bg-white">
                    <span className="absolute -left-[11px] -top-0.5 size-[22px] rounded-full bg-[#F3F4F6]" />
                    <span className="absolute -right-[11px] -top-0.5 size-[22px] rounded-full bg-[#F3F4F6]" />
                    <span className="absolute inset-x-[18px] top-2 border-t-2 border-dashed border-[#D5D8DF]" />
                  </div>

                  <div className="flex flex-col items-center gap-2 bg-white px-[18px] pb-[18px] pt-1.5 text-[#121317]">
                    <p className="text-[13px] font-bold text-[#5B6070]">
                      Passager : <span className="font-extrabold text-[#121317]">{b.passenger_name || profile?.full_name || "Voyageur"}</span>
                    </p>

                    {matchedStop && (
                      <p className="w-full rounded-[10px] bg-amber-50 px-2.5 py-1.5 text-center text-[11px] font-semibold leading-tight text-amber-900">
                        <Clock className="-mt-0.5 mr-1 inline-block size-3" />
                        Rendez-vous à <strong>{matchedStop.pickup}</strong> au moins 15 min avant {matchedStop.time_offset}.
                      </p>
                    )}

                    {pending ? (
                      <div className="mt-1 w-full rounded-[14px] bg-orange-50 p-4 text-center">
                        <p className="text-sm font-extrabold text-orange-800">Paiement en attente</p>
                        <p className="mt-1 text-xs text-[#5B6070]">Vos places sont réservées pour 4 heures.</p>
                        <p className="mt-2 px-2 text-[11px] font-medium leading-tight text-orange-800/80">
                          Si vous avez déjà payé, King-Bus validera votre paiement dans quelques minutes.
                          Sinon, procédez au paiement.
                        </p>
                      </div>
                    ) : (
                      <>
                        <div className={cn("rounded-[16px] border-2 border-[#EEF0F3] bg-white p-2", used && "opacity-40")}>
                          <QrCode value={b.ticket?.qr_code ?? b.reference} size={200} />
                        </div>
                        <p className="font-mono text-xs font-bold tracking-wider text-[#5B6070]">{b.reference}</p>
                        <p className="text-center text-[11px] font-semibold leading-snug text-[#5B6070]">
                          {used ? "Ce billet a déjà été scanné à l'embarquement." : "Montrez ce QR code au contrôleur à la montée."}
                          {(c.organizerSupportPhone || c.organizerPhone) && (
                            <span className="mt-1 block font-bold text-[#121317]">
                              <Phone className="-mt-0.5 mr-1 inline-block size-3" />
                              Assistance : {c.organizerSupportPhone ?? c.organizerPhone}
                            </span>
                          )}
                        </p>
                      </>
                    )}
                  </div>
                </article>

                {/* ── Actions ── */}
                <div className="mt-3 flex flex-col gap-2">
                  {pending ? (
                    <>
                      <a
                        href={matchedStop?.payment_link || c.payment_link || "#"}
                        target="_blank"
                        rel="noreferrer"
                        className="flex h-[50px] w-full items-center justify-center rounded-[14px] bg-kb-yellow text-sm font-extrabold text-kb-ink transition-[filter] hover:brightness-105"
                      >
                        Payer maintenant ({formatPrice(b.amount)} FCFA)
                      </a>
                      <button
                        type="button"
                        onClick={() => cancelMutation.mutate(b.id)}
                        disabled={cancelMutation.isPending}
                        className="flex h-11 w-full items-center justify-center rounded-[14px] border border-border bg-card text-xs font-bold text-muted-foreground transition-colors hover:text-foreground"
                      >
                        {cancelMutation.isPending ? "Annulation..." : "Annuler la réservation"}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => downloadTicket(b.id, b.reference)}
                        className="flex h-[50px] w-full items-center justify-center gap-2 rounded-[14px] bg-kb-yellow text-sm font-extrabold text-kb-ink transition-[filter] hover:brightness-105"
                      >
                        <Download className="size-4" strokeWidth={2.6} />
                        Télécharger le billet
                      </button>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const shareMsg = matchedStop
                              ? `Mon billet King-Bus 2.0 ${b.reference} : Embarquement à ${matchedStop.city} (${matchedStop.pickup}) le ${c.date} vers ${matchedStop.time_offset || c.time}. Trajet ${c.from} → ${c.to} (Départ initial de ${c.from} à ${c.time}).`
                              : `Mon billet King-Bus 2.0 ${b.reference} : ${c.from} → ${c.to}, ${c.date} à ${c.time} (${c.pickup}).`;
                            shareTicket(b.id, b.reference, shareMsg);
                          }}
                          className="flex h-11 items-center justify-center gap-2 rounded-[14px] border border-border bg-card text-xs font-extrabold text-foreground transition-colors hover:border-kb-ink"
                        >
                          <Share2 className="size-4 text-emerald-600" /> Partager
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openReviewDialog(c.id, c.organizer, `${c.from} → ${c.to}`, existingReview?.rating, existingReview?.comment)
                          }
                          className="flex h-11 items-center justify-center gap-2 rounded-[14px] border border-border bg-card text-xs font-extrabold text-foreground transition-colors hover:border-kb-ink"
                        >
                          <Star className="size-4 fill-kb-yellow text-kb-yellow" />
                          {existingReview ? `Mon avis ${existingReview.rating}/5` : "Donner mon avis"}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })
        )}
      </main>

      {/* ── Modal: Donnez votre avis étudiant ── */}
      <Dialog
        open={reviewModal.open}
        onOpenChange={(open) => setReviewModal((m) => ({ ...m, open }))}
      >
        <DialogContent className="rounded-3xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-black">
              <Star className="size-5 text-amber-500 fill-amber-500" />
              Votre avis sur le voyage
            </DialogTitle>
            <DialogDescription>
              Organisé par <strong>{reviewModal.organizerName}</strong> ({reviewModal.route})
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              reviewMutation.mutate({
                caravanId: reviewModal.caravanId,
                rating: reviewModal.rating,
                comment: reviewModal.comment,
              });
            }}
            className="space-y-4 pt-2"
          >
            {/* Interactive 5-star Picker */}
            <div className="flex flex-col items-center justify-center rounded-2xl bg-muted/40 p-5 text-center">
              <span className="text-xs font-bold text-muted-foreground mb-3">
                Notez la qualité du service (ponctualité, confort, chauffeur) :
              </span>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((star) => {
                  const active = (hoverRating || reviewModal.rating) >= star;
                  return (
                    <button
                      key={star}
                      type="button"
                      onMouseEnter={() => setHoverRating(star)}
                      onMouseLeave={() => setHoverRating(0)}
                      onClick={() => setReviewModal((m) => ({ ...m, rating: star }))}
                      className="p-1 transition-transform hover:scale-125 focus:outline-none"
                    >
                      <Star
                        className={cn(
                          "size-8 transition-colors",
                          active
                            ? "fill-amber-400 text-amber-400 filter drop-shadow-[0_0_8px_rgba(251,191,36,0.5)]"
                            : "text-muted-foreground/30"
                        )}
                      />
                    </button>
                  );
                })}
              </div>
              <span className="mt-2.5 text-xs font-black text-amber-500">
                {reviewModal.rating === 5 && "⭐ Excellent (5/5) — Voyage parfait !"}
                {reviewModal.rating === 4 && "⭐ Très bon (4/5) — Conforme à mes attentes"}
                {reviewModal.rating === 3 && "⭐ Moyen (3/5) — Correct dans l'ensemble"}
                {reviewModal.rating === 2 && "⭐ Décevant (2/5) — Des points à améliorer"}
                {reviewModal.rating === 1 && "⭐ Mauvais (1/5) — Très insatisfait"}
              </span>
            </div>

            {/* Comment Area */}
            <div>
              <label className="block text-xs font-bold text-muted-foreground mb-1.5">
                <MessageSquareQuote className="inline size-3.5 mr-1" />
                Commentaire ou remarques (facultatif) :
              </label>
              <textarea
                value={reviewModal.comment}
                onChange={(e) => setReviewModal((m) => ({ ...m, comment: e.target.value }))}
                placeholder="Racontez votre expérience : ambiance du bus, respect des horaires, pauses sur la route..."
                rows={3}
                className="w-full rounded-2xl border border-border bg-card p-3 text-xs outline-none focus:ring-2 focus:ring-ring/40"
              />
            </div>

            <button
              type="submit"
              disabled={reviewMutation.isPending}
              className="w-full rounded-[14px] bg-kb-yellow py-3.5 text-sm font-extrabold text-kb-ink transition-[filter] hover:brightness-105 disabled:opacity-50 cursor-pointer"
            >
              {reviewMutation.isPending ? "Publication en cours..." : "Publier mon avis vérifié"}
            </button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
