import {
  Armchair,
  Bus,
  Gift,
  LayoutDashboard,
  QrCode,
  Settings,
  Star,
  Ticket,
  Users,
  UsersRound,
  Wallet,
} from "lucide-react";
import type { ComponentType } from "react";
import type { Permission } from "@/lib/staff-roles";

export type NavItem = {
  label: string;
  /** Libellé court pour la barre du bas sur téléphone */
  short: string;
  icon: ComponentType<{ className?: string }>;
  to: string;
  permission: Permission;
};

/** Menu de l'espace King-Bus, par tâches. Chaque entrée n'apparaît qu'aux rôles autorisés. */
export const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: "Exploitation",
    items: [
      { label: "Aujourd'hui", short: "Aujourd'hui", icon: LayoutDashboard, to: "/organizer/dashboard", permission: "passengers" },
      { label: "Réservations", short: "Résa", icon: Ticket, to: "/organizer/bookings", permission: "bookings" },
      { label: "Départs", short: "Départs", icon: Bus, to: "/organizer/caravans", permission: "departures" },
      { label: "Voyageurs", short: "Voyageurs", icon: Users, to: "/organizer/passengers", permission: "passengers" },
      { label: "Scanner", short: "Scanner", icon: QrCode, to: "/organizer/scanner", permission: "scan" },
    ],
  },
  {
    title: "Gestion",
    items: [
      { label: "Caisse & recettes", short: "Caisse", icon: Wallet, to: "/organizer/payments", permission: "finance" },
      { label: "Gains voyageurs", short: "Gains", icon: Gift, to: "/organizer/gains", permission: "finance" },
      { label: "Avis des voyageurs", short: "Avis", icon: Star, to: "/organizer/reputation", permission: "reviews" },
      { label: "Studio Bus", short: "Studio", icon: Armchair, to: "/organizer/studio", permission: "departures" },
    ],
  },
  {
    title: "Compagnie",
    items: [
      { label: "Équipe", short: "Équipe", icon: UsersRound, to: "/organizer/team", permission: "team" },
      { label: "Paramètres", short: "Paramètres", icon: Settings, to: "/organizer/settings", permission: "settings" },
    ],
  },
];

export const NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

/** Ordre de priorité de la barre du bas sur téléphone (4 entrées + « Plus »). */
export const MOBILE_PRIORITY = [
  "/organizer/dashboard",
  "/organizer/scanner",
  "/organizer/bookings",
  "/organizer/passengers",
  "/organizer/payments",
  "/organizer/caravans",
];

/** Permission requise pour une adresse de l'espace (null : libre pour toute l'équipe). */
export function permissionForPath(pathname: string): Permission | null {
  const item = NAV_ITEMS.find((i) => pathname === i.to || pathname.startsWith(i.to + "/"));
  return item?.permission ?? null;
}
