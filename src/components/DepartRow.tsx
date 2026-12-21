import { Link } from "@tanstack/react-router";
import { ArrowRight, Clock, Heart, MapPin, Users } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { formatPrice, seatTone, type CaravanView } from "@/lib/student-shared";
import { cn } from "@/lib/utils";

const dateFmt = new Intl.DateTimeFormat("fr-FR", {
  weekday: "short",
  day: "2-digit",
  month: "short",
  timeZone: "Africa/Dakar",
});

/** « Sam. 02 janv. » */
function shortDate(iso: string) {
  const label = dateFmt.format(new Date(iso));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

type Props = {
  caravane: CaravanView;
  favorite?: boolean;
  onToggleFavorite?: (id: string) => void;
};

/**
 * Carte d'un départ : photo du car, trajet, date et heure, lieu de départ,
 * places libres, prix et bouton « Réserver ».
 *
 * Sur téléphone, le prix et le bouton sont sous les informations, pour que
 * rien ne soit coupé ; sur une carte large (ordinateur), ils passent à droite.
 */
export function DepartRow({ caravane: c, favorite, onToggleFavorite }: Props) {
  const isFull = c.seatsLeft === 0;
  const tone = seatTone(c.seatsLeft);
  // Les escales restent visibles sur la page du départ.
  const place = [c.pickup, c.amenities.includes("ac") ? "Climatisé" : null]
    .filter(Boolean)
    .join(" • ");
  const seats = isFull
    ? "Complet"
    : `${c.seatsLeft} place${c.seatsLeft > 1 ? "s" : ""} libre${c.seatsLeft > 1 ? "s" : ""}`;

  return (
    <article className="@container relative">
      <Link
        to="/caravane/$id"
        params={{ id: c.id }}
        aria-label={`${isFull ? "Voir" : "Réserver"} ${c.from} vers ${c.to}, ${shortDate(c.departureAt)} à ${c.time}, ${formatPrice(c.price)} francs CFA, ${seats}`}
        className={cn(
          "group flex gap-3 rounded-[20px] bg-card p-2.5 ring-1 ring-black/[0.05] shadow-[0_4px_16px_rgba(15,23,42,0.07)] transition-[transform,box-shadow] duration-200",
          "hover:-translate-y-0.5 hover:shadow-[0_10px_26px_rgba(15,23,42,0.12)] active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kb-yellow",
        )}
      >
        {/* Photo du car */}
        <span className="relative min-h-[100px] w-[92px] shrink-0 overflow-hidden rounded-[14px] bg-kb-ink @min-[24rem]:w-[104px] @min-[34rem]:w-[132px]">
          <img
            src={BRAND.cardImage}
            alt=""
            width={480}
            height={361}
            loading="lazy"
            decoding="async"
            className={cn(
              "absolute inset-0 size-full object-cover object-[85%_50%] transition-transform duration-500 group-hover:scale-105",
              isFull && "grayscale-[60%]",
            )}
          />
          <span
            aria-hidden
            className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/25 to-transparent"
          />
        </span>

        <span className="flex min-w-0 flex-1 flex-col gap-2 py-0.5 @min-[34rem]:flex-row @min-[34rem]:items-center @min-[34rem]:gap-3">
          {/* Informations */}
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="line-clamp-2 text-[15px] font-extrabold leading-tight tracking-tight text-foreground">
              {c.from} <span className="text-kb-yellow">→</span> {c.to}
            </span>
            <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#3F4554]">
              <Clock className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate">
                {shortDate(c.departureAt)} •{" "}
                <span className="font-extrabold text-foreground">{c.time}</span>
              </span>
            </span>
            {place && (
              <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#3F4554]">
                <MapPin className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate">{place}</span>
              </span>
            )}
            <span
              className={cn(
                "mt-0.5 inline-flex items-center gap-1 self-start rounded-full px-2 py-0.5 text-[11px] font-extrabold",
                isFull && "bg-muted text-muted-foreground",
                !isFull &&
                  tone === "ok" &&
                  "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
                !isFull && tone === "warning" && "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
                !isFull && tone === "critical" && "bg-red-50 text-red-700 ring-1 ring-red-200",
              )}
            >
              <Users className="size-3" />
              {seats}
            </span>
          </span>

          {/* Prix et bouton */}
          <span
            className={cn(
              "flex items-center justify-between gap-2 border-t border-dashed border-border pt-2",
              "@min-[34rem]:w-[124px] @min-[34rem]:shrink-0 @min-[34rem]:flex-col @min-[34rem]:items-stretch @min-[34rem]:justify-center @min-[34rem]:gap-2 @min-[34rem]:self-stretch @min-[34rem]:border-l @min-[34rem]:border-t-0 @min-[34rem]:pl-3 @min-[34rem]:pt-0",
            )}
          >
            <span className="flex items-baseline gap-1 @min-[34rem]:flex-col @min-[34rem]:items-center @min-[34rem]:gap-0">
              <span className="whitespace-nowrap text-[20px] font-black leading-none tracking-tight text-[#EA580C] @min-[34rem]:text-[21px]">
                {formatPrice(c.price)}
              </span>
              <span className="text-[10.5px] font-extrabold text-muted-foreground">FCFA</span>
            </span>
            <span
              aria-hidden
              className={cn(
                "inline-flex h-9 items-center justify-center gap-1 whitespace-nowrap rounded-[12px] px-3.5 text-[13px] font-extrabold transition-[filter]",
                isFull
                  ? "bg-muted text-muted-foreground"
                  : "bg-gradient-primary text-white shadow-[0_4px_12px_rgba(234,88,12,0.35)] group-hover:brightness-105",
              )}
            >
              {isFull ? "Complet" : "Réserver"}
              {!isFull && <ArrowRight className="size-4 shrink-0" strokeWidth={2.6} />}
            </span>
          </span>
        </span>
      </Link>

      {onToggleFavorite && (
        <button
          type="button"
          aria-label={favorite ? "Retirer des favoris" : "Ajouter aux favoris"}
          aria-pressed={favorite}
          onClick={() => onToggleFavorite(c.id)}
          className="absolute left-4 top-4 grid size-7 place-items-center rounded-full bg-white/90 text-[#3F4554] shadow-sm backdrop-blur transition-colors hover:text-red-600 aria-pressed:text-red-600"
        >
          <Heart className={cn("size-3.5", favorite && "fill-current")} />
        </button>
      )}
    </article>
  );
}
