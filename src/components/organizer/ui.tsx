import type { ComponentType, ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { statusLabels, statusTone, type Status } from "@/lib/organizer";

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: ReactNode;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 pb-6">
      <div className="min-w-0">
        <h1 className="font-brand text-2xl font-black tracking-tight text-[#121317] sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-[#5B6070]">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-[20px] bg-white shadow-[0_1px_3px_rgba(14,15,19,0.06)]",
        className,
      )}
    >
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF0F3] px-5 py-4">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-extrabold tracking-tight text-[#121317]">{title}</h2>}
            {description && (
              <p className="mt-0.5 text-xs text-[#5B6070]">{description}</p>
            )}
          </div>
          {actions}
        </div>
      )}
      <div className={cn("p-5", bodyClassName)}>{children}</div>
    </section>
  );
}

export function KpiCard({
  title,
  value,
  secondary,
  trend,
  icon: Icon,
  accent = "brand",
}: {
  title: string;
  value: string;
  secondary?: string | undefined;
  trend?: string | undefined;
  icon: ComponentType<{ className?: string }>;
  accent?: "brand" | "mint" | "info" | "warning";
}) {
  const up = !trend?.startsWith("-");
  return (
    <div className="min-w-0 rounded-[18px] bg-white p-3 shadow-[0_1px_3px_rgba(14,15,19,0.06)] sm:rounded-[20px] sm:p-5">
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        <p className="min-w-0 text-[10px] font-semibold uppercase leading-tight tracking-wide text-muted-foreground sm:text-xs">
          {title}
        </p>
        <span
          className={cn(
            "hidden size-9 shrink-0 place-items-center rounded-xl sm:grid",
            accent === "brand" && "bg-kb-ink text-kb-yellow",
            accent === "mint" && "bg-mint/12 text-mint",
            accent === "info" && "bg-info/10 text-info",
            accent === "warning" && "bg-warning/12 text-warning",
          )}
        >
          <Icon className="size-4" />
        </span>
      </div>
      <p className="mt-1.5 truncate text-lg font-black tracking-tight text-[#121317] sm:mt-3 sm:text-2xl">{value}</p>
      <div className="mt-1 flex flex-wrap items-center gap-2 sm:mt-1.5">
        {secondary && <p className="truncate text-[11px] text-muted-foreground sm:text-xs">{secondary}</p>}
        {trend && (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-bold",
              up ? "bg-success/10 text-success" : "bg-danger/10 text-danger",
            )}
          >
            {up ? <ArrowUpRight className="size-3" /> : <ArrowDownRight className="size-3" />}
            {trend}
          </span>
        )}
      </div>
    </div>
  );
}

export function StatusPill({ status }: { status: Status }) {
  const tone = statusTone[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold",
        tone === "success" && "bg-success/10 text-success",
        tone === "warning" && "bg-warning/12 text-warning",
        tone === "danger" && "bg-danger/10 text-danger",
        tone === "info" && "bg-info/10 text-info",
        tone === "neutral" && "bg-muted text-muted-foreground",
      )}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {statusLabels[status]}
    </span>
  );
}

export function Avatar({ initials }: { initials: string }) {
  return (
    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-kb-ink text-[11px] font-black text-kb-yellow">
      {initials}
    </span>
  );
}

export function ProBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-kb-yellow px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-kb-ink">
      Pro
    </span>
  );
}

export function InsightBanner({ message, title = "À surveiller" }: { message: string; title?: string }) {
  return (
    <div className="flex items-start gap-3 rounded-[20px] bg-kb-ink p-4 text-white">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-kb-yellow text-kb-ink">
        <Sparkles className="size-4" />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-extrabold text-kb-yellow">{title}</p>
        <p className="mt-0.5 text-sm leading-snug text-white/75">{message}</p>
      </div>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  message,
  cta,
}: {
  icon: ComponentType<{ className?: string }>;
  message: string;
  cta?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
      <span className="grid size-12 place-items-center rounded-2xl bg-[#F3F4F6] text-[#5B6070]">
        <Icon className="size-5" />
      </span>
      <p className="max-w-sm text-sm text-[#5B6070]">{message}</p>
      {cta}
    </div>
  );
}

export function ProgressBar({ value, tone = "brand" }: { value: number; tone?: "brand" | "mint" | "warning" }) {
  return (
    <span className="block h-2 w-full overflow-hidden rounded-full bg-[#EEF0F3]">
      <span
        className={cn(
          "block h-full rounded-full transition-[width] duration-700",
          tone === "brand" && "bg-kb-yellow",
          tone === "mint" && "bg-mint",
          tone === "warning" && "bg-warning",
        )}
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </span>
  );
}
