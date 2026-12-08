import { useMemo, useState, type ReactNode } from "react";
import { ResponsivePanel } from "@/components/ChoicePicker";
import { cn } from "@/lib/utils";

export type DayAvailability = { count: number; minPrice: number };

const DAY = 86_400_000;
/** Dakar vit à l'heure UTC : les jours se calculent en UTC. */
const keyOf = (t: number) => new Date(t).toISOString().slice(0, 10);
const monthFmt = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
const WEEKDAYS = ["L", "M", "M", "J", "V", "S", "D"];
const shortPrice = (n: number) => (n >= 1000 ? `${Math.round(n / 100) / 10}k`.replace(".", ",") : String(n));

/**
 * Calendrier de choix d'une date : seuls les jours avec un départ sont
 * cliquables, avec le prix le plus bas du jour.
 */
export function DateCalendarPicker({
  value,
  onChange,
  availability,
  trigger,
}: {
  /** « AAAA-MM-JJ », ou "" pour toutes les dates. */
  value: string;
  onChange: (value: string) => void;
  availability: Map<string, DayAvailability>;
  trigger: (open: boolean) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const today = keyOf(Date.now());

  const months = useMemo(() => {
    const last = [...availability.keys()].sort().at(-1) ?? today;
    const start = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
    const list: { key: string; title: string; cells: (string | null)[] }[] = [];
    for (let m = 0; m < 3; m++) {
      const first = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + m, 1));
      const monthKey = first.toISOString().slice(0, 7);
      if (m > 0 && monthKey > last.slice(0, 7)) break;
      const lead = (first.getUTCDay() + 6) % 7; // lundi en premier
      const daysIn = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
      const cells: (string | null)[] = Array.from({ length: lead }, () => null);
      for (let d = 0; d < daysIn; d++) cells.push(keyOf(first.getTime() + d * DAY));
      const title = monthFmt.format(first);
      list.push({ key: monthKey, title: title.charAt(0).toUpperCase() + title.slice(1), cells });
    }
    return list;
  }, [availability, today]);

  const pick = (v: string) => {
    onChange(v);
    setOpen(false);
  };

  return (
    <ResponsivePanel
      open={open}
      onOpenChange={setOpen}
      trigger={trigger(open)}
      title="Date du voyage"
      description="Les jours en gras ont au moins un départ. Prix à partir de, en FCFA."
      popoverClassName="w-[340px]"
      footer={
        <button
          type="button"
          onClick={() => pick("")}
          className={cn(
            "h-11 w-full rounded-[12px] text-sm font-extrabold transition-colors",
            value === "" ? "bg-kb-ink text-white" : "bg-[#F3F4F6] text-[#121317] hover:bg-[#E9EBEF]",
          )}
        >
          Toutes les dates
        </button>
      }
    >
      <div className="space-y-5 px-4 pb-3 pt-1 md:pt-4">
        <p className="hidden text-sm font-black text-[#121317] md:block">Date du voyage</p>
        {months.map((m) => (
          <div key={m.key}>
            <p className="mb-2 px-1 text-[13px] font-extrabold text-[#121317]">{m.title}</p>
            <div className="grid grid-cols-7 gap-1 text-center">
              {WEEKDAYS.map((d, i) => (
                <span key={i} className="pb-1 text-[10px] font-bold text-[#9BA0AC]">
                  {d}
                </span>
              ))}
              {m.cells.map((k, i) => {
                if (!k) return <span key={`e${i}`} />;
                const a = availability.get(k);
                const past = k < today;
                const enabled = !!a && !past;
                const on = k === value;
                return (
                  <button
                    key={k}
                    type="button"
                    disabled={!enabled}
                    onClick={() => pick(k)}
                    aria-pressed={on}
                    aria-label={`${new Date(`${k}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}${a ? `, ${a.count} départ${a.count > 1 ? "s" : ""} dès ${a.minPrice} FCFA` : ", aucun départ"}`}
                    className={cn(
                      "relative flex h-12 flex-col items-center justify-center rounded-[12px] transition-colors",
                      enabled ? "text-[#121317] hover:bg-[#F3F4F6]" : "cursor-default text-[#C9CDD6]",
                      on && "bg-kb-ink text-white hover:bg-kb-ink",
                      k === today && !on && "ring-1 ring-inset ring-[#D9DCE3]",
                    )}
                  >
                    <span className={cn("text-sm leading-none", enabled ? "font-black" : "font-semibold")}>{Number(k.slice(8))}</span>
                    {enabled && (
                      <span className={cn("mt-1 text-[9px] font-bold leading-none", on ? "text-kb-yellow" : "text-[#16A34A]")}>
                        {shortPrice(a.minPrice)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </ResponsivePanel>
  );
}
