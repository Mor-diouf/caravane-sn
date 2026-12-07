/**
 * Plan des sièges d'une caravane : règles partagées par le serveur.
 *
 * Les réservations retiennent l'identifiant (id) de chaque siège choisi.
 * Quand un organisateur modifie le plan ou applique un autre modèle, les
 * sièges reçoivent de nouveaux identifiants : sans précaution, les sièges
 * déjà vendus redeviendraient « libres » et pourraient être revendus.
 */

type AnySeat = { id?: unknown; number?: unknown; [key: string]: unknown };
type AnyLayout = { seats?: unknown; [key: string]: unknown } | null | undefined;

const seatsOf = (layout: AnyLayout): AnySeat[] =>
  layout && Array.isArray(layout.seats) ? (layout.seats as AnySeat[]) : [];

const idOf = (seat: AnySeat) => (typeof seat.id === "string" && seat.id ? seat.id : null);

/** Numéro affiché d'un siège, en texte ("12"), ou null s'il n'en a pas. */
export const seatNumberOf = (seat: AnySeat) => {
  const n = seat.number;
  if (n === null || n === undefined) return null;
  const text = String(n).trim();
  return text === "" ? null : text;
};

const freshId = () =>
  "seat_" + globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 12);

/**
 * Rend au nouveau plan les identifiants de l'ancien :
 * - un siège qui garde son identifiant le garde ;
 * - un siège nouveau reprend l'identifiant de l'ancien siège qui portait
 *   le même numéro (cas d'un modèle appliqué par-dessus l'ancien plan) ;
 * - chaque identifiant n'est utilisé qu'une fois.
 */
export function reconcileSeatIds<T extends AnyLayout>(oldLayout: AnyLayout, newLayout: T): T {
  const newSeats = seatsOf(newLayout);
  if (!newLayout || newSeats.length === 0) return newLayout;

  const oldSeats = seatsOf(oldLayout);
  const oldIds = new Set(oldSeats.map(idOf).filter((id): id is string => !!id));
  const oldIdByNumber = new Map<string, string>();
  for (const seat of oldSeats) {
    const id = idOf(seat);
    const num = seatNumberOf(seat);
    if (id && num && !oldIdByNumber.has(num)) oldIdByNumber.set(num, id);
  }

  // Les identifiants de l'ancien plan déjà repris tels quels par le nouveau
  const used = new Set<string>();
  const kept = newSeats.map((seat) => {
    const id = idOf(seat);
    if (id && oldIds.has(id) && !used.has(id)) {
      used.add(id);
      return true;
    }
    return false;
  });

  const seats = newSeats.map((seat, i) => {
    if (kept[i]) return seat;
    const num = seatNumberOf(seat);
    const previous = num ? oldIdByNumber.get(num) : undefined;
    if (previous && !used.has(previous)) {
      used.add(previous);
      return { ...seat, id: previous };
    }
    // Identifiant absent, en double, ou appartenant à un autre siège de l'ancien plan
    let id = idOf(seat);
    if (!id || used.has(id) || oldIds.has(id)) id = freshId();
    used.add(id);
    return { ...seat, id };
  });

  return { ...newLayout, seats };
}

/**
 * Sièges réservés que le nouveau plan supprimerait ou renumérote.
 * Seuls les sièges réservés présents dans l'ancien plan sont vérifiés.
 * Renvoie leurs numéros (ceux de l'ancien plan), triés.
 */
export function reservedSeatsBroken(
  oldLayout: AnyLayout,
  newLayout: AnyLayout,
  reservedIds: Iterable<string>,
): string[] {
  const reserved = new Set(reservedIds);
  if (reserved.size === 0) return [];

  const newById = new Map<string, AnySeat>();
  for (const seat of seatsOf(newLayout)) {
    const id = idOf(seat);
    if (id) newById.set(id, seat);
  }

  const broken: string[] = [];
  for (const seat of seatsOf(oldLayout)) {
    const id = idOf(seat);
    if (!id || !reserved.has(id)) continue;
    const after = newById.get(id);
    if (!after || seatNumberOf(after) !== seatNumberOf(seat)) {
      broken.push(seatNumberOf(seat) ?? id);
    }
  }
  return broken.sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));
}

/** Numéro affiché de chaque siège choisi (l'identifiant si le siège est introuvable). */
export function seatNumbersFor(layout: AnyLayout, seatIds: string[]): string[] {
  const byId = new Map<string, AnySeat>();
  for (const seat of seatsOf(layout)) {
    const id = idOf(seat);
    if (id) byId.set(id, seat);
  }
  return seatIds.map((id) => {
    const seat = byId.get(id);
    return (seat && seatNumberOf(seat)) ?? id;
  });
}

/**
 * Places restantes après un changement du nombre total de places :
 * les places déjà vendues restent vendues.
 * Lève une erreur si le nouveau total est inférieur aux places vendues.
 */
export function seatsLeftAfterResize(
  previous: { total_seats: number; seats_left: number },
  newTotal: number,
): number {
  const sold = Math.max(0, previous.total_seats - previous.seats_left);
  if (newTotal < sold) {
    throw new Error(
      `Impossible de passer à ${newTotal} places : ${sold} places sont déjà réservées sur ce voyage.`,
    );
  }
  return newTotal - sold;
}
