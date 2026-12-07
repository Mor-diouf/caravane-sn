import React, { useRef } from 'react';
import { Accessibility, Crown, Lock, LogIn } from 'lucide-react';
import type { BusLayout } from '../types';
import type { SelectedElement } from '../hooks/useBusStudio';
import { cn } from '@/lib/utils';

/** Volant (vue du dessus), identique au plan des voyageurs. */
export function SteeringWheel({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden className={className}>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M12 3v6.5M4.2 15.5l5.6-2.3M19.8 15.5l-5.6-2.3" />
    </svg>
  );
}

type Drag = {
  kind: 'seat' | 'door' | 'driver';
  id?: string;
  pointerId: number;
  startX: number;
  startY: number;
  origX: number;
  origY: number;
  moved: boolean;
};

interface StudioCanvasProps {
  layout: BusLayout;
  scale: number;
  selectedElement: SelectedElement;
  onSelect: (elem: SelectedElement) => void;
  onMoveSeat: (id: string, x: number, y: number) => void;
  onMoveDoor: (id: string, x: number, y: number) => void;
  onMoveDriver: (x: number, y: number) => void;
  onDragEnd: () => void;
  /** Élément touché sans être déplacé (ouvre ses propriétés sur téléphone). */
  onTap?: () => void;
  lockedIds: Set<string>;
  warningIds: Set<string>;
}

/**
 * Plan du bus à éditer, vu de dessus (même rendu que le plan des voyageurs).
 * Sièges, portes et poste chauffeur se déplacent à la souris ou au doigt.
 */
export const StudioCanvas: React.FC<StudioCanvasProps> = ({
  layout,
  scale,
  selectedElement,
  onSelect,
  onMoveSeat,
  onMoveDoor,
  onMoveDriver,
  onDragEnd,
  onTap,
  lockedIds,
  warningIds,
}) => {
  const drag = useRef<Drag | null>(null);

  const start = (e: React.PointerEvent, d: Omit<Drag, 'pointerId' | 'startX' | 'startY' | 'moved'>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { ...d, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, moved: false };
    onSelect(d.kind === 'driver' ? { type: 'driver' } : { type: d.kind, id: d.id! });
  };

  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 6) return;
    d.moved = true;
    // Les déplacements à l'écran sont divisés par le zoom
    const x = d.origX + (e.clientX - d.startX) / scale;
    const y = d.origY + (e.clientY - d.startY) / scale;
    if (d.kind === 'seat') onMoveSeat(d.id!, x, y);
    else if (d.kind === 'door') onMoveDoor(d.id!, x, y);
    else onMoveDriver(x, y);
  };

  const end = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drag.current = null;
    if (d.moved) onDragEnd();
    else if (e.type === 'pointerup') onTap?.();
  };

  const isSelected = (type: 'seat' | 'door', id: string) =>
    selectedElement?.type === type && selectedElement.id === id;

  const handlers = { onPointerMove: move, onPointerUp: end, onPointerCancel: end };
  const driver = layout.driverArea;
  const grid = Math.max(layout.gridSize, 5);

  return (
    <div style={{ width: layout.width * scale, height: layout.height * scale }} className="relative shrink-0">
      <div
        className="absolute left-0 top-0 origin-top-left"
        style={{ width: layout.width, height: layout.height, transform: `scale(${scale})` }}
      >
        <div
          onPointerDown={() => onSelect(null)}
          className="relative h-full w-full overflow-hidden rounded-[44px] border-2 border-[#D5D8DF] bg-white shadow-[0_10px_30px_rgba(14,15,19,0.10)]"
          style={
            layout.showGrid
              ? {
                  backgroundImage: 'radial-gradient(circle, #C9CDD6 1.2px, transparent 1.3px)',
                  backgroundSize: `${grid}px ${grid}px`,
                }
              : undefined
          }
        >
          {/* Avant du bus */}
          <div className="pointer-events-none absolute inset-x-8 top-0 flex h-10 items-center justify-center border-b border-dashed border-[#D5D8DF] bg-white/80">
            <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#5B6070]">Avant du bus</span>
          </div>

          {/* Poste chauffeur */}
          <div
            role="button"
            aria-label="Poste chauffeur"
            onPointerDown={(e) => start(e, { kind: 'driver', origX: driver.x, origY: driver.y })}
            {...handlers}
            className={cn(
              'absolute flex cursor-grab touch-none select-none flex-col items-center justify-center gap-0.5 rounded-[14px] bg-[#F3F4F6] text-[#5B6070] active:cursor-grabbing',
              selectedElement?.type === 'driver' && 'ring-[3px] ring-kb-yellow ring-offset-2',
            )}
            style={{ left: driver.x, top: driver.y, width: driver.width, height: driver.height }}
          >
            <SteeringWheel className="size-7" />
            <span className="text-[9px] font-bold uppercase tracking-wider">Chauffeur</span>
          </div>

          {/* Portes */}
          {layout.doors.map((door) => (
            <div
              key={door.id}
              role="button"
              aria-label={door.label || 'Porte'}
              onPointerDown={(e) => start(e, { kind: 'door', id: door.id, origX: door.x, origY: door.y })}
              {...handlers}
              className={cn(
                'absolute flex cursor-grab touch-none select-none flex-col items-center justify-center gap-0.5 rounded-[10px] border-2 border-dashed border-[#C4C8D0] bg-[#F3F4F6] text-[#5B6070] active:cursor-grabbing',
                isSelected('door', door.id) && 'ring-[3px] ring-kb-yellow ring-offset-2',
              )}
              style={{ left: door.x, top: door.y, width: door.width, height: door.height }}
            >
              <LogIn className="size-4" />
              <span className="max-w-full truncate px-1 text-[8px] font-bold uppercase">{door.label || 'Porte'}</span>
            </div>
          ))}

          {/* Sièges */}
          {layout.seats.map((seat) => {
            const selected = isSelected('seat', seat.id);
            const locked = lockedIds.has(seat.id);
            const warning = warningIds.has(seat.id);
            return (
              <div
                key={seat.id}
                role="button"
                aria-label={`Siège ${seat.number}${locked ? ', réservé' : ''}`}
                onPointerDown={(e) => start(e, { kind: 'seat', id: seat.id, origX: seat.x, origY: seat.y })}
                {...handlers}
                className={cn(
                  'absolute flex cursor-grab touch-none select-none flex-col items-center justify-center rounded-[12px] text-[15px] font-extrabold active:cursor-grabbing',
                  selected
                    ? 'bg-kb-ink text-kb-yellow shadow-[0_4px_12px_rgba(14,15,19,0.35)]'
                    : locked
                      ? 'border-[1.5px] border-[#E0B000] bg-[#FFF6D6] text-[#121317]'
                      : 'border-[1.5px] border-[#C4C8D0] bg-white text-[#121317] hover:border-kb-ink',
                  warning && !selected && 'border-2 border-red-500 bg-red-50',
                  warning && selected && 'ring-2 ring-red-500',
                )}
                style={{ left: seat.x + 3, top: seat.y + 3, width: seat.width - 6, height: seat.height - 6 }}
              >
                {String(seat.number ?? '').trim() || '?'}
                {seat.category === 'vip' && <Crown className="size-3" />}
                {seat.category === 'disabled' && <Accessibility className="size-3" />}
                {locked && (
                  <Lock
                    className={cn(
                      'absolute right-1 top-1 size-2.5',
                      selected ? 'text-kb-yellow' : 'text-[#8A6400]',
                    )}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
