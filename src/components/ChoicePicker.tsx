import { useState, type ReactNode } from "react";
import { Command as CommandPrimitive } from "cmdk";
import { Drawer as DrawerPrimitive } from "vaul";
import { Check, ChevronDown, Search } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

/**
 * Panneau qui monte du bas de l'écran sur téléphone (on peut le faire glisser
 * pour le fermer) et menu flottant sous le bouton sur ordinateur.
 */
export function ResponsivePanel({
  open,
  onOpenChange,
  trigger,
  title,
  description,
  children,
  footer,
  align = "start",
  popoverClassName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Un seul élément cliquable (bouton). */
  trigger: ReactNode;
  title: string;
  description?: string | undefined;
  children: ReactNode;
  footer?: ReactNode;
  align?: "start" | "center" | "end";
  popoverClassName?: string | undefined;
}) {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <DrawerPrimitive.Root open={open} onOpenChange={onOpenChange} shouldScaleBackground={false}>
        <DrawerPrimitive.Trigger asChild>{trigger}</DrawerPrimitive.Trigger>
        <DrawerPrimitive.Portal>
          <DrawerPrimitive.Overlay className="fixed inset-0 z-[120] bg-[#0E0F13]/55" />
          <DrawerPrimitive.Content className="fixed inset-x-0 bottom-0 z-[121] flex max-h-[88dvh] flex-col rounded-t-[26px] bg-white outline-none">
            <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-[#D9DCE3]" aria-hidden />
            <div className="px-5 pb-2 pt-3">
              <DrawerPrimitive.Title className="font-brand text-[17px] font-black text-[#121317]">{title}</DrawerPrimitive.Title>
              {description ? (
                <DrawerPrimitive.Description className="mt-0.5 text-xs text-[#5B6070]">{description}</DrawerPrimitive.Description>
              ) : (
                <DrawerPrimitive.Description className="sr-only">{title}</DrawerPrimitive.Description>
              )}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
            {footer && <div className="border-t border-[#EEF0F3] px-5 py-3">{footer}</div>}
            <div className="h-[max(env(safe-area-inset-bottom),12px)] shrink-0" aria-hidden />
          </DrawerPrimitive.Content>
        </DrawerPrimitive.Portal>
      </DrawerPrimitive.Root>
    );
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        align={align}
        sideOffset={8}
        collisionPadding={{ top: 16, bottom: 96, left: 16, right: 16 }}
        aria-label={title}
        className={cn(
          "z-[120] flex max-h-[min(620px,var(--radix-popover-content-available-height))] w-[min(380px,calc(100vw-32px))] flex-col overflow-hidden rounded-[20px] border border-[#E3E5EA] bg-white p-0 shadow-[0_18px_50px_rgba(14,15,19,0.18)]",
          popoverClassName,
        )}
      >
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
        {footer && <div className="shrink-0 border-t border-[#EEF0F3] px-4 py-3">{footer}</div>}
      </PopoverContent>
    </Popover>
  );
}

export type Choice<V extends string = string> = {
  value: V;
  label: string;
  hint?: string | undefined;
  group?: string | undefined;
  icon?: ReactNode;
  disabled?: boolean | undefined;
};

const keyOf = (v: string) => (v === "" ? "__vide__" : v);

/**
 * Remplace les listes déroulantes du navigateur : recherche, groupes,
 * clavier sur ordinateur, gros boutons au pouce sur téléphone.
 */
export function ChoicePicker<V extends string>({
  value,
  onChange,
  options,
  title,
  description,
  placeholder = "Choisir…",
  searchPlaceholder = "Rechercher…",
  searchable,
  disabled,
  align,
  className,
  renderTrigger,
  "aria-label": ariaLabel,
}: {
  value: V | null;
  onChange: (value: V) => void;
  options: Choice<V>[];
  title: string;
  description?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  /** Par défaut : une recherche dès qu'il y a plus de 7 choix. */
  searchable?: boolean;
  disabled?: boolean;
  align?: "start" | "center" | "end";
  /** Classes du bouton par défaut. */
  className?: string;
  /** Contenu personnalisé du bouton (le bouton lui-même reste fourni). */
  renderTrigger?: (selected: Choice<V> | undefined, open: boolean) => ReactNode;
  "aria-label"?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  const withSearch = searchable ?? options.length > 7;

  const groups: { name: string; items: Choice<V>[] }[] = [];
  for (const o of options) {
    const name = o.group ?? "";
    const g = groups.find((x) => x.name === name);
    if (g) g.items.push(o);
    else groups.push({ name, items: [o] });
  }

  const trigger = (
    <button
      type="button"
      disabled={disabled}
      aria-label={ariaLabel ?? title}
      aria-haspopup="listbox"
      aria-expanded={open}
      className={cn(
        renderTrigger
          ? "text-left outline-none focus-visible:ring-2 focus-visible:ring-kb-yellow disabled:opacity-60"
          : "inline-flex h-11 w-full min-w-0 items-center gap-2 rounded-[12px] border border-[#E3E5EA] bg-white px-3.5 text-left text-sm font-bold text-[#121317] outline-none transition-colors hover:border-[#C9CDD6] focus-visible:border-kb-ink disabled:opacity-60",
        className,
      )}
    >
      {renderTrigger ? (
        renderTrigger(selected, open)
      ) : (
        <>
          {selected?.icon && <span className="shrink-0">{selected.icon}</span>}
          <span className={cn("min-w-0 flex-1 truncate", !selected && "font-semibold text-[#9BA0AC]")}>
            {selected?.label ?? placeholder}
          </span>
          <ChevronDown className={cn("size-4 shrink-0 text-[#5B6070] transition-transform", open && "rotate-180")} />
        </>
      )}
    </button>
  );

  return (
    <ResponsivePanel
      open={open}
      onOpenChange={setOpen}
      trigger={trigger}
      title={title}
      description={description}
      {...(align ? { align } : {})}
    >
      <CommandPrimitive
        loop
        {...(value !== null ? { defaultValue: keyOf(value) } : {})}
        className="flex flex-col"
        filter={(itemValue, search, keywords) => {
          const hay = `${itemValue} ${(keywords ?? []).join(" ")}`
            .toLowerCase()
            .normalize("NFD")
            .replace(/[̀-ͯ]/g, "");
          const words = search.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").split(/\s+/).filter(Boolean);
          return words.every((w) => hay.includes(w)) ? 1 : 0;
        }}
      >
        {withSearch && (
          <div className="px-4 pb-2 pt-1 md:pt-3">
            <label className="relative flex items-center">
              <Search className="pointer-events-none absolute left-3 size-4 text-[#9BA0AC]" />
              <CommandPrimitive.Input
                placeholder={searchPlaceholder}
                className="h-11 w-full rounded-[12px] bg-[#F3F4F6] pl-9 pr-3 text-sm font-semibold text-[#121317] outline-none placeholder:font-medium placeholder:text-[#9BA0AC] focus:ring-2 focus:ring-kb-yellow/60"
              />
            </label>
          </div>
        )}
        <CommandPrimitive.List className="max-h-[60dvh] overflow-y-auto px-2 pb-2 md:max-h-[360px] md:pt-2">
          <CommandPrimitive.Empty className="px-3 py-8 text-center text-sm text-[#5B6070]">Aucun résultat.</CommandPrimitive.Empty>
          {groups.map((g) => (
            <CommandPrimitive.Group
              key={g.name || "_"}
              heading={g.name || undefined}
              className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-extrabold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.12em] [&_[cmdk-group-heading]]:text-[#9BA0AC]"
            >
              {g.items.map((o) => {
                const on = o.value === value;
                return (
                  <CommandPrimitive.Item
                    key={keyOf(o.value)}
                    value={keyOf(o.value)}
                    keywords={[o.label, o.hint ?? "", o.group ?? ""]}
                    disabled={!!o.disabled}
                    onSelect={() => {
                      onChange(o.value);
                      setOpen(false);
                    }}
                    className={cn(
                      "flex min-h-[52px] cursor-pointer items-center gap-3 rounded-[14px] px-3 py-2.5 outline-none transition-colors data-[disabled=true]:cursor-not-allowed data-[disabled=true]:opacity-40 data-[selected=true]:bg-[#F3F4F6]",
                      on && "bg-kb-yellow/12 data-[selected=true]:bg-kb-yellow/20",
                    )}
                  >
                    {o.icon && <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-[#F3F4F6]">{o.icon}</span>}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-extrabold text-[#121317]">{o.label}</span>
                      {o.hint && <span className="block truncate text-xs text-[#5B6070]">{o.hint}</span>}
                    </span>
                    <span
                      className={cn(
                        "grid size-6 shrink-0 place-items-center rounded-full",
                        on ? "bg-kb-ink text-kb-yellow" : "text-transparent",
                      )}
                      aria-hidden
                    >
                      <Check className="size-3.5" strokeWidth={3} />
                    </span>
                  </CommandPrimitive.Item>
                );
              })}
            </CommandPrimitive.Group>
          ))}
        </CommandPrimitive.List>
      </CommandPrimitive>
    </ResponsivePanel>
  );
}
