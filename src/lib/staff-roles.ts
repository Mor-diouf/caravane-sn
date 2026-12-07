/**
 * Rôles de l'équipe King-Bus et ce que chacun peut faire.
 * Partagé par le serveur (contrôle) et l'interface (menu, boutons).
 *
 * Les rôles réutilisent les valeurs déjà enregistrées dans la base
 * (enum team_role) : manager, support, scanner, finance.
 */

export type StaffRole = "direction" | "agence" | "controleur" | "comptable";

export type Permission =
  /** Créer, modifier, publier, supprimer des départs ; Studio et modèles de bus */
  | "departures"
  /** Valider, annuler, supprimer des réservations */
  | "bookings"
  /** Vendre des places au guichet */
  | "guichet"
  /** Voir les départs et la liste des voyageurs */
  | "passengers"
  /** Scanner les billets à l'embarquement */
  | "scan"
  /** Voir la caisse et les recettes */
  | "finance"
  /** Gérer l'équipe */
  | "team"
  /** Modifier les paramètres de la compagnie */
  | "settings"
  /** Voir les avis des voyageurs */
  | "reviews";

export const ROLE_PERMISSIONS: Record<StaffRole, Permission[]> = {
  direction: ["departures", "bookings", "guichet", "passengers", "scan", "finance", "team", "settings", "reviews"],
  agence: ["departures", "bookings", "guichet", "passengers", "scan", "reviews"],
  controleur: ["passengers", "scan"],
  comptable: ["passengers", "finance"],
};

export const ROLE_LABELS: Record<StaffRole, string> = {
  direction: "Direction",
  agence: "Chef d'agence",
  controleur: "Contrôleur",
  comptable: "Comptable",
};

export const ROLE_DESCRIPTIONS: Record<StaffRole, string> = {
  direction: "Accès complet : départs, réservations, guichet, caisse, équipe et paramètres.",
  agence: "Départs, réservations, guichet, voyageurs, scanner et avis.",
  controleur: "Scanner les billets et consulter la liste des voyageurs.",
  comptable: "Caisse, recettes et liste des voyageurs.",
};

/** Valeur enregistrée dans organizer_members.role pour chaque rôle. */
export const ROLE_TO_DB: Record<StaffRole, "manager" | "support" | "scanner" | "finance"> = {
  direction: "manager",
  agence: "support",
  controleur: "scanner",
  comptable: "finance",
};

export function roleFromDb(value: string | null | undefined): StaffRole | null {
  switch (value) {
    case "manager":
    case "owner":
      return "direction";
    case "support":
      return "agence";
    case "scanner":
      return "controleur";
    case "finance":
      return "comptable";
    default:
      return null;
  }
}

export const can = (role: StaffRole | null | undefined, permission: Permission) =>
  !!role && ROLE_PERMISSIONS[role].includes(permission);

export const PERMISSION_LABELS: Record<Permission, string> = {
  departures: "gérer les départs",
  bookings: "gérer les réservations",
  guichet: "vendre au guichet",
  passengers: "voir les voyageurs",
  scan: "scanner les billets",
  finance: "voir la caisse",
  team: "gérer l'équipe",
  settings: "modifier les paramètres",
  reviews: "voir les avis",
};
