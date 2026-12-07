import { cn } from "@/lib/utils";

/** Couronne du flyer King Bus. */
export function KingBusCrown({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 34 20" aria-hidden className={cn("fill-kb-yellow", className)}>
      <path d="M2 17 L4 4 L11 10 L17 1 L23 10 L30 4 L32 17 Z" />
    </svg>
  );
}

type Props = {
  className?: string;
  /** Affiche le slogan sous le logotype. */
  tagline?: boolean;
};

/** Logotype « KING-BUS » du flyer : couronne jaune, italique très gras. */
export function KingBusWordmark({ className, tagline }: Props) {
  return (
    <span className={cn("inline-flex flex-col items-start", className)}>
      <KingBusCrown className="-mb-1 ml-[1.6em] h-[0.66em] w-[1.13em]" />
      <span className="font-brand text-[1em] font-black italic leading-none tracking-tight text-white">
        KING-<span className="text-kb-yellow">BUS</span>
      </span>
      {tagline && (
        <span className="mt-1.5 text-[0.32em] font-bold uppercase tracking-[0.17em] text-kb-mute">
          Voyagez avec confort, voyagez avec classe
        </span>
      )}
    </span>
  );
}
