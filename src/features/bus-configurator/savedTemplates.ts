import { useState, useEffect, useCallback, useRef } from 'react';
import { BusLayout, SavedBusTemplate } from './types';
import {
  listBusTemplates,
  saveBusTemplate,
  deleteBusTemplate,
  importBusTemplates,
} from '@/lib/bus-templates.functions';

/**
 * Modèles de bus enregistrés.
 *
 * - « cloud » : rangés dans Supabase, partagés par toute l'équipe et sur
 *   tous les appareils (après la migration 20261207130000_modeles_de_bus.sql).
 * - « local » : gardés dans ce navigateur, comme avant (migration pas encore
 *   appliquée, ou utilisateur non connecté).
 *
 * Au premier passage en « cloud », les modèles du navigateur sont repris
 * dans Supabase ; une copie de secours reste dans le navigateur.
 */

const STORAGE_KEY = 'kingbus_custom_bus_templates';
const BACKUP_KEY = 'kingbus_custom_bus_templates_backup';
const UPDATE_EVENT = 'kingbus:bus-templates-updated';

export type TemplatesSource = 'loading' | 'cloud' | 'local';

function generateId(): string {
  return 'template_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 7);
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const notifyChange = () => {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(UPDATE_EVENT));
};

// ---------- Stockage dans le navigateur ----------

function readLocal(): SavedBusTemplate[] {
  if (typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocal(templates: SavedBusTemplate[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(templates));
}

function saveLocal(name: string, layout: BusLayout): SavedBusTemplate {
  const templates = readLocal();
  const now = new Date().toISOString();
  const index = templates.findIndex((t) => sameName(t.name, name));
  const previous = index >= 0 ? templates[index] : undefined;
  const id = previous?.id ?? generateId();
  const saved: SavedBusTemplate = {
    id,
    name,
    capacity: layout.seats.length,
    layout: { ...layout, id, name },
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
  };
  if (index >= 0) templates[index] = saved;
  else templates.unshift(saved);
  writeLocal(templates);
  return saved;
}

/** Compatibilité : lecture des modèles gardés dans le navigateur. */
export const getSavedTemplates = readLocal;

/** Reprise unique des modèles du navigateur dans Supabase. */
let importing: Promise<void> | null = null;
function importLocalOnce(): Promise<void> {
  const local = readLocal();
  if (local.length === 0) return Promise.resolve();
  importing ??= importBusTemplates({
    data: { templates: local.map((t) => ({ name: t.name, layout: t.layout })) },
  })
    .then(() => {
      localStorage.setItem(BACKUP_KEY, JSON.stringify(local));
      localStorage.removeItem(STORAGE_KEY);
    })
    .catch((err) => {
      console.error('Reprise des modèles du navigateur impossible :', err);
    })
    .finally(() => {
      importing = null;
    });
  return importing;
}

/**
 * Hook des modèles de bus. `saveTemplate` demande confirmation avant de
 * remplacer un modèle du même nom et renvoie `null` si l'utilisateur refuse.
 */
export function useSavedBusTemplates() {
  const [templates, setTemplates] = useState<SavedBusTemplate[]>([]);
  const [source, setSource] = useState<TemplatesSource>('loading');
  const sourceRef = useRef<TemplatesSource>('loading');

  const apply = (list: SavedBusTemplate[], src: TemplatesSource) => {
    sourceRef.current = src;
    setSource(src);
    setTemplates(list);
  };

  const refresh = useCallback(async () => {
    try {
      let res = await listBusTemplates();
      if (res.available) {
        if (readLocal().length > 0) {
          await importLocalOnce();
          res = await listBusTemplates();
        }
        if (res.available) {
          apply(res.templates, 'cloud');
          return;
        }
      }
    } catch {
      // Non connecté, ou serveur injoignable : on reste sur le navigateur
    }
    apply(readLocal(), 'local');
  }, []);

  useEffect(() => {
    void refresh();
    const onUpdate = () => void refresh();
    window.addEventListener(UPDATE_EVENT, onUpdate);
    window.addEventListener('storage', onUpdate);
    return () => {
      window.removeEventListener(UPDATE_EVENT, onUpdate);
      window.removeEventListener('storage', onUpdate);
    };
  }, [refresh]);

  const saveTemplate = useCallback(
    async (rawName: string, layout: BusLayout): Promise<SavedBusTemplate | null> => {
      const name = rawName.trim() || layout.name || 'Modèle personnalisé';
      const confirmReplace = () =>
        window.confirm(`Un modèle nommé « ${name} » existe déjà. Voulez-vous le remplacer ?`);

      if (sourceRef.current === 'cloud') {
        let res = await saveBusTemplate({ data: { name, layout, replace: false } });
        if (res.conflict) {
          if (!confirmReplace()) return null;
          res = await saveBusTemplate({ data: { name, layout, replace: true } });
          if (res.conflict) throw new Error("Le modèle n'a pas pu être remplacé, réessayez.");
        }
        notifyChange();
        return res.template;
      }

      if (readLocal().some((t) => sameName(t.name, name)) && !confirmReplace()) return null;
      const saved = saveLocal(name, layout);
      notifyChange();
      return saved;
    },
    [],
  );

  const deleteTemplate = useCallback(async (id: string) => {
    if (sourceRef.current === 'cloud') {
      await deleteBusTemplate({ data: { id } });
    } else {
      writeLocal(readLocal().filter((t) => t.id !== id));
    }
    notifyChange();
  }, []);

  return { templates, source, saveTemplate, deleteTemplate, refresh };
}
