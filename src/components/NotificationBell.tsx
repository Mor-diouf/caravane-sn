import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  Gift,
  Info,
  Megaphone,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export type AppNotification = {
  id: string;
  title: string;
  body: string | null;
  kind: string;
  link: string | null;
  read_at: string | null;
  created_at: string;
};

const notificationsQueryKey = (userId: string | undefined) => ["notifications", userId ?? "anon"];

function useNotifications(userId: string | undefined) {
  return useQuery({
    queryKey: notificationsQueryKey(userId),
    enabled: !!userId,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    queryFn: async (): Promise<AppNotification[]> => {
      const { data, error } = await supabase
        .from("notifications")
        .select("id, title, body, kind, link, read_at, created_at")
        .eq("user_id", userId!)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

function timeAgo(iso: string) {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.round(hours / 24);
  if (days < 7) return days === 1 ? "hier" : `il y a ${days} jours`;
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

const KIND_STYLE: Record<string, { icon: typeof Info; tile: string }> = {
  success: { icon: CheckCircle2, tile: "bg-emerald-50 text-emerald-700" },
  alert: { icon: AlertTriangle, tile: "bg-red-50 text-red-700" },
  warning: { icon: Clock, tile: "bg-amber-50 text-amber-700" },
  promo: { icon: Megaphone, tile: "bg-sky-50 text-sky-700" },
  gain: { icon: Gift, tile: "bg-amber-50 text-amber-700" },
  info: { icon: Info, tile: "bg-slate-100 text-slate-700" },
};

/**
 * Cloche des notifications (voyageurs et équipe). « dark » : sur un en-tête
 * bleu nuit ; « light » : sur fond clair (espace équipe).
 */
export function NotificationBell({
  tone = "dark",
  className,
}: {
  tone?: "dark" | "light";
  className?: string;
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data } = useNotifications(user?.id);
  const items = data ?? [];
  const unread = items.filter((n) => !n.read_at).length;

  const [open, setOpen] = useState(false);
  // Garde la pastille des notifications non lues pendant que la liste est ouverte.
  const [unreadShown, setUnreadShown] = useState<Set<string>>(new Set());

  const markRead = useMutation({
    mutationFn: async (ids: string[]) => {
      const { error } = await supabase
        .from("notifications")
        .update({ read_at: new Date().toISOString() })
        .in("id", ids);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notificationsQueryKey(user?.id) }),
  });

  if (!user) return null;

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      const ids = items.filter((n) => !n.read_at).map((n) => n.id);
      setUnreadShown(new Set(ids));
      if (ids.length > 0) markRead.mutate(ids);
    }
  };

  const openItem = (n: AppNotification) => {
    setOpen(false);
    if (n.link?.startsWith("/")) void navigate({ to: n.link as never });
  };

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        aria-label={
          unread > 0 ? `Notifications, ${unread} non lue${unread > 1 ? "s" : ""}` : "Notifications"
        }
        className={cn(
          "relative grid size-11 shrink-0 place-items-center rounded-[14px] transition-colors",
          tone === "dark"
            ? "border border-kb-line bg-kb-ink-2 text-white hover:bg-kb-line"
            : "size-10 rounded-[12px] bg-white text-[#121317] shadow-[0_1px_3px_rgba(14,15,19,0.08)]",
          className,
        )}
      >
        <Bell className="size-5" />
        {unread > 0 && (
          <span
            className={cn(
              "absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-kb-yellow px-1 text-[10px] font-extrabold text-kb-ink ring-2",
              tone === "dark" ? "ring-kb-ink" : "ring-white",
            )}
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-[18px] p-0"
      >
        <p className="border-b border-border px-4 py-3 text-sm font-extrabold">Notifications</p>
        {items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
            <BellOff className="size-6 text-muted-foreground" />
            <p className="text-xs font-semibold text-muted-foreground">
              Aucune notification pour le moment. Vos confirmations et rappels de départ
              apparaîtront ici.
            </p>
          </div>
        ) : (
          <ul className="max-h-[min(26rem,70vh)] divide-y divide-border overflow-y-auto">
            {items.map((n) => {
              const style = KIND_STYLE[n.kind] ?? KIND_STYLE["info"]!;
              const Icon = style.icon;
              const fresh = unreadShown.has(n.id) || !n.read_at;
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => openItem(n)}
                    className={cn(
                      "flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60",
                      fresh && "bg-amber-50/60",
                      !n.link && "cursor-default",
                    )}
                  >
                    <span
                      className={cn(
                        "grid size-9 shrink-0 place-items-center rounded-[12px]",
                        style.tile,
                      )}
                    >
                      <Icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start gap-2">
                        <span className="flex-1 text-[13px] font-extrabold leading-tight">
                          {n.title}
                        </span>
                        {fresh && (
                          <span className="mt-1 size-2 shrink-0 rounded-full bg-kb-yellow" />
                        )}
                      </span>
                      {n.body && (
                        <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">
                          {n.body}
                        </span>
                      )}
                      <span className="mt-1 block text-[11px] font-semibold text-muted-foreground/70">
                        {timeAgo(n.created_at)}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
