import { findStopForBoarding, type IntermediateStop } from "@/lib/student-shared";

export type BoardingTrip = {
  from_label: string;
  pickup?: string | null;
  departure_at: string;
  stops?: IntermediateStop[] | null;
};

export type BoardingGroup<T> = {
  key: string;
  city: string;
  place: string;
  time: string;
  seats: number;
  passengers: T[];
};

const norm = (s: string) => s.trim().toLowerCase();

/** « Mbour (Croisement Saly · ⏰ 10:00) » → l'escale de Mbour. */
function stopOf(stops: IntermediateStop[], pickupStop: string) {
  const city = norm(pickupStop.split(" (")[0] ?? "");
  return stops.find((s) => norm(s.city) === city) ?? findStopForBoarding(stops, pickupStop);
}

/**
 * Regroupe les voyageurs d'un départ par lieu de montée : d'abord le lieu de
 * départ (ceux qui n'ont pas choisi d'escale), puis les escales dans l'ordre
 * du trajet. Noms par ordre alphabétique dans chaque groupe.
 */
export function groupByBoarding<T extends { name: string; seats?: number; pickupStop?: string | null | undefined }>(
  passengers: T[],
  trip: BoardingTrip,
): BoardingGroup<T>[] {
  const stops = trip.stops ?? [];
  const empty = (key: string, city: string, place: string, time: string): BoardingGroup<T> => ({
    key,
    city: city.trim(),
    place: place.trim(),
    time: time.trim(),
    seats: 0,
    passengers: [],
  });

  const start = empty(
    "depart",
    trip.from_label,
    trip.pickup ?? "",
    new Date(trip.departure_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Dakar" }),
  );
  const byStop = new Map(stops.map((s) => [s.id, empty(`stop-${s.id}`, s.city, s.pickup, s.time_offset ?? "")]));
  // Escale retirée du départ après la réservation : on garde le libellé du billet
  const others = new Map<string, BoardingGroup<T>>();

  for (const p of passengers) {
    const label = p.pickupStop?.replace(/⏰\s*/g, "").trim();
    let group = start;
    if (label) {
      const stop = stopOf(stops, label);
      const known = stop && byStop.get(stop.id);
      if (known) group = known;
      else if (norm(label) !== norm(trip.from_label) && norm(label) !== norm(trip.pickup ?? "")) {
        const key = norm(label);
        group = others.get(key) ?? empty(`autre-${key}`, label, "", "");
        others.set(key, group);
      }
    }
    group.passengers.push(p);
    group.seats += p.seats || 1;
  }

  const groups = [start, ...byStop.values(), ...others.values()].filter((g) => g.passengers.length > 0);
  for (const g of groups) g.passengers.sort((a, b) => a.name.localeCompare(b.name, "fr", { sensitivity: "base" }));
  return groups;
}
