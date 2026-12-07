import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Eye,
  FolderOpen,
  Maximize2,
  Minus,
  Pencil,
  Plus,
  Redo2,
  Save,
  SlidersHorizontal,
  Trash2,
  TriangleAlert,
  Undo2,
  Wrench,
  X,
} from 'lucide-react';
import { useBusStudio } from './hooks/useBusStudio';
import { StudioCanvas } from './components/StudioCanvas';
import { InspectorPanel, ToolsPanel } from './components/StudioPanels';
import { useSavedBusTemplates } from './savedTemplates';
import { BUS_PRESETS } from './presets';
import type { BusLayout, BusSeat, SavedBusTemplate } from './types';
import { PassengerSeatMap } from '@/components/PassengerSeatMap';
import { KingBusCrown } from '@/components/KingBusWordmark';
import { cn } from '@/lib/utils';

interface BusConfiguratorProps {
  initialLayout?: BusLayout;
  /** Voyage en cours d'édition : « Appliquer au voyage » renvoie le plan. */
  onSave?: (layout: BusLayout) => void;
  /** Bouton de fermeture de l'en-tête. */
  onClose?: () => void;
  /** Sièges déjà réservés sur le voyage : verrouillés. */
  lockedSeatIds?: string[];
}

type Toast = { message: string; tone: 'ok' | 'error' };
type MobilePanel = 'tools' | 'inspector' | null;

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

/**
 * Studio KING-BUS : dessin du plan d'un bus (sièges, portes, chauffeur).
 * Style du flyer (noir / jaune), utilisable à la souris comme au doigt.
 */
export const BusConfigurator: React.FC<BusConfiguratorProps> = ({ initialLayout, onSave, onClose, lockedSeatIds }) => {
  const studio = useBusStudio(initialLayout || 'tata-vip-50', { lockedSeatIds });
  const { layout, selectedElement, setSelectedElement } = studio;
  const { templates, source: templatesSource, saveTemplate, deleteTemplate } = useSavedBusTemplates();

  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [mobilePanel, setMobilePanel] = useState<MobilePanel>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const notify = useCallback((message: string, tone: Toast['tone'] = 'ok') => {
    setToast({ message, tone });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), tone === 'error' ? 5000 : 3000);
  }, []);
  useEffect(() => () => clearTimeout(toastTimer.current), []);

  /** Affiche le message d'une action refusée. */
  const report = (error: string | null, success?: string) => {
    if (error) notify(error, 'error');
    else if (success) notify(success);
  };

  // ---------- Zoom ----------
  const canvasBox = useRef<HTMLDivElement>(null);
  const [boxWidth, setBoxWidth] = useState(0);
  const [zoom, setZoom] = useState<number | 'fit'>('fit');
  useLayoutEffect(() => {
    const el = canvasBox.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setBoxWidth(entry!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fitScale = boxWidth > 0 ? Math.min(1, (boxWidth - 32) / layout.width) : 1;
  const scale = zoom === 'fit' ? fitScale : zoom;
  const zoomBy = (delta: number) =>
    setZoom(Math.round(Math.max(0.4, Math.min(1.6, scale + delta)) * 10) / 10);

  // ---------- Clavier ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || libraryOpen || saveOpen || mode !== 'edit') return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        studio.undo();
      } else if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
        e.preventDefault();
        studio.redo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedElement) {
        e.preventDefault();
        if (selectedElement.type === 'seat') report(studio.deleteSeat(selectedElement.id));
        else if (selectedElement.type === 'door') studio.deleteDoor(selectedElement.id);
      } else if (e.key === 'Escape') {
        setSelectedElement(null);
      } else if (e.key.startsWith('Arrow') && selectedElement) {
        e.preventDefault();
        const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
        const dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
        studio.nudgeSelected(dx, dy);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Sur téléphone, toucher un élément (sans le déplacer) ouvre ses propriétés
  const select = (elem: typeof selectedElement) => {
    setSelectedElement(elem);
    if (!elem && mobilePanel === 'inspector') setMobilePanel(null);
  };
  const openInspector = (elem: typeof selectedElement) => {
    setSelectedElement(elem);
    setMobilePanel('inspector');
  };

  const problems = studio.overlappingIds.size + studio.duplicateNumberIds.size;
  const warningIds = new Set([...studio.overlappingIds, ...studio.duplicateNumberIds]);

  const handleApply = () => {
    if (!onSave) return;
    if (layout.seats.length === 0) return notify('Ajoutez au moins un siège avant d\'appliquer le plan.', 'error');
    if (
      problems > 0 &&
      !window.confirm(
        'Certains sièges se chevauchent ou ont un numéro vide ou en double. Appliquer quand même ce plan au voyage ?',
      )
    )
      return;
    onSave(layout);
  };

  const confirmClear = () => {
    const kept = studio.lockedIds.size;
    if (
      window.confirm(
        kept > 0
          ? `Retirer tous les sièges libres ? Les ${kept} sièges réservés restent.`
          : 'Retirer tous les sièges du plan ?',
      )
    )
      studio.clearSeats();
  };

  const toolsPanel = (
    <ToolsPanel
      layout={layout}
      lockedCount={studio.lockedIds.size}
      onAddSeat={() => {
        studio.addSeat();
        setMobilePanel(null);
      }}
      onAddRow={() => {
        studio.addRow();
        setMobilePanel(null);
      }}
      onAddDoor={() => {
        studio.addDoor('right');
        setMobilePanel(null);
      }}
      onFillCapacity={(n) => report(studio.fillCapacity(n), `Le bus a maintenant ${n} places.`)}
      onRenumber={() => {
        studio.renumberSeats();
        notify('Sièges numérotés de l\'avant vers l\'arrière.');
      }}
      onClear={confirmClear}
      onToggleGrid={studio.toggleGrid}
      onToggleSnap={studio.toggleSnap}
      onOpenLibrary={() => setLibraryOpen(true)}
      onSaveTemplate={() => setSaveOpen(true)}
    />
  );

  const inspectorPanel = (
    <InspectorPanel
      layout={layout}
      selectedElement={selectedElement}
      selectedSeat={studio.selectedSeat}
      selectedDoor={studio.selectedDoor}
      lockedIds={studio.lockedIds}
      overlappingIds={studio.overlappingIds}
      duplicateNumberIds={studio.duplicateNumberIds}
      onRenameBus={studio.renameBus}
      onUpdateDimensions={studio.updateDimensions}
      onUpdateSeat={studio.updateSeat}
      onDuplicateSeat={studio.duplicateSeat}
      onDeleteSeat={(id) => report(studio.deleteSeat(id))}
      onUpdateDoor={studio.updateDoor}
      onDeleteDoor={studio.deleteDoor}
      onSelect={openInspector}
    />
  );

  const headerIcon =
    'grid size-10 shrink-0 place-items-center rounded-[12px] border border-kb-line bg-kb-ink-2 text-white transition-colors hover:bg-kb-line disabled:opacity-35 disabled:hover:bg-kb-ink-2';

  return (
    <div className="fixed inset-0 z-[70] flex select-none flex-col overflow-hidden bg-[#F3F4F6] font-sans text-[#121317]">
      {/* ---------- En-tête ---------- */}
      <header className="shrink-0 bg-kb-ink px-3 py-3 text-white sm:px-5">
        <div className="mx-auto flex max-w-[1400px] items-center gap-2 sm:gap-3">
          {onClose && (
            <button type="button" onClick={onClose} aria-label="Fermer le Studio" className={headerIcon}>
              <ArrowLeft className="size-5" />
            </button>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 font-brand text-[13px] font-black italic leading-none tracking-tight">
              <KingBusCrown className="h-3 w-auto" />
              <span>KING-<span className="text-kb-yellow">BUS</span></span>
              <span className="ml-1 rounded-md bg-kb-yellow px-1.5 py-0.5 font-sans text-[9px] font-extrabold not-italic tracking-wider text-kb-ink">
                STUDIO
              </span>
            </div>
            <div className="mt-1 truncate text-sm font-extrabold sm:text-base">{layout.name || 'Mon bus'}</div>
            <div className="truncate text-[11px] font-semibold text-kb-mute">
              {layout.seats.length} places · {layout.doors.length} porte{layout.doors.length > 1 ? 's' : ''}
              {studio.lockedIds.size > 0 && ` · ${studio.lockedIds.size} réservées`}
              {problems > 0 && <span className="text-red-300"> · à vérifier</span>}
            </div>
          </div>

          <button type="button" onClick={studio.undo} disabled={!studio.canUndo || mode !== 'edit'} aria-label="Annuler" title="Annuler (Ctrl+Z)" className={headerIcon}>
            <Undo2 className="size-4" />
          </button>
          <button type="button" onClick={studio.redo} disabled={!studio.canRedo || mode !== 'edit'} aria-label="Rétablir" title="Rétablir (Ctrl+Y)" className={cn(headerIcon, 'hidden sm:grid')}>
            <Redo2 className="size-4" />
          </button>

          {onSave && (
            <button
              type="button"
              onClick={() => setSaveOpen(true)}
              className="hidden h-10 items-center gap-1.5 rounded-[12px] border border-kb-line bg-kb-ink-2 px-3 text-xs font-extrabold text-white hover:bg-kb-line md:inline-flex"
            >
              <Save className="size-4 text-kb-yellow" /> Enregistrer comme modèle
            </button>
          )}

          <button
            type="button"
            onClick={onSave ? handleApply : () => setSaveOpen(true)}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[12px] bg-kb-yellow px-3 text-xs font-extrabold text-kb-ink transition-[filter] hover:brightness-105 sm:px-4 sm:text-[13px]"
          >
            {onSave ? <Check className="size-4" /> : <Save className="size-4" />}
            {onSave ? (
              <>
                <span className="sm:hidden">Appliquer</span>
                <span className="hidden sm:inline">Appliquer au voyage</span>
              </>
            ) : (
              <>
                <span className="sm:hidden">Enregistrer</span>
                <span className="hidden sm:inline">Enregistrer le modèle</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* ---------- Corps ---------- */}
      <div className="mx-auto flex min-h-0 w-full max-w-[1400px] flex-1">
        <aside className="hidden w-72 shrink-0 overflow-y-auto border-r border-[#E3E5EA] p-5 lg:block">{toolsPanel}</aside>

        <main className="relative flex min-w-0 flex-1 flex-col">
          {/* Édition / aperçu */}
          <div className="flex shrink-0 justify-center px-3 pt-3">
            <div className="inline-flex rounded-2xl bg-white p-1 shadow-[0_1px_3px_rgba(14,15,19,0.08)]">
              {([
                ['edit', Pencil, 'Modifier'],
                ['preview', Eye, 'Aperçu voyageur'],
              ] as const).map(([id, Icon, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setMode(id);
                    setSelectedElement(null);
                    setMobilePanel(null);
                  }}
                  className={cn(
                    'flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-[13px] font-extrabold transition-colors',
                    mode === id ? 'bg-kb-ink text-kb-yellow' : 'text-[#5B6070] hover:text-[#121317]',
                  )}
                >
                  <Icon className="size-4" /> {label}
                </button>
              ))}
            </div>
          </div>

          <div ref={canvasBox} className="min-h-0 flex-1 overflow-auto pb-28 lg:pb-8">
            {mode === 'edit' ? (
              <div className="flex min-w-max justify-center p-4">
                <StudioCanvas
                  layout={layout}
                  scale={scale}
                  selectedElement={selectedElement}
                  onSelect={select}
                  onMoveSeat={studio.moveSeat}
                  onMoveDoor={studio.moveDoor}
                  onMoveDriver={studio.moveDriver}
                  onDragEnd={studio.endDrag}
                  onTap={() => setMobilePanel('inspector')}
                  lockedIds={studio.lockedIds}
                  warningIds={warningIds}
                />
              </div>
            ) : (
              <PreviewPane layout={layout} lockedIds={studio.lockedIds} scale={scale} />
            )}
          </div>

          {/* Zoom */}
          <div className="absolute bottom-24 right-3 flex flex-col gap-1.5 lg:bottom-5 lg:right-5">
            <button type="button" onClick={() => zoomBy(0.1)} aria-label="Agrandir" className="grid size-10 place-items-center rounded-xl bg-white text-[#121317] shadow-md hover:bg-[#F3F4F6]">
              <Plus className="size-4" />
            </button>
            <button type="button" onClick={() => zoomBy(-0.1)} aria-label="Réduire" className="grid size-10 place-items-center rounded-xl bg-white text-[#121317] shadow-md hover:bg-[#F3F4F6]">
              <Minus className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom('fit')}
              aria-label="Ajuster à l'écran"
              className={cn('grid size-10 place-items-center rounded-xl shadow-md', zoom === 'fit' ? 'bg-kb-ink text-kb-yellow' : 'bg-white text-[#121317] hover:bg-[#F3F4F6]')}
            >
              <Maximize2 className="size-4" />
            </button>
          </div>
        </main>

        <aside className="hidden w-80 shrink-0 overflow-y-auto border-l border-[#E3E5EA] p-5 lg:block">
          {mode === 'edit' ? inspectorPanel : <PreviewHelp />}
        </aside>
      </div>

      {/* ---------- Téléphone : barre du bas et panneaux ---------- */}
      {mode === 'edit' && (
        <nav className="absolute inset-x-0 bottom-0 z-30 border-t border-[#E3E5EA] bg-white px-3 pb-[max(env(safe-area-inset-bottom),12px)] pt-2 lg:hidden">
          <div className="mx-auto grid max-w-md grid-cols-3 gap-2">
            {([
              ['tools', Wrench, 'Outils', () => setMobilePanel(mobilePanel === 'tools' ? null : 'tools')],
              ['inspector', SlidersHorizontal, selectedElement ? 'Élément' : 'Le bus', () => setMobilePanel(mobilePanel === 'inspector' ? null : 'inspector')],
              ['library', FolderOpen, 'Modèles', () => setLibraryOpen(true)],
            ] as const).map(([id, Icon, label, onClick]) => (
              <button
                key={id}
                type="button"
                onClick={onClick}
                className={cn(
                  'flex h-14 flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-extrabold',
                  mobilePanel === id ? 'bg-kb-yellow text-kb-ink' : 'text-[#5B6070]',
                )}
              >
                <Icon className="size-5" />
                {label}
              </button>
            ))}
          </div>
        </nav>
      )}

      {mobilePanel && mode === 'edit' && (
        <div className="absolute inset-x-0 bottom-[76px] top-[42%] z-30 flex flex-col rounded-t-[28px] bg-[#F3F4F6] shadow-[0_-12px_40px_rgba(14,15,19,0.18)] lg:hidden">
          <div className="flex shrink-0 items-center justify-between px-5 pb-2 pt-4">
            <span className="text-sm font-extrabold">{mobilePanel === 'tools' ? 'Outils' : selectedElement ? 'Élément choisi' : 'Le bus'}</span>
            <button type="button" onClick={() => setMobilePanel(null)} aria-label="Fermer" className="grid size-9 place-items-center rounded-xl bg-white">
              <X className="size-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6">{mobilePanel === 'tools' ? toolsPanel : inspectorPanel}</div>
        </div>
      )}

      {/* ---------- Fenêtres ---------- */}
      {libraryOpen && (
        <TemplateLibrary
          templates={templates}
          source={templatesSource}
          onClose={() => setLibraryOpen(false)}
          onLoadTemplate={(t) => {
            const error = studio.loadLayout(t.layout);
            report(error, `Modèle « ${t.name} » chargé.`);
            if (!error) {
              setLibraryOpen(false);
              setMobilePanel(null);
            }
          }}
          onLoadPreset={(p) => {
            const error = studio.loadPreset(p);
            report(error, `Modèle « ${p.name} » chargé.`);
            if (!error) {
              setLibraryOpen(false);
              setMobilePanel(null);
            }
          }}
          onDelete={async (t) => {
            if (!window.confirm(`Supprimer le modèle « ${t.name} » ?`)) return;
            try {
              await deleteTemplate(t.id);
              notify(`Modèle « ${t.name} » supprimé.`);
            } catch (err) {
              notify(err instanceof Error ? err.message : "Le modèle n'a pas pu être supprimé.", 'error');
            }
          }}
        />
      )}

      {saveOpen && (
        <SaveTemplateDialog
          layout={layout}
          onClose={() => setSaveOpen(false)}
          onSave={async (name) => {
            try {
              const saved = await saveTemplate(name, layout);
              if (!saved) return false;
              notify(`Modèle « ${saved.name} » enregistré.`);
              setSaveOpen(false);
              return true;
            } catch (err) {
              notify(err instanceof Error ? err.message : "Le modèle n'a pas pu être enregistré.", 'error');
              return false;
            }
          }}
        />
      )}

      {toast && (
        <div
          role="status"
          className={cn(
            'pointer-events-none absolute left-1/2 top-20 z-[60] flex max-w-[90vw] -translate-x-1/2 items-center gap-2 rounded-2xl px-4 py-3 text-[13px] font-bold shadow-xl',
            toast.tone === 'ok' ? 'bg-kb-ink text-white' : 'bg-red-600 text-white',
          )}
        >
          {toast.tone === 'ok' ? <CheckCircle2 className="size-4 shrink-0 text-kb-yellow" /> : <TriangleAlert className="size-4 shrink-0" />}
          {toast.message}
        </div>
      )}
    </div>
  );
};

// ---------- Aperçu voyageur ----------

function PreviewPane({ layout, lockedIds, scale }: { layout: BusLayout; lockedIds: Set<string>; scale: number }) {
  const [picked, setPicked] = useState<string[]>([]);
  const toggle = (seat: BusSeat) =>
    setPicked((p) => (p.includes(seat.id) ? p.filter((id) => id !== seat.id) : p.length >= 6 ? p : [...p, seat.id]));
  return (
    <div className="flex min-w-max flex-col items-center gap-3 p-4">
      <p className="rounded-full bg-white px-4 py-2 text-xs font-bold text-[#5B6070] shadow-sm">
        Ce que voient les voyageurs · touchez un siège pour essayer
      </p>
      <div style={{ width: layout.width * scale, height: layout.height * scale }} className="relative">
        <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `scale(${scale})` }}>
          <PassengerSeatMap
            layout={layout}
            selectedSeatIds={picked}
            occupiedSeatIds={[...lockedIds]}
            onSeatClick={toggle}
          />
        </div>
      </div>
    </div>
  );
}

function PreviewHelp() {
  return (
    <div className="space-y-3">
      <h2 className="text-lg font-extrabold">Aperçu voyageur</h2>
      <p className="text-sm font-medium leading-relaxed text-[#5B6070]">
        C'est le plan affiché aux voyageurs au moment de choisir leur siège. Les sièges déjà réservés apparaissent en gris.
      </p>
      <div className="space-y-2 rounded-2xl bg-white p-4 text-[13px] font-bold">
        <Legend className="border-[1.5px] border-[#C4C8D0] bg-white" label="Libre" />
        <Legend className="bg-[#D5D8DF]" label="Déjà pris" />
        <Legend className="bg-kb-ink" label="Choisi par le voyageur" />
      </div>
    </div>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className={cn('size-5 rounded-md', className)} />
      {label}
    </div>
  );
}

// ---------- Bibliothèque de modèles ----------

function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="absolute inset-0 z-50 flex items-end justify-center bg-kb-ink/60 sm:items-center sm:p-6" onPointerDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onPointerDown={(e) => e.stopPropagation()}
        className={cn(
          'flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-[#F3F4F6] sm:rounded-[28px]',
          wide ? 'sm:max-w-3xl' : 'sm:max-w-md',
        )}
      >
        <div className="flex shrink-0 items-center justify-between bg-kb-ink px-5 py-4 text-white">
          <h2 className="text-base font-extrabold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Fermer" className="grid size-9 place-items-center rounded-xl bg-kb-ink-2 hover:bg-kb-line">
            <X className="size-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

function TemplateLibrary({
  templates,
  source,
  onClose,
  onLoadTemplate,
  onLoadPreset,
  onDelete,
}: {
  templates: SavedBusTemplate[];
  source: 'loading' | 'cloud' | 'local';
  onClose: () => void;
  onLoadTemplate: (t: SavedBusTemplate) => void;
  onLoadPreset: (p: (typeof BUS_PRESETS)[number]) => void;
  onDelete: (t: SavedBusTemplate) => void;
}) {
  const presets = BUS_PRESETS.filter((p) => p.seats.length > 0);
  return (
    <Modal title="Modèles de bus" onClose={onClose} wide>
      <div className="space-y-6">
        <section className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-extrabold">Vos modèles ({templates.length})</h3>
            <span className={cn('text-[11px] font-bold', source === 'cloud' ? 'text-emerald-700' : source === 'local' ? 'text-[#8A6400]' : 'text-[#8A8F9C]')}>
              {source === 'cloud'
                ? "✓ Partagés avec toute l'équipe, sur tous vos appareils"
                : source === 'local'
                  ? 'Enregistrés sur cet appareil seulement'
                  : 'Chargement…'}
            </span>
          </div>
          {templates.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[#C4C8D0] p-6 text-center text-[13px] font-semibold text-[#5B6070]">
              Aucun modèle enregistré pour l'instant. Dessinez un bus puis « Enregistrer comme modèle ».
            </p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {templates.map((t) => (
                <div key={t.id} className="flex items-center gap-3 rounded-2xl bg-white p-3">
                  <button type="button" onClick={() => onLoadTemplate(t)} className="min-w-0 flex-1 text-left">
                    <span className="block truncate text-[14px] font-extrabold">{t.name}</span>
                    <span className="block text-xs font-semibold text-[#5B6070]">
                      {t.capacity} places · {t.layout.doors?.length ?? 0} porte{(t.layout.doors?.length ?? 0) > 1 ? 's' : ''}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onLoadTemplate(t)}
                    className="h-9 shrink-0 rounded-xl bg-kb-yellow px-3 text-xs font-extrabold text-kb-ink"
                  >
                    Charger
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(t)}
                    aria-label={`Supprimer ${t.name}`}
                    className="grid size-9 shrink-0 place-items-center rounded-xl text-[#8A8F9C] hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-extrabold">Modèles KING-BUS</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onLoadPreset(p)}
                className="rounded-2xl border border-transparent bg-white p-3 text-left hover:border-kb-ink"
              >
                <span className="block text-[14px] font-extrabold">{p.name}</span>
                <span className="block text-xs font-semibold text-[#5B6070]">{p.description}</span>
              </button>
            ))}
          </div>
        </section>

        <p className="text-[11px] font-medium text-[#5B6070]">
          Charger un modèle remplace le plan affiché. Vous pouvez revenir en arrière avec « Annuler ».
        </p>
      </div>
    </Modal>
  );
}

function SaveTemplateDialog({
  layout,
  onClose,
  onSave,
}: {
  layout: BusLayout;
  onClose: () => void;
  onSave: (name: string) => Promise<boolean>;
}) {
  const [name, setName] = useState(layout.name || '');
  const [busy, setBusy] = useState(false);
  return (
    <Modal title="Enregistrer comme modèle" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim() || busy || layout.seats.length === 0) return;
          setBusy(true);
          await onSave(name.trim());
          setBusy(false);
        }}
      >
        <p className="text-[13px] font-medium text-[#5B6070]">
          Le modèle pourra être réutilisé pour vos prochains voyages.
        </p>
        <label className="block space-y-1.5">
          <span className="text-[11px] font-extrabold uppercase tracking-[0.1em] text-[#5B6070]">Nom du modèle</span>
          <input
            autoFocus
            type="text"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex. Tata VIP 50 places"
            className="h-11 w-full rounded-xl border border-[#D5D8DF] bg-white px-3 text-sm font-bold outline-none focus:border-kb-ink focus:ring-2 focus:ring-kb-yellow/60"
          />
        </label>
        <div className="flex justify-between rounded-2xl bg-white p-3 text-[13px] font-bold">
          <span className="text-[#5B6070]">Contenu</span>
          <span>
            {layout.seats.length} places · {layout.doors.length} porte{layout.doors.length > 1 ? 's' : ''}
          </span>
        </div>
        {layout.seats.length === 0 && (
          <p className="text-xs font-semibold text-red-600">Ajoutez au moins un siège avant d'enregistrer.</p>
        )}
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="h-11 flex-1 rounded-xl border border-[#D5D8DF] bg-white text-[13px] font-extrabold">
            Annuler
          </button>
          <button
            type="submit"
            disabled={!name.trim() || busy || layout.seats.length === 0}
            className="h-11 flex-1 rounded-xl bg-kb-yellow text-[13px] font-extrabold text-kb-ink disabled:opacity-40"
          >
            {busy ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
