'use client';

import { readStudio, editStudio, migrateStudio, studioProducts, studioKey, type Studio } from '@/domain/studio';
import { workshopCatalogEvent } from '@/domain/workshop-catalog';
import { communityClient, communityCloud } from './community-client';
import { loadWorkshopPlaylists, saveWorkshopPlaylists } from './workshop-music';

type Catalog = Pick<Studio, 'items' | 'categories' | 'collections' | 'settings'>;
type Snapshot = { revision: number; payload: Catalog };
type Scope = 'editor' | 'storefront';

const snapshots: Partial<Record<Scope, Snapshot>> = {};
const pending: Partial<Record<Scope, Promise<Snapshot>>> = {};

function catalogOf({ items, categories, collections, settings }: Studio): Catalog {
  return { items, categories, collections, settings };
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
    const cached = snapshots[scope];
    if (cached) {
      const { data, error } = await client!.from('studio_catalog_state').select('revision').eq('scope', scope).single();
      if (error) throw error;
      if (cached.revision >= data.revision) return cached;
    }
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
  if (!communityCloud) return readStudio(localStorage);
  const shared = await fetchStudioCatalog(forEditor);
  const studio = withCatalog(migrateStudio(null), shared!.payload);
  if (!forEditor || !communityClient) return studio;
  const [playlists, history] = await Promise.all([
    loadWorkshopPlaylists(),
    communityClient.from('studio_activity_log').select('actor,action,at').order('id', { ascending: false }).limit(100),
  ]);
  if (history.error) throw history.error;
  return { ...studio, playlists, history: history.data };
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
    const studio = withCatalog(migrateStudio(null), structuredClone(shared.payload));
    studio.playlists = await loadWorkshopPlaylists();
    const before = JSON.stringify(catalogOf(studio));
    const beforePlaylists = JSON.stringify(studio.playlists);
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
    if (JSON.stringify(studio.playlists) !== beforePlaylists) await saveWorkshopPlaylists(studio.playlists);
    const { error: logError } = await client!.from('studio_activity_log').insert({ action });
    if (logError) console.error('Не удалось записать действие мастерской', logError);
    window.dispatchEvent(new Event(workshopCatalogEvent));
  }

  if (navigator.locks) await navigator.locks.request(studioKey, save);
  else await save();
}
