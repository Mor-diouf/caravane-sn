/** Libellés et formats partagés de l'espace King-Bus. */

export type Status =
  | "pending"
  | "paid"
  | "confirmed"
  | "cancelled"
  | "refunded"
  | "boarded"
  | "no_show";

export const statusLabels: Record<Status, string> = {
  pending: "En attente",
  paid: "Payé",
  confirmed: "Confirmé",
  cancelled: "Annulé",
  refunded: "Remboursé",
  boarded: "Embarqué",
  no_show: "Absent",
};

export const statusTone: Record<Status, "success" | "warning" | "danger" | "info" | "neutral"> = {
  pending: "warning",
  paid: "info",
  confirmed: "success",
  cancelled: "danger",
  refunded: "neutral",
  boarded: "success",
  no_show: "danger",
};


export const fmt = (value: number) => new Intl.NumberFormat("fr-FR").format(value);
export const fcfa = (value: number) => `${fmt(value)} FCFA`;
export const pct = (part: number, total: number) => Math.round((part / total) * 100);
