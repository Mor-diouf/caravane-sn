import { Link, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Bell, LogOut, Menu, MoreHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { accessQuery, orgBookingsQuery } from "@/lib/dash-queries";
import { dateTimeFr, initialsOf } from "@/lib/dash-shared";
import { can, ROLE_LABELS } from "@/lib/staff-roles";
import { KingBusWordmark } from "@/components/KingBusWordmark";
import { MOBILE_PRIORITY, NAV_GROUPS, NAV_ITEMS, type NavItem } from "@/components/organizer/nav";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

/** Réservations en attente de validation (badge du menu). */
function usePendingCount(enabled: boolean) {
  const { data } = useQuery({ ...orgBookingsQuery(), enabled, staleTime: 30_000 });
  return enabled ? (data ?? []).filter((b) => b.status === "pending").length : 0;
}

function useAllowedItems() {
  const { data: access } = useQuery(accessQuery());
  const role = access?.staffRole ?? null;
  return {
    access,
    role,
    groups: NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => can(role, i.permission)) })).filter(
      (g) => g.items.length > 0,
    ),
  };
}

const isActive = (pathname: string, to: string) => pathname === to || pathname.startsWith(to + "/");

function NavList({ onNavigate }: { onNavigate?: (() => void) | undefined }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { groups, role } = useAllowedItems();
  const pending = usePendingCount(can(role, "bookings"));

  return (
    <nav className="flex-1 space-y-6 overflow-y-auto px-3 pb-6">
      {groups.map((group) => (
        <div key={group.title}>
          <p className="px-3 pb-2 text-[10px] font-extrabold uppercase tracking-[0.14em] text-white/40">{group.title}</p>
          <ul className="space-y-1">
            {group.items.map((item) => {
              const active = isActive(pathname, item.to);
              return (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    onClick={onNavigate}
                    className={cn(
                      "flex items-center gap-3 rounded-[14px] px-3 py-2.5 text-[13px] font-bold transition-colors",
                      active ? "bg-kb-yellow text-kb-ink" : "text-white/70 hover:bg-white/8 hover:text-white",
                    )}
                  >
                    <item.icon className="size-4 shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {item.to === "/organizer/bookings" && pending > 0 && (
                      <span
                        className={cn(
                          "grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[10px] font-extrabold",
                          active ? "bg-kb-ink text-kb-yellow" : "bg-kb-yellow text-kb-ink",
                        )}
                        title={`${pending} réservation(s) à valider`}
                      >
                        {pending}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function SidebarInner({ onNavigate }: { onNavigate?: (() => void) | undefined }) {
  const { access, role } = useAllowedItems();
  return (
    <div className="flex h-full flex-col bg-kb-ink text-white">
      <div className="px-5 pb-5 pt-6">
        <Link to="/organizer/dashboard" onClick={onNavigate} className="block text-[26px]" aria-label="Espace King-Bus">
          <KingBusWordmark />
        </Link>
        <p className="mt-2 text-[11px] font-bold uppercase tracking-[0.14em] text-kb-mute">Espace équipe</p>
      </div>
      <NavList onNavigate={onNavigate} />
      <div className="border-t border-white/10 px-5 py-4">
        <p className="truncate text-[13px] font-bold">{access?.fullName || "Membre de l'équipe"}</p>
        <p className="text-[11px] font-semibold text-kb-yellow">{role ? ROLE_LABELS[role] : "—"}</p>
      </div>
    </div>
  );
}

function NotificationBell() {
  const { data } = useQuery({
    queryKey: ["organizer", "notifications"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notifications")
        .select("id, title, body, kind, read_at, created_at")
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
  const items = data ?? [];
  const unread = items.filter((n) => !n.read_at).length;

  return (
    <Popover>
      <PopoverTrigger
        aria-label="Notifications"
        className="relative grid size-10 place-items-center rounded-[12px] bg-white text-[#121317] shadow-[0_1px_3px_rgba(14,15,19,0.08)]"
      >
        <Bell className="size-4" />
        {unread > 0 && <span className="absolute right-2.5 top-2.5 size-2 rounded-full bg-kb-yellow ring-2 ring-white" />}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 rounded-2xl p-0">
        <p className="border-b border-border px-4 py-3 text-sm font-extrabold">Notifications</p>
        {items.length === 0 ? (
          <p className="px-4 py-6 text-center text-xs text-muted-foreground">Aucune notification pour le moment.</p>
        ) : (
          <ul className="max-h-80 divide-y divide-border overflow-y-auto">
            {items.map((n) => (
              <li key={n.id} className="flex gap-3 px-4 py-3">
                <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-[#D5D8DF]" : "bg-kb-yellow")} />
                <span className="min-w-0">
                  <span className="block text-sm font-bold leading-tight">{n.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{n.body}</span>
                  <span className="block text-[11px] text-muted-foreground/70">{dateTimeFr(n.created_at)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}

function MobileBar({ onMore }: { onMore: () => void }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { role } = useAllowedItems();
  const allowed = MOBILE_PRIORITY.map((to) => NAV_ITEMS.find((i) => i.to === to))
    .filter((i): i is NavItem => !!i && can(role, i.permission))
    .slice(0, 4);

  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E3E5EA] bg-white px-2 pb-[max(env(safe-area-inset-bottom),8px)] pt-2 lg:hidden">
      <ul className="mx-auto grid max-w-md" style={{ gridTemplateColumns: `repeat(${allowed.length + 1}, minmax(0, 1fr))` }}>
        {allowed.map((item) => {
          const active = isActive(pathname, item.to);
          return (
            <li key={item.to}>
              <Link to={item.to} className="flex flex-col items-center gap-1 py-1 text-[10px] font-extrabold text-[#5B6070]">
                <span className={cn("grid h-8 w-12 place-items-center rounded-full", active && "bg-kb-yellow text-kb-ink")}>
                  <item.icon className="size-5" />
                </span>
                <span className={cn(active && "text-kb-ink")}>{item.short}</span>
              </Link>
            </li>
          );
        })}
        <li>
          <button type="button" onClick={onMore} className="flex w-full flex-col items-center gap-1 py-1 text-[10px] font-extrabold text-[#5B6070]">
            <span className="grid h-8 w-12 place-items-center rounded-full">
              <MoreHorizontal className="size-5" />
            </span>
            Plus
          </button>
        </li>
      </ul>
    </nav>
  );
}

export function OrgShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { access, role } = useAllowedItems();
  const name = access?.fullName || "Membre de l'équipe";
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const current = NAV_ITEMS.find((i) => isActive(pathname, i.to));

  return (
    <div className="min-h-screen bg-[#F3F4F6] text-[#121317]">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 lg:block">
        <SidebarInner />
      </aside>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Fermer le menu"
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-kb-ink/60"
          />
          <div className="absolute inset-y-0 left-0 w-72 shadow-2xl">
            <button
              type="button"
              aria-label="Fermer"
              onClick={() => setOpen(false)}
              className="absolute right-3 top-5 z-10 grid size-9 place-items-center rounded-xl bg-white/10 text-white"
            >
              <X className="size-4" />
            </button>
            <SidebarInner onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 bg-[#F3F4F6]/90 backdrop-blur-xl">
          <div className="mx-auto flex max-w-[1400px] items-center gap-3 px-4 py-3 sm:px-6">
            <button
              type="button"
              aria-label="Ouvrir le menu"
              onClick={() => setOpen(true)}
              className="grid size-10 shrink-0 place-items-center rounded-[12px] bg-kb-ink text-white lg:hidden"
            >
              <Menu className="size-4" />
            </button>
            <p className="min-w-0 truncate text-sm font-extrabold lg:hidden">{current?.label ?? "Espace King-Bus"}</p>

            <div className="ml-auto flex items-center gap-2">
              <NotificationBell />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="flex items-center gap-2 rounded-[12px] bg-white px-2 py-1.5 text-left shadow-[0_1px_3px_rgba(14,15,19,0.08)]">
                    <span className="grid size-7 place-items-center rounded-lg bg-kb-ink text-[10px] font-extrabold text-kb-yellow">
                      {initialsOf(name)}
                    </span>
                    <span className="hidden min-w-0 leading-tight sm:block">
                      <span className="block max-w-40 truncate text-xs font-extrabold">{name}</span>
                      <span className="block text-[10px] font-bold text-[#5B6070]">{role ? ROLE_LABELS[role] : ""}</span>
                    </span>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56 rounded-2xl">
                  <DropdownMenuLabel>
                    <span className="block truncate">{name}</span>
                    <span className="block text-xs font-semibold text-muted-foreground">{role ? ROLE_LABELS[role] : ""}</span>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link to="/" className="flex cursor-pointer items-center gap-2">
                      <ArrowLeft className="size-4" />
                      Retour à l'application
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="flex cursor-pointer items-center gap-2 text-danger focus:bg-danger/10 focus:text-danger"
                    onClick={async () => {
                      await supabase.auth.signOut();
                      window.location.href = "/";
                    }}
                  >
                    <LogOut className="size-4" />
                    Déconnexion
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1400px] px-4 pb-28 pt-2 sm:px-6 lg:pb-12">{children}</main>
      </div>

      <MobileBar onMore={() => setOpen(true)} />
    </div>
  );
}
