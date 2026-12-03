'use client';

import { readStudio, editStudio, migrateStudio, studioProducts, studioKey, type Studio } from '@/domain/studio';
import { workshopCatalogEvent } from '@/domain/workshop-catalog';
import { communityClient, communityCloud } from './community-client';

type CatalogSettings = Pick<Studio['settings'], 'discounts' | 'showNew' | 'newDays' | 'blocks'>;
type Catalog = Pick<Studio, 'items' | 'categories' | 'collections'> & { settings: CatalogSettings };
type Snapshot = { revision: number; payload: Catalog };
type Scope = 'editor' | 'storefront';

const snapshots: Partial<Record<Scope, Snapshot>> = {};
const pending: Partial<Record<Scope, Promise<Snapshot>>> = {};

function catalogOf({ items, categories, collections, settings }: Studio): Catalog {
  const { discounts, showNew, newDays, blocks } = settings;
  return { items, categories, collections, settings: { discounts, showNew, newDays, blocks } };
}

function withCatalog(studio: Studio, catalog: Catalog): Studio {
  return { ...studio, ...catalog, settings: { ...studio.settings, ...catalog.settings } };
}

export async function fetchStudioCatalog(forEditor = false): Promise<Snapshot | null> {
  if (!communityCloud) return null;
  const client = communityClient;
  if (!client) throw Error('Подключение Supabase не настроено.');
  const scope: Scope = forEditor ? 'editor' : 'storefront';

  async function read(): Promise<Snapshot> {
    const { data, error } = await client!.from('studio_catalog_state').select('revision').eq('scope', scope).single();
    if (error) throw error;
    const cached = snapshots[scope];
    if (cached && cached.revision >= data.revision) return cached;
    const { data: snapshot, error: readError } = await client!
      .from('studio_catalog_state').select('revision,payload').eq('scope', scope).single();
    if (readError) throw readError;
    const updated = snapshot as Snapshot;
    const latest = snapshots[scope];
    if (latest && latest.revision >= updated.revision) return latest;
    snapshots[scope] = updated;
    return updated;
  }

  pending[scope] ??= read().finally(() => { delete pending[scope]; });
  return pending[scope]!;
}

export async function loadActiveStudio(forEditor = false): Promise<Studio> {
  const shared = await fetchStudioCatalog(forEditor);
  const local = shared && !forEditor ? migrateStudio(null) : readStudio(localStorage);
  return shared ? withCatalog(local, shared.payload) : local;
}

export async function loadPublishedProducts() {
  return studioProducts(await loadActiveStudio());
}

export async function saveActiveStudio(actor: string, action: string, change: (studio: Studio) => void) {
  if (!communityCloud) return editStudio(actor, action, change);
  const client = communityClient;
  if (!client) throw Error('Подключение Supabase не настроено.');

  async function save() {
    const shared = await fetchStudioCatalog(true);
    if (!shared) throw Error('Каталог Supabase недоступен.');
    const local = readStudio(localStorage);
    const studio = withCatalog(local, structuredClone(shared.payload));
    const before = JSON.stringify(catalogOf(studio));
    change(studio);
    const payload = catalogOf(studio);
    const catalogChanged = JSON.stringify(payload) !== before;
    if (catalogChanged) {
      const { data, error } = await client!.rpc('save_studio_catalog', {
        expected_revision: shared.revision,
        next_catalog: payload,
      });
      if (error?.code === '40001') throw Error('Каталог изменили на другом устройстве. Обнови страницу и повтори действие.');
      if (error) throw Error(`Не удалось сохранить каталог в Supabase: ${error.message}`);
      snapshots.editor = { revision: Number(data), payload };
    }
    studio.history.unshift({ actor, action, at: new Date().toISOString() });
    try {
      localStorage.setItem(studioKey, JSON.stringify({
        ...local,
        history: studio.history,
        playlists: studio.playlists,
        settings: { ...local.settings, startingCoins: studio.settings.startingCoins, reward: studio.settings.reward },
      }));
    } catch (error) {
      if (!catalogChanged) throw error;
    }
    window.dispatchEvent(new Event(workshopCatalogEvent));
  }

  if (navigator.locks) await navigator.locks.request(studioKey, save);
  else await save();
}
