'use client';
import { useEffect, useRef, useState } from 'react';
import { initialProgress, parseProgress, progressCommand, type Progress, type ProgressCommand } from '@/domain/progress';
import { progressKey, readProgress, saveProgressCommand } from './progress-storage';
import { communityCloud } from './community-client';
import { loadPlayerSave, savePlayerState } from './player-saves';

export function useProgress(owner?: string) {
  const [data, setData] = useState(initialProgress);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const currentOwner = useRef(owner);
  const cloudRevision = useRef(0);
  const [loadedOwner, setLoadedOwner] = useState<string>();
  currentOwner.current = owner;
  useEffect(() => {
    if (communityCloud) {
      if (!owner) return;
      let active = true;
      const refresh = async () => {
        if (pending.current) return;
        try {
          const save = await loadPlayerSave<Progress>(owner, 'progress');
          if (!active || pending.current) return;
          cloudRevision.current = save?.revision ?? 0;
          setData(save ? parseProgress(JSON.stringify(save.value)) : initialProgress());
          setLoadedOwner(owner);
          setError('');
        } catch {
          if (active) setError('Не удалось загрузить прогресс из Supabase. Попробуй снова.');
        }
      };
      void refresh();
      window.addEventListener('focus', refresh);
      return () => { active = false; window.removeEventListener('focus', refresh); };
    }
    const read = () => {
      try { setData(readProgress(localStorage)); setError(''); }
      catch (e) { setError(e instanceof Error ? e.message : 'Хранилище браузера недоступно.'); }
      setLoaded(true);
    };
    read();
    const sync = (event: StorageEvent) => { if (event.key === progressKey || event.key === null) read(); };
    window.addEventListener('storage', sync);
    window.addEventListener('focus', read);
    return () => { window.removeEventListener('storage', sync); window.removeEventListener('focus', read); };
  }, [owner]);
  const ready = communityCloud ? Boolean(owner && loadedOwner === owner) : loaded;
  const command = async (command: ProgressCommand) => {
    if (!ready || pending.current) return null;
    pending.current = true; setBusy(true); setError('');
    try {
      if (communityCloud && owner) {
        const next = progressCommand(data, command);
        if (next !== data) cloudRevision.current = await savePlayerState('progress', cloudRevision.current, next);
        if (currentOwner.current !== owner) return null;
        setData(next);
        return next;
      }
      const save = () => saveProgressCommand(localStorage, command);
      // Serialize read-modify-write across tabs on localhost and secure origins.
      const next = navigator.locks ? await navigator.locks.request(progressKey, save) : save();
      setData(next);
      return next;
    } catch (e) {
      if (currentOwner.current !== owner) return null;
      if (communityCloud && owner && e instanceof Error && e.message === 'PLAYER_SAVE_CONFLICT') {
        const remote = await loadPlayerSave<Progress>(owner, 'progress').catch(() => undefined);
        if (currentOwner.current !== owner) return null;
        if (remote) {
          cloudRevision.current = remote.revision;
          setData(parseProgress(JSON.stringify(remote.value)));
        }
        setError('Прогресс изменился на другом устройстве. Повтори действие.');
        return null;
      }
      setError(e instanceof DOMException
        ? 'Не удалось записать прогресс в браузере. Проверь доступ к хранилищу и свободное место. Изменение не сохранено.'
        : e instanceof Error ? e.message : 'Не удалось сохранить изменения.');
      return null;
    } finally { pending.current = false; setBusy(false); }
  };
  return { data: ready ? data : initialProgress(), loaded: ready, busy, error, command };
}
