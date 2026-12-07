import { useState, useCallback, useMemo } from 'react';
import { BusDoor, BusLayout, BusPreset, BusSeat, SeatCategory } from '../types';
import { BUS_PRESETS } from '../presets';
import { reconcileSeatIds, reservedSeatsBroken } from '@/lib/seat-layout';

export type SelectedElement =
  | { type: 'seat'; id: string }
  | { type: 'door'; id: string }
  | { type: 'driver' }
  | null;

/** Résultat d'une action refusée : le message à montrer, sinon null. */
export type StudioError = string | null;

const SEAT_W = 55;
const SEAT_H = 60;
const ROW_GAP = 8;
const MIN_W = 320;
const MAX_W = 600;
const MIN_H = 480;
const MAX_H = 1600;
const MAX_SEATS = 150;
const HISTORY_LIMIT = 60;

function generateId(prefix = 'seat'): string {
  return `${prefix}_` + Math.random().toString(36).substring(2, 11);
}

function snap(val: number, gridSize: number, enabled: boolean): number {
  if (!enabled || gridSize <= 1) return Math.round(val);
  return Math.round(val / gridSize) * gridSize;
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

const numberText = (n: BusSeat['number']) => String(n ?? '').trim();

/** Colonnes d'une rangée de 4 (2 + couloir + 2), selon la largeur du bus. */
const rowColumns = (width: number) => [35, 100, width - 165, width - 100];

/** Haut de la prochaine rangée, sous les sièges existants. */
function nextRowY(layout: BusLayout): number {
  const driverBottom = layout.driverArea.y + layout.driverArea.height;
  const seatsBottom = layout.seats.reduce((max, s) => Math.max(max, s.y + s.height), 0);
  const base = layout.seats.length > 0 ? seatsBottom + ROW_GAP : Math.max(140, driverBottom + 30);
  return snap(base, layout.gridSize, layout.snapToGrid);
}

/** Agrandit le bus si des éléments dépassent à l'arrière. */
function fitHeight(layout: BusLayout): BusLayout {
  const bottom = Math.max(
    ...layout.seats.map((s) => s.y + s.height),
    ...layout.doors.map((d) => d.y + d.height),
    layout.driverArea.y + layout.driverArea.height,
  );
  const needed = clamp(bottom + 50, MIN_H, MAX_H);
  return needed > layout.height ? { ...layout, height: needed } : layout;
}

/** Numéros libres (1, 2, 3…) qui ne sont pas déjà pris. */
function freeNumbers(taken: Iterable<string>, count: number): number[] {
  const used = new Set(taken);
  const out: number[] = [];
  for (let n = 1; out.length < count; n++) if (!used.has(String(n))) out.push(n);
  return out;
}

function normalizeLayout(source: BusLayout): BusLayout {
  return {
    ...source,
    id: source.id || generateId('layout'),
    name: source.name || 'Mon bus',
    type: source.type || 'custom',
    seats: (source.seats || []).map((s, idx) => ({
      ...s,
      id: s.id || generateId(),
      number: s.number ?? idx + 1,
      category: s.category || 'standard',
      status: 'available',
    })),
    doors: (source.doors || []).map((d) => ({ ...d, id: d.id || generateId('door') })),
    driverArea: source.driverArea || { x: 35, y: 35, width: 95, height: 75, label: 'Chauffeur' },
    showGrid: source.showGrid ?? true,
    snapToGrid: source.snapToGrid ?? true,
    gridSize: source.gridSize ?? 15,
    capacity: (source.seats || []).length,
  };
}

function layoutFromPreset(preset: BusPreset): BusLayout {
  return normalizeLayout({
    id: generateId('layout'),
    name: preset.name,
    type: preset.id === 'hiace-15' ? 'minibus' : preset.id === 'tata-vip-50' ? 'standard' : 'custom',
    capacity: preset.seats.length,
    width: preset.width,
    height: preset.height,
    seats: preset.seats.map((s, idx) => ({ ...s, id: generateId(), number: s.number ?? idx + 1 })),
    doors: preset.doors.map((d) => ({ ...d, id: generateId('door') })),
    driverArea: { ...preset.driverArea },
    showGrid: true,
    snapToGrid: true,
    gridSize: 15,
  });
}

type History = {
  layout: BusLayout;
  past: BusLayout[];
  future: BusLayout[];
  /** Regroupe les petites modifications successives (saisie, glisser) en une seule étape. */
  lastKey: string | null;
  lastAt: number;
};

/**
 * État du Studio : plan du bus, sélection, annuler / rétablir.
 *
 * `lockedSeatIds` : sièges déjà réservés sur le voyage. Ils ne peuvent être
 * ni supprimés ni renumérotés (le serveur le refuserait aussi).
 */
export function useBusStudio(initial?: string | BusLayout, options: { lockedSeatIds?: string[] | undefined } = {}) {
  const [state, setState] = useState<History>(() => {
    const layout =
      initial && typeof initial === 'object' && Array.isArray(initial.seats)
        ? normalizeLayout(initial)
        : layoutFromPreset(
            BUS_PRESETS.find((p) => p.id === (typeof initial === 'string' ? initial : 'tata-vip-50')) ??
              BUS_PRESETS[0]!,
          );
    return { layout, past: [], future: [], lastKey: null, lastAt: 0 };
  });
  const [selectedElement, setSelectedElement] = useState<SelectedElement>(null);

  const layout = state.layout;
  const lockedKey = (options.lockedSeatIds ?? []).join('|');
  const lockedIds = useMemo(() => new Set(options.lockedSeatIds ?? []), [lockedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Applique une modification au plan et l'ajoute à l'historique. */
  const change = useCallback((fn: (l: BusLayout) => BusLayout, key?: string) => {
    setState((s) => {
      const next = fn(s.layout);
      if (next === s.layout) return s;
      const now = Date.now();
      const coalesce =
        !!key && s.lastKey === key && (key.startsWith('drag') || now - s.lastAt < 1200);
      const withCapacity = { ...next, capacity: next.seats.length };
      return {
        layout: withCapacity,
        past: coalesce ? s.past : [...s.past.slice(-(HISTORY_LIMIT - 1)), s.layout],
        future: [],
        lastKey: key ?? null,
        lastAt: now,
      };
    });
  }, []);

  const undo = useCallback(() => {
    setState((s) => {
      const previous = s.past[s.past.length - 1];
      if (!previous) return s;
      return { layout: previous, past: s.past.slice(0, -1), future: [s.layout, ...s.future], lastKey: null, lastAt: 0 };
    });
  }, []);

  const redo = useCallback(() => {
    setState((s) => {
      const [next, ...rest] = s.future;
      if (!next) return s;
      return { layout: next, past: [...s.past, s.layout], future: rest, lastKey: null, lastAt: 0 };
    });
  }, []);

  /** Termine un glisser : le prochain glisser sera une nouvelle étape d'annulation. */
  const endDrag = useCallback(() => {
    setState((s) => (s.lastKey ? { ...s, lastKey: null } : s));
  }, []);

  // ---------- Sièges ----------

  const addSeat = useCallback((category: SeatCategory = 'standard') => {
    const id = generateId();
    change((l) => {
      if (l.seats.length >= MAX_SEATS) return l;
      const [num] = freeNumbers(l.seats.map((s) => numberText(s.number)), 1);
      const seat: BusSeat = {
        id,
        number: num!,
        x: snap(l.width / 2 - SEAT_W / 2, l.gridSize, l.snapToGrid),
        y: nextRowY(l),
        width: SEAT_W,
        height: SEAT_H,
        category,
        status: 'available',
      };
      return fitHeight({ ...l, seats: [...l.seats, seat] });
    });
    setSelectedElement({ type: 'seat', id });
  }, [change]);

  const addRow = useCallback(() => {
    change((l) => {
      if (l.seats.length + 4 > MAX_SEATS) return l;
      const y = nextRowY(l);
      const numbers = freeNumbers(l.seats.map((s) => numberText(s.number)), 4);
      const cats: SeatCategory[] = ['window', 'aisle', 'aisle', 'window'];
      const row = rowColumns(l.width).map((x, i) => ({
        id: generateId(),
        number: numbers[i]!,
        x,
        y,
        width: SEAT_W,
        height: SEAT_H,
        category: cats[i]!,
        status: 'available' as const,
      }));
      return fitHeight({ ...l, seats: [...l.seats, ...row] });
    });
  }, [change]);

  /** Le bus aura exactement `target` places : rangées de 4 ajoutées à l'arrière, ou derniers sièges libres retirés. */
  const fillCapacity = useCallback((target: number): StudioError => {
    const count = clamp(Math.round(target), 1, MAX_SEATS);
    const current = layout.seats.length;
    if (count < current) {
      const removable = layout.seats.filter((s) => !lockedIds.has(s.id));
      if (current - count > removable.length) {
        return `Impossible de descendre à ${count} place${count > 1 ? "s" : ""} : ${lockedIds.size} sièges sont déjà réservés.`;
      }
    }
    change((l) => {
      if (count === l.seats.length) return l;
      if (count < l.seats.length) {
        // On retire d'abord les sièges du fond (puis les plus à droite), jamais un siège réservé
        const order = l.seats
          .map((s, i) => ({ s, i }))
          .filter(({ s }) => !lockedIds.has(s.id))
          .sort((a, b) => b.s.y - a.s.y || b.s.x - a.s.x);
        const drop = new Set(order.slice(0, l.seats.length - count).map(({ s }) => s.id));
        return { ...l, seats: l.seats.filter((s) => !drop.has(s.id)) };
      }
      const needed = count - l.seats.length;
      const numbers = freeNumbers(l.seats.map((s) => numberText(s.number)), needed);
      const cols = rowColumns(l.width);
      const cats: SeatCategory[] = ['window', 'aisle', 'aisle', 'window'];
      const startY = nextRowY(l);
      const added: BusSeat[] = numbers.map((num, i) => ({
        id: generateId(),
        number: num,
        x: cols[i % 4]!,
        y: startY + Math.floor(i / 4) * (SEAT_H + ROW_GAP),
        width: SEAT_W,
        height: SEAT_H,
        category: cats[i % 4]!,
        status: 'available',
      }));
      return fitHeight({ ...l, seats: [...l.seats, ...added] });
    });
    setSelectedElement(null);
    return null;
  }, [change, layout.seats, lockedIds]);

  const moveSeat = useCallback((id: string, rawX: number, rawY: number) => {
    change((l) => {
      const seat = l.seats.find((s) => s.id === id);
      if (!seat) return l;
      const x = clamp(snap(rawX, l.gridSize, l.snapToGrid), 10, l.width - seat.width - 10);
      const y = clamp(snap(rawY, l.gridSize, l.snapToGrid), 10, l.height - seat.height - 10);
      if (x === seat.x && y === seat.y) return l;
      return { ...l, seats: l.seats.map((s) => (s.id === id ? { ...s, x, y } : s)) };
    }, `drag:${id}`);
  }, [change]);

  const updateSeat = useCallback((id: string, updates: Partial<BusSeat>) => {
    const safe = { ...updates };
    if (lockedIds.has(id)) delete safe.number; // numéro d'un siège réservé : verrouillé
    if (Object.keys(safe).length === 0) return;
    change(
      (l) => ({ ...l, seats: l.seats.map((s) => (s.id === id ? { ...s, ...safe } : s)) }),
      `seat:${id}:${Object.keys(safe).join(',')}`,
    );
  }, [change, lockedIds]);

  const duplicateSeat = useCallback((id: string) => {
    const newId = generateId();
    change((l) => {
      const seat = l.seats.find((s) => s.id === id);
      if (!seat || l.seats.length >= MAX_SEATS) return l;
      const [num] = freeNumbers(l.seats.map((s) => numberText(s.number)), 1);
      const x = seat.x + seat.width + 10 <= l.width - seat.width - 10 ? seat.x + seat.width + 10 : seat.x;
      const y = x === seat.x ? Math.min(seat.y + seat.height + ROW_GAP, MAX_H) : seat.y;
      return fitHeight({ ...l, seats: [...l.seats, { ...seat, id: newId, number: num!, x, y }] });
    });
    setSelectedElement({ type: 'seat', id: newId });
  }, [change]);

  const deleteSeat = useCallback((id: string): StudioError => {
    if (lockedIds.has(id)) return 'Ce siège est déjà réservé : il ne peut pas être supprimé.';
    change((l) => ({ ...l, seats: l.seats.filter((s) => s.id !== id) }));
    setSelectedElement(null);
    return null;
  }, [change, lockedIds]);

  /** Numérote de l'avant vers l'arrière, de gauche à droite. Les sièges réservés gardent leur numéro. */
  const renumberSeats = useCallback(() => {
    change((l) => {
      const rowHeight = 40;
      const sorted = [...l.seats].sort((a, b) => {
        const rowDiff = Math.floor(a.y / rowHeight) - Math.floor(b.y / rowHeight);
        return rowDiff !== 0 ? rowDiff : a.x - b.x;
      });
      const lockedNumbers = l.seats.filter((s) => lockedIds.has(s.id)).map((s) => numberText(s.number));
      const numbers = freeNumbers(lockedNumbers, l.seats.length);
      let next = 0;
      const byId = new Map<string, BusSeat['number']>();
      for (const s of sorted) byId.set(s.id, lockedIds.has(s.id) ? s.number : numbers[next++]!);
      return { ...l, seats: l.seats.map((s) => ({ ...s, number: byId.get(s.id)! })) };
    });
  }, [change, lockedIds]);

  /** Retire tous les sièges libres (les sièges réservés restent). */
  const clearSeats = useCallback(() => {
    change((l) => ({ ...l, seats: l.seats.filter((s) => lockedIds.has(s.id)) }));
    setSelectedElement(null);
  }, [change, lockedIds]);

  // ---------- Portes et chauffeur ----------

  const addDoor = useCallback((side: 'left' | 'right' = 'right') => {
    const door: BusDoor = {
      id: generateId('door'),
      x: side === 'right' ? layout.width - 70 : 15,
      y: snap(layout.height / 2, layout.gridSize, layout.snapToGrid),
      width: 55,
      height: 45,
      side,
      label: 'Porte',
    };
    change((l) => ({ ...l, doors: [...l.doors, door] }));
    setSelectedElement({ type: 'door', id: door.id });
  }, [change, layout.width, layout.height, layout.gridSize, layout.snapToGrid]);

  const moveDoor = useCallback((id: string, rawX: number, rawY: number) => {
    change((l) => {
      const door = l.doors.find((d) => d.id === id);
      if (!door) return l;
      const x = clamp(snap(rawX, l.gridSize, l.snapToGrid), 0, l.width - door.width);
      const y = clamp(snap(rawY, l.gridSize, l.snapToGrid), 0, l.height - door.height);
      if (x === door.x && y === door.y) return l;
      const side: BusDoor['side'] = x + door.width / 2 < l.width / 2 ? 'left' : 'right';
      return { ...l, doors: l.doors.map((d) => (d.id === id ? { ...d, x, y, side } : d)) };
    }, `drag:${id}`);
  }, [change]);

  const updateDoor = useCallback((id: string, updates: Partial<BusDoor>) => {
    change(
      (l) => ({ ...l, doors: l.doors.map((d) => (d.id === id ? { ...d, ...updates } : d)) }),
      `door:${id}`,
    );
  }, [change]);

  const deleteDoor = useCallback((id: string) => {
    change((l) => ({ ...l, doors: l.doors.filter((d) => d.id !== id) }));
    setSelectedElement(null);
  }, [change]);

  const moveDriver = useCallback((rawX: number, rawY: number) => {
    change((l) => {
      const d = l.driverArea;
      const x = clamp(snap(rawX, l.gridSize, l.snapToGrid), 10, l.width - d.width - 10);
      const y = clamp(snap(rawY, l.gridSize, l.snapToGrid), 10, l.height - d.height - 10);
      if (x === d.x && y === d.y) return l;
      return { ...l, driverArea: { ...d, x, y } };
    }, 'drag:driver');
  }, [change]);

  /** Déplace l'élément choisi d'un cran (flèches du clavier). */
  const nudgeSelected = useCallback((dx: number, dy: number) => {
    const step = layout.snapToGrid ? layout.gridSize : 1;
    const sel = selectedElement;
    if (!sel) return;
    if (sel.type === 'seat') {
      const s = layout.seats.find((x) => x.id === sel.id);
      if (s) moveSeat(s.id, s.x + dx * step, s.y + dy * step);
    } else if (sel.type === 'door') {
      const d = layout.doors.find((x) => x.id === sel.id);
      if (d) moveDoor(d.id, d.x + dx * step, d.y + dy * step);
    } else {
      moveDriver(layout.driverArea.x + dx * step, layout.driverArea.y + dy * step);
    }
  }, [layout, selectedElement, moveSeat, moveDoor, moveDriver]);

  // ---------- Bus ----------

  const renameBus = useCallback((name: string) => {
    change((l) => ({ ...l, name }), 'name');
  }, [change]);

  /** Largeur et longueur du plan, sans jamais couper un élément. */
  const updateDimensions = useCallback((width: number, height: number) => {
    change((l) => {
      const right = Math.max(
        ...l.seats.map((s) => s.x + s.width + 10),
        ...l.doors.map((d) => d.x + d.width),
        l.driverArea.x + l.driverArea.width + 10,
      );
      const bottom = Math.max(
        ...l.seats.map((s) => s.y + s.height + 10),
        ...l.doors.map((d) => d.y + d.height),
        l.driverArea.y + l.driverArea.height + 10,
      );
      const w = clamp(Math.round(width), Math.max(MIN_W, right), MAX_W);
      const h = clamp(Math.round(height), Math.max(MIN_H, bottom), MAX_H);
      return w === l.width && h === l.height ? l : { ...l, width: w, height: h };
    }, 'dimensions');
  }, [change]);

  const toggleGrid = useCallback(() => change((l) => ({ ...l, showGrid: !l.showGrid })), [change]);
  const toggleSnap = useCallback(() => change((l) => ({ ...l, snapToGrid: !l.snapToGrid })), [change]);

  /**
   * Remplace le plan par un modèle. Les sièges qui portent le même numéro
   * gardent leur identifiant ; refusé si un siège réservé disparaissait.
   */
  const replaceLayout = useCallback((next: BusLayout): StudioError => {
    const reconciled = reconcileSeatIds(layout, normalizeLayout(next));
    const broken = reservedSeatsBroken(layout, reconciled, lockedIds);
    if (broken.length > 0) {
      return `Ce modèle n'a pas les sièges N° ${broken.join(', ')}, déjà réservés sur ce voyage.`;
    }
    change(() => reconciled);
    setSelectedElement(null);
    return null;
  }, [change, layout, lockedIds]);

  const loadPreset = useCallback((preset: BusPreset) => replaceLayout(layoutFromPreset(preset)), [replaceLayout]);
  const loadLayout = useCallback((l: BusLayout) => replaceLayout(l), [replaceLayout]);

  // ---------- Contrôles ----------

  const selectedSeat = useMemo(() => {
    if (selectedElement?.type !== 'seat') return null;
    return layout.seats.find((s) => s.id === selectedElement.id) ?? null;
  }, [selectedElement, layout.seats]);

  const selectedDoor = useMemo(() => {
    if (selectedElement?.type !== 'door') return null;
    return layout.doors.find((d) => d.id === selectedElement.id) ?? null;
  }, [selectedElement, layout.doors]);

  /** Sièges qui se chevauchent. */
  const overlappingIds = useMemo(() => {
    const out = new Set<string>();
    const seats = layout.seats;
    for (let i = 0; i < seats.length; i++) {
      for (let j = i + 1; j < seats.length; j++) {
        const a = seats[i]!;
        const b = seats[j]!;
        // 4 px de tolérance : des sièges collés ne comptent pas
        if (a.x + a.width - 4 > b.x && b.x + b.width - 4 > a.x && a.y + a.height - 4 > b.y && b.y + b.height - 4 > a.y) {
          out.add(a.id);
          out.add(b.id);
        }
      }
    }
    return out;
  }, [layout.seats]);

  /** Sièges sans numéro ou dont le numéro est en double. */
  const duplicateNumberIds = useMemo(() => {
    const byNumber = new Map<string, string[]>();
    for (const s of layout.seats) {
      const n = numberText(s.number);
      byNumber.set(n, [...(byNumber.get(n) ?? []), s.id]);
    }
    const out = new Set<string>();
    for (const [n, ids] of byNumber) if (n === '' || ids.length > 1) ids.forEach((id) => out.add(id));
    return out;
  }, [layout.seats]);

  return {
    layout,
    selectedElement,
    setSelectedElement,
    selectedSeat,
    selectedDoor,
    lockedIds,
    overlappingIds,
    duplicateNumberIds,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    undo,
    redo,
    endDrag,
    addSeat,
    addRow,
    fillCapacity,
    moveSeat,
    updateSeat,
    duplicateSeat,
    deleteSeat,
    renumberSeats,
    clearSeats,
    addDoor,
    moveDoor,
    updateDoor,
    deleteDoor,
    moveDriver,
    nudgeSelected,
    renameBus,
    updateDimensions,
    toggleGrid,
    toggleSnap,
    loadPreset,
    loadLayout,
  };
}
