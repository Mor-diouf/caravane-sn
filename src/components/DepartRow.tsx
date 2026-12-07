import { Link } from "@tanstack/react-router";
import { Heart } from "lucide-react";
import { formatPrice, seatTone, type CaravanView } from "@/lib/student-shared";
import { cn } from "@/lib/utils";

const weekdayFmt = new Intl.DateTimeFormat("fr-FR", { weekday: "short", timeZone: "Africa/Dakar" });
const dayFmt = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", timeZone: "Africa/Dakar" });
const monthFmt = new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "Africa/Dakar" });

type Props = {
  caravane: CaravanView;
  favorite?: boolean;
  onToggleFavorite?: (id: string) => void;
};

/** Ligne compacte d'un départ (style flyer) : bloc date noir, trajet, places, prix. */
export function DepartRow({ caravane: c, favorite, onToggleFavorite }: Props) {
  const departure = new Date(c.departureAt);
  const isFull = c.seatsLeft === 0;
  const tone = seatTone(c.seatsLeft);
  const details = [
    c.time,
    c.pickup,
    c.stops.length > 0 ? `${c.stops.length} escale${c.stops.length > 1 ? "s" : ""}` : null,
    c.amenities.includes("ac") ? "Climatisé" : null,
  ].filter(Boolean);

  return (
    <article className="relative">
      <Link
        to="/caravane/$id"
        params={{ id: c.id }}
        className="flex items-center gap-3 rounded-[18px] border border-border bg-card p-3 pr-11 transition-colors hover:border-kb-yellow"
      >
        <span className="flex h-[58px] w-[52px] shrink-0 flex-col items-center justify-center rounded-[14px] bg-kb-ink">
          <span className="text-[10px] font-extrabold uppercase tracking-[0.08em] text-kb-yellow">
            {weekdayFmt.format(departure).replace(".", "")}
          </span>
          <span className="text-[21px] font-extrabold leading-tight text-white">{dayFmt.format(departure)}</span>
          <span className="text-[10px] font-semibold text-kb-mute">{monthFmt.format(departure)}</span>
        </span>

        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-[15px] font-extrabold text-foreground">
            {c.from} → {c.to}
          </span>
          <span className="truncate text-xs font-semibold text-muted-foreground">{details.join(" · ")}</span>
          <span
            className={cn(
              "mt-1 self-start rounded-full px-2 py-0.5 text-[11px] font-extrabold",
              isFull && "bg-muted text-muted-foreground",
              !isFull && tone === "ok" && "bg-emerald-100 text-emerald-800",
              !isFull && tone === "warning" && "bg-amber-100 text-amber-900",
              !isFull && tone === "critical" && "bg-red-100 text-red-800",
            )}
          >
            {isFull ? "Complet" : `${c.seatsLeft} place${c.seatsLeft > 1 ? "s" : ""} libre${c.seatsLeft > 1 ? "s" : ""}`}
          </span>
        </span>

        <span className="flex shrink-0 flex-col items-end">
          <span className="text-[17px] font-extrabold leading-none text-foreground">{formatPrice(c.price).replace(/\s/g, "\u00a0")}</span>
          <span className="text-[10.5px] font-bold text-muted-foreground">FCFA</span>
        </span>
      </Link>

      {onToggleFavorite && (
        <button
          type="button"
          aria-label={favorite ? "Retirer des favoris" : "Ajouter aux favoris"}
          aria-pressed={favorite}
          onClick={() => onToggleFavorite(c.id)}
          className="absolute right-1.5 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-muted-foreground transition-colors hover:text-red-600 aria-pressed:text-red-600"
        >
          <Heart className={cn("size-[18px]", favorite && "fill-current")} />
        </button>
      )}
    </article>
  );
}
