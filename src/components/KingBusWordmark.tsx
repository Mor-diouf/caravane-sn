import { cn } from "@/lib/utils";
import { BRAND } from "@/lib/brand";

/** Logo officiel de la compagnie (poignée de main), dans une pastille claire. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <img
      src={BRAND.logo}
      alt=""
      aria-hidden
      className={cn("shrink-0 rounded-[28%] bg-white object-cover ring-1 ring-kb-yellow/40", className)}
    />
  );
}

type Props = {
  className?: string;
  /** Affiche le slogan sous le nom. */
  tagline?: boolean;
};

/**
 * Logo + nom « KING-BUS 2.0 ». Tout est en em : la taille suit le
 * font-size du parent (ex. text-[30px]).
 */
export function KingBusWordmark({ className, tagline = true }: Props) {
  return (
    <span className={cn("inline-flex items-center gap-[0.4em]", className)}>
      <BrandMark className="size-[1.6em] shadow-lg" />
      <span className="flex flex-col items-start">
        <span className="flex items-center gap-[0.25em] text-[0.62em] font-black leading-none tracking-tight text-white">
          {BRAND.name}
          <span className="rounded-[0.3em] border border-kb-yellow/40 bg-kb-yellow/20 px-[0.35em] py-[0.15em] text-[0.62em] font-extrabold text-kb-yellow">
            {BRAND.edition}
          </span>
        </span>
        {tagline && (
          <span className="mt-[0.3em] text-[0.36em] font-semibold tracking-wide text-white/70">{BRAND.tagline}</span>
        )}
      </span>
    </span>
  );
}
