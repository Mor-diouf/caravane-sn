import { Accessibility, Crown, LogIn } from "lucide-react";
import type { BusLayout, BusSeat } from "@/features/bus-configurator/types";
import { cn } from "@/lib/utils";

type Props = {
  layout: BusLayout;
  selectedSeatIds: string[];
  occupiedSeatIds: string[];
  onSeatClick: (seat: BusSeat) => void;
};

/** Volant (vue du dessus), comme sur la maquette. */
function SteeringWheel({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden className={className}>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M12 3v6.5M4.2 15.5l5.6-2.3M19.8 15.5l-5.6-2.3" />
    </svg>
  );
}

/**
 * Plan des sièges côté voyageur (style flyer, clair) : reprend la disposition
 * dessinée dans le Studio Bus (positions des sièges, portes, poste chauffeur).
 * Libre = blanc, pris = gris, votre choix = noir avec numéro jaune.
 */
export function PassengerSeatMap({ layout, selectedSeatIds, occupiedSeatIds, onSeatClick }: Props) {
  const driver = layout.driverArea;

  return (
    <div
      className="relative overflow-hidden rounded-[44px] border-2 border-[#D5D8DF] bg-white shadow-[0_10px_30px_rgba(14,15,19,0.10)]"
      style={{ width: layout.width, height: layout.height }}
    >
      {/* Avant du bus */}
      <div className="absolute inset-x-8 top-0 flex h-10 items-center justify-center border-b border-dashed border-[#D5D8DF]">
        <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#5B6070]">Avant du bus</span>
      </div>

      {/* Poste chauffeur */}
      {driver && (
        <div
          className="absolute flex flex-col items-center justify-center gap-0.5 rounded-[14px] bg-[#F3F4F6] text-[#5B6070]"
          style={{ left: driver.x, top: driver.y, width: driver.width, height: driver.height }}
          aria-hidden
        >
          <SteeringWheel className="size-7" />
          <span className="text-[9px] font-bold uppercase tracking-wider">Chauffeur</span>
        </div>
      )}

      {/* Portes */}
      {layout.doors.map((door) => (
        <div
          key={door.id}
          className="absolute flex flex-col items-center justify-center gap-0.5 rounded-[10px] border-2 border-dashed border-[#C4C8D0] bg-[#F3F4F6] text-[#5B6070]"
          style={{ left: door.x, top: door.y, width: door.width, height: door.height }}
          aria-hidden
        >
          <LogIn className="size-4" />
          <span className="text-[8px] font-bold uppercase">Porte</span>
        </div>
      ))}

      {/* Sièges */}
      {layout.seats.map((seat) => {
        const taken = occupiedSeatIds.includes(seat.id);
        const mine = selectedSeatIds.includes(seat.id);
        return (
          <button
            key={seat.id}
            type="button"
            disabled={taken}
            aria-pressed={mine}
            aria-label={`Siège ${seat.number}${taken ? ", déjà pris" : mine ? ", choisi" : ", libre"}`}
            onClick={() => onSeatClick(seat)}
            className={cn(
              "absolute flex flex-col items-center justify-center rounded-[12px] text-[15px] font-extrabold transition-colors",
              taken && "cursor-not-allowed bg-[#D5D8DF] text-[#8A8F9C]",
              !taken && mine && "bg-kb-ink text-kb-yellow shadow-[0_4px_12px_rgba(14,15,19,0.35)]",
              !taken && !mine && "border-[1.5px] border-[#C4C8D0] bg-white text-[#121317] hover:border-kb-ink",
            )}
            style={{ left: seat.x + 3, top: seat.y + 3, width: seat.width - 6, height: seat.height - 6 }}
          >
            {seat.number}
            {seat.category === "vip" && <Crown className="size-3" />}
            {seat.category === "disabled" && <Accessibility className="size-3" />}
          </button>
        );
      })}

    </div>
  );
}
