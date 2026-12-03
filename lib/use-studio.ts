'use client';
import { useEffect, useState } from 'react';
import { studioKey, type Studio } from '@/domain/studio';
import { catalogRefreshMs, loadActiveStudio } from './studio-catalog';
import { communityCloud } from './community-client';
import { workshopCatalogEvent, workshopStorageKey } from '@/domain/workshop-catalog';

export function useStudio(forEditor = false) {
  const [data, setData] = useState<Studio | null>(null),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const studio = await loadActiveStudio(forEditor);
        if (!active) return;
        setData(studio);
        setError('');
      } catch {
        if (active) setError('Не удалось загрузить каталог мастерской. Проверь подключение и обнови страницу.');
      }
    }
    function storage(e: StorageEvent) {
      if (!e.key || e.key === studioKey || e.key === workshopStorageKey) refresh();
    }
    refresh();
    const poll = communityCloud ? window.setInterval(() => { if (!document.hidden) void refresh(); }, catalogRefreshMs) : undefined;
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', storage);
    window.addEventListener(workshopCatalogEvent, refresh);
    return () => {
      active = false;
      window.clearInterval(poll);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', storage);
      window.removeEventListener(workshopCatalogEvent, refresh);
    };
  }, [forEditor]);
  return { data, error };
}
