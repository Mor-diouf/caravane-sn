import React, { useEffect, useState } from 'react';
import {
  Accessibility,
  Armchair,
  Copy,
  Crown,
  DoorOpen,
  Eraser,
  FolderOpen,
  Grid3x3,
  Hash,
  Lock,
  Magnet,
  Rows3,
  Save,
  Trash2,
  TriangleAlert,
  Wand2,
} from 'lucide-react';
import type { BusDoor, BusLayout, BusSeat, SeatCategory } from '../types';
import type { SelectedElement } from '../hooks/useBusStudio';
import { cn } from '@/lib/utils';

// ---------- Petits éléments communs ----------

export function PanelSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5">
      <h3 className="text-[11px] font-extrabold uppercase tracking-[0.1em] text-[#5B6070]">{title}</h3>
      {children}
    </section>
  );
}

const toolButton =
  'flex items-center gap-2.5 rounded-2xl border border-[#E3E5EA] bg-white px-3 py-2.5 text-left text-[13px] font-bold text-[#121317] transition-colors hover:border-kb-ink disabled:cursor-not-allowed disabled:opacity-40';

function ToolButton({
  icon: Icon,
  label,
  hint,
  onClick,
  disabled,
  danger,
}: {
  icon: React.ElementType;
  label: string;
  hint?: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={cn(toolButton, danger && 'text-red-600 hover:border-red-500')}>
      <span
        className={cn(
          'grid size-8 shrink-0 place-items-center rounded-xl',
          danger ? 'bg-red-50 text-red-600' : 'bg-kb-ink text-kb-yellow',
        )}
      >
        <Icon className="size-4" />
      </span>
      <span className="min-w-0">
        <span className="block">{label}</span>
        {hint && <span className="block text-[11px] font-semibold text-[#5B6070]">{hint}</span>}
      </span>
    </button>
  );
}

function Toggle({ icon: Icon, label, on, onClick }: { icon: React.ElementType; label: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onClick}
      className="flex w-full items-center justify-between gap-3 rounded-2xl border border-[#E3E5EA] bg-white px-3 py-2.5 text-[13px] font-bold text-[#121317]"
    >
      <span className="flex items-center gap-2.5">
        <Icon className="size-4 text-[#5B6070]" />
        {label}
      </span>
      <span className={cn('relative h-6 w-10 rounded-full transition-colors', on ? 'bg-kb-ink' : 'bg-[#D5D8DF]')}>
        <span
          className={cn(
            'absolute top-1 size-4 rounded-full transition-all',
            on ? 'left-5 bg-kb-yellow' : 'left-1 bg-white',
          )}
        />
      </span>
    </button>
  );
}

const inputClass =
  'h-11 w-full rounded-xl border border-[#D5D8DF] bg-white px-3 text-sm font-bold text-[#121317] outline-none focus:border-kb-ink focus:ring-2 focus:ring-kb-yellow/60 disabled:bg-[#F3F4F6] disabled:text-[#8A8F9C]';

// ---------- Outils ----------

interface ToolsPanelProps {
  layout: BusLayout;
  lockedCount: number;
  onAddSeat: () => void;
  onAddRow: () => void;
  onAddDoor: () => void;
  onFillCapacity: (n: number) => void;
  onRenumber: () => void;
  onClear: () => void;
  onToggleGrid: () => void;
  onToggleSnap: () => void;
  onOpenLibrary: () => void;
  onSaveTemplate: () => void;
}

export function ToolsPanel({
  layout,
  lockedCount,
  onAddSeat,
  onAddRow,
  onAddDoor,
  onFillCapacity,
  onRenumber,
  onClear,
  onToggleGrid,
  onToggleSnap,
  onOpenLibrary,
  onSaveTemplate,
}: ToolsPanelProps) {
  const [target, setTarget] = useState(String(layout.seats.length));
  useEffect(() => setTarget(String(layout.seats.length)), [layout.seats.length]);
  const targetNumber = parseInt(target, 10);
  const canFill = Number.isFinite(targetNumber) && targetNumber >= 1 && targetNumber <= 150 && targetNumber !== layout.seats.length;

  return (
    <div className="space-y-6">
      <PanelSection title="Ajouter">
        <div className="grid gap-2">
          <ToolButton icon={Armchair} label="Un siège" hint="Placé à l'arrière, à déplacer" onClick={onAddSeat} />
          <ToolButton icon={Rows3} label="Une rangée de 4" hint="2 sièges + couloir + 2 sièges" onClick={onAddRow} />
          <ToolButton icon={DoorOpen} label="Une porte" onClick={onAddDoor} />
        </div>
      </PanelSection>

      <PanelSection title="Nombre de places">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (canFill) onFillCapacity(targetNumber);
          }}
        >
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={150}
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            aria-label="Nombre de places souhaité"
            className={cn(inputClass, 'w-24 text-center')}
          />
          <button
            type="submit"
            disabled={!canFill}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-kb-yellow px-3 text-[13px] font-extrabold text-kb-ink transition-[filter] hover:brightness-105 disabled:opacity-40"
          >
            <Wand2 className="size-4" /> Ajuster
          </button>
        </form>
        <p className="text-[11px] font-medium leading-snug text-[#5B6070]">
          Ajoute des rangées de 4 à l'arrière, ou retire les derniers sièges libres.
        </p>
      </PanelSection>

      <PanelSection title="Plan">
        <div className="grid gap-2">
          <Toggle icon={Grid3x3} label="Afficher la grille" on={layout.showGrid} onClick={onToggleGrid} />
          <Toggle icon={Magnet} label="Aligner sur la grille" on={layout.snapToGrid} onClick={onToggleSnap} />
          <ToolButton
            icon={Hash}
            label="Numéroter 1 → N"
            hint={lockedCount > 0 ? 'Les sièges réservés gardent leur numéro' : "De l'avant vers l'arrière"}
            onClick={onRenumber}
            disabled={layout.seats.length === 0}
          />
          <ToolButton
            icon={Eraser}
            label="Vider le plan"
            hint={lockedCount > 0 ? 'Les sièges réservés restent' : 'Retire tous les sièges'}
            onClick={onClear}
            disabled={layout.seats.length === lockedCount}
            danger
          />
        </div>
      </PanelSection>

      <PanelSection title="Modèles">
        <div className="grid gap-2">
          <ToolButton icon={FolderOpen} label="Charger un modèle" hint="Vos modèles et ceux de KING-BUS" onClick={onOpenLibrary} />
          <ToolButton icon={Save} label="Enregistrer comme modèle" hint="Pour le réutiliser sur d'autres voyages" onClick={onSaveTemplate} />
        </div>
      </PanelSection>

      <p className="hidden text-[11px] font-medium leading-relaxed text-[#8A8F9C] lg:block">
        Raccourcis : <b>Suppr</b> retire l'élément choisi, <b>flèches</b> le déplacent, <b>Ctrl+Z</b> annule,{' '}
        <b>Ctrl+Y</b> rétablit, <b>Échap</b> désélectionne.
      </p>
    </div>
  );
}

// ---------- Propriétés ----------

const categories: { id: SeatCategory; label: string; icon?: React.ElementType }[] = [
  { id: 'standard', label: 'Standard' },
  { id: 'vip', label: 'VIP', icon: Crown },
  { id: 'disabled', label: 'PMR', icon: Accessibility },
];

interface InspectorPanelProps {
  layout: BusLayout;
  selectedElement: SelectedElement;
  selectedSeat: BusSeat | null;
  selectedDoor: BusDoor | null;
  lockedIds: Set<string>;
  overlappingIds: Set<string>;
  duplicateNumberIds: Set<string>;
  onRenameBus: (name: string) => void;
  onUpdateDimensions: (w: number, h: number) => void;
  onUpdateSeat: (id: string, updates: Partial<BusSeat>) => void;
  onDuplicateSeat: (id: string) => void;
  onDeleteSeat: (id: string) => void;
  onUpdateDoor: (id: string, updates: Partial<BusDoor>) => void;
  onDeleteDoor: (id: string) => void;
  onSelect: (elem: SelectedElement) => void;
}

export function InspectorPanel({
  layout,
  selectedElement,
  selectedSeat,
  selectedDoor,
  lockedIds,
  overlappingIds,
  duplicateNumberIds,
  onRenameBus,
  onUpdateDimensions,
  onUpdateSeat,
  onDuplicateSeat,
  onDeleteSeat,
  onUpdateDoor,
  onDeleteDoor,
  onSelect,
}: InspectorPanelProps) {
  if (selectedSeat) {
    const locked = lockedIds.has(selectedSeat.id);
    const activeCat = selectedSeat.category === 'vip' || selectedSeat.category === 'disabled' ? selectedSeat.category : 'standard';
    return (
      <div className="space-y-5">
        <h2 className="text-lg font-extrabold text-[#121317]">Siège N° {String(selectedSeat.number ?? '').trim() || '?'}</h2>

        {locked && (
          <p className="flex items-start gap-2 rounded-2xl bg-[#FFF6D6] p-3 text-xs font-semibold text-[#6B4E00]">
            <Lock className="mt-0.5 size-3.5 shrink-0" />
            Siège déjà réservé : il peut être déplacé, mais pas renuméroté ni supprimé.
          </p>
        )}
        {overlappingIds.has(selectedSeat.id) && (
          <Warning>Ce siège en chevauche un autre : déplacez-le.</Warning>
        )}
        {duplicateNumberIds.has(selectedSeat.id) && (
          <Warning>Ce numéro est vide ou déjà utilisé par un autre siège.</Warning>
        )}

        <PanelSection title="Numéro">
          <input
            type="text"
            maxLength={8}
            value={selectedSeat.number}
            disabled={locked}
            onChange={(e) => onUpdateSeat(selectedSeat.id, { number: e.target.value })}
            className={inputClass}
          />
        </PanelSection>

        <PanelSection title="Type de siège">
          <div className="grid grid-cols-3 gap-2">
            {categories.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={activeCat === c.id}
                onClick={() => onUpdateSeat(selectedSeat.id, { category: c.id })}
                className={cn(
                  'flex h-11 items-center justify-center gap-1.5 rounded-xl border text-[13px] font-extrabold transition-colors',
                  activeCat === c.id
                    ? 'border-kb-ink bg-kb-ink text-kb-yellow'
                    : 'border-[#D5D8DF] bg-white text-[#121317] hover:border-kb-ink',
                )}
              >
                {c.icon && <c.icon className="size-3.5" />}
                {c.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] font-medium text-[#5B6070]">
            Les voyageurs voient une couronne sur les sièges VIP et un pictogramme sur les places PMR.
          </p>
        </PanelSection>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onDuplicateSeat(selectedSeat.id)}
            className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-[#D5D8DF] bg-white text-[13px] font-extrabold text-[#121317] hover:border-kb-ink"
          >
            <Copy className="size-4" /> Dupliquer
          </button>
          <button
            type="button"
            disabled={locked}
            onClick={() => onDeleteSeat(selectedSeat.id)}
            className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 text-[13px] font-extrabold text-red-600 hover:border-red-500 disabled:opacity-40"
          >
            <Trash2 className="size-4" /> Supprimer
          </button>
        </div>
      </div>
    );
  }

  if (selectedDoor) {
    return (
      <div className="space-y-5">
        <h2 className="text-lg font-extrabold text-[#121317]">Porte</h2>
        <PanelSection title="Nom affiché">
          <input
            type="text"
            maxLength={20}
            value={selectedDoor.label}
            onChange={(e) => onUpdateDoor(selectedDoor.id, { label: e.target.value })}
            placeholder="Porte"
            className={inputClass}
          />
        </PanelSection>
        <button
          type="button"
          onClick={() => onDeleteDoor(selectedDoor.id)}
          className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-red-50 text-[13px] font-extrabold text-red-600 hover:border-red-500"
        >
          <Trash2 className="size-4" /> Supprimer la porte
        </button>
      </div>
    );
  }

  if (selectedElement?.type === 'driver') {
    return (
      <div className="space-y-3">
        <h2 className="text-lg font-extrabold text-[#121317]">Poste chauffeur</h2>
        <p className="text-sm font-medium text-[#5B6070]">
          Faites-le glisser pour le placer. Il est affiché aux voyageurs pour repérer l'avant du bus.
        </p>
      </div>
    );
  }

  // Rien de choisi : le bus
  const vip = layout.seats.filter((s) => s.category === 'vip').length;
  const pmr = layout.seats.filter((s) => s.category === 'disabled').length;
  const problems = new Set([...overlappingIds, ...duplicateNumberIds]);
  const firstProblem = layout.seats.find((s) => problems.has(s.id));

  return (
    <div className="space-y-5">
      <PanelSection title="Nom du bus">
        <input
          type="text"
          maxLength={80}
          value={layout.name}
          onChange={(e) => onRenameBus(e.target.value)}
          placeholder="Ex. Tata VIP 50 places"
          className={inputClass}
        />
      </PanelSection>

      <div className="grid grid-cols-2 gap-2">
        <Stat label="Places" value={layout.seats.length} strong />
        <Stat label="Portes" value={layout.doors.length} />
        <Stat label="VIP" value={vip} />
        <Stat label="PMR" value={pmr} />
        {lockedIds.size > 0 && <Stat label="Réservées" value={lockedIds.size} />}
      </div>

      {(overlappingIds.size > 0 || duplicateNumberIds.size > 0) && (
        <div className="space-y-2">
          {overlappingIds.size > 0 && <Warning>{overlappingIds.size} sièges se chevauchent.</Warning>}
          {duplicateNumberIds.size > 0 && <Warning>{duplicateNumberIds.size} sièges ont un numéro vide ou en double.</Warning>}
          {firstProblem && (
            <button
              type="button"
              onClick={() => onSelect({ type: 'seat', id: firstProblem.id })}
              className="text-xs font-extrabold text-[#8A6400] hover:underline"
            >
              Voir le premier siège concerné →
            </button>
          )}
        </div>
      )}

      <PanelSection title="Taille du plan">
        <Slider
          label="Largeur"
          value={layout.width}
          min={320}
          max={600}
          onChange={(w) => onUpdateDimensions(w, layout.height)}
        />
        <Slider
          label="Longueur"
          value={layout.height}
          min={480}
          max={1600}
          onChange={(h) => onUpdateDimensions(layout.width, h)}
        />
        <p className="text-[11px] font-medium text-[#5B6070]">
          Le plan ne peut pas devenir plus petit que les éléments qu'il contient.
        </p>
      </PanelSection>

      <p className="rounded-2xl bg-white p-3 text-xs font-medium leading-relaxed text-[#5B6070]">
        Touchez un siège, une porte ou le poste chauffeur pour le modifier. Faites-le glisser pour le déplacer.
      </p>
    </div>
  );
}

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-2xl bg-red-50 p-3 text-xs font-semibold text-red-700">
      <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
      {children}
    </p>
  );
}

function Stat({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className={cn('rounded-2xl p-3', strong ? 'bg-kb-ink text-white' : 'bg-white text-[#121317]')}>
      <div className={cn('text-[11px] font-bold uppercase tracking-wider', strong ? 'text-kb-mute' : 'text-[#5B6070]')}>{label}</div>
      <div className={cn('text-xl font-extrabold', strong && 'text-kb-yellow')}>{value}</div>
    </div>
  );
}

function Slider({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="block space-y-1.5">
      <span className="flex items-center justify-between text-[13px] font-bold text-[#121317]">
        {label}
        <span className="text-xs font-semibold text-[#5B6070]">{value} px</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={5}
        value={value}
        onChange={(e) => onChange(parseInt(e.target.value, 10))}
        className="w-full accent-[#0f172a]"
      />
    </label>
  );
}
