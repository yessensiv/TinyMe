'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { useLocalAccount } from './use-local-account';
import { initialCommunity, type Actor, type CommunityAction, type CommunityState } from '@/domain/community';
import { studioKey } from '@/domain/studio';
import { workshopCatalogEvent, workshopStorageKey } from '@/domain/workshop-catalog';
import { catalogRefreshMs } from './studio-catalog';
import { communityCloud, communityEvent, communityKey, loadCloudCatalog, loadCloudCommunity, readLocalCommunity, writeCloudCommunity, writeLocalCommunity } from './community-repository';

type AccountId = string | null;
type Snapshot = { owner: AccountId; state: CommunityState };

export function useCommunity(local: ReturnType<typeof useLocalAccount>) {
  const sessionReady = !communityCloud || local.ready;
  const owner = local.account?.id ?? null;
  const [initial] = useState(initialCommunity);
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [failure, setFailure] = useState<{ owner: AccountId; message: string }>();
  const [busy, setBusy] = useState(false);
  const request = useRef(0);
  const lock = useRef(false);
  const lastReadAt = useRef(-Infinity);
  const activeOwner = useRef<AccountId>(owner);
  const actor: Actor | null = useMemo(() => local.account ? {
    id: local.account.id, name: local.account.name, admin: local.account.role === 'admin',
  } : null, [local.account]);
  const ready = sessionReady && snapshot?.owner === owner;
  const state = ready ? snapshot.state : initial;

  const reload = useCallback(async () => {
    const version = ++request.current;
    lastReadAt.current = performance.now();
    try {
      const next = communityCloud ? await loadCloudCommunity(owner) : readLocalCommunity(localStorage);
      if (version !== request.current) return;
      setSnapshot({ owner, state: next });
      setFailure(undefined);
    } catch (error) {
      if (version !== request.current) return;
      lastReadAt.current = -Infinity;
      setFailure({ owner, message: error instanceof Error ? error.message : 'Не удалось открыть каталог.' });
    }
  }, [owner]);

  useEffect(() => {
    activeOwner.current = owner;
    if (!sessionReady) return;
    const refresh = () => { void reload(); };
    const focus = () => {
      if (!communityCloud || performance.now() - lastReadAt.current >= 5_000) refresh();
    };
    const storage = (event: StorageEvent) => {
      if (!communityCloud && [communityKey, studioKey, workshopStorageKey, null].includes(event.key)) refresh();
    };
    refresh();
    window.addEventListener(communityEvent, refresh);
    window.addEventListener('focus', focus);
    window.addEventListener('storage', storage);
    window.addEventListener(workshopCatalogEvent, refresh);
    const catalogPoll = communityCloud ? window.setInterval(async () => {
      if (document.hidden) return;
      const version = request.current;
      try {
        const products = await loadCloudCatalog();
        if (version !== request.current) return;
        setSnapshot(current => current?.owner === owner && current.state.products !== products
          ? { owner, state: { ...current.state, products } } : current);
      } catch {
        // Keep the last successful catalog during a transient loss of connection.
      }
    }, catalogRefreshMs) : undefined;
    return () => {
      request.current++;
      clearInterval(catalogPoll);
      window.removeEventListener(communityEvent, refresh);
      window.removeEventListener('focus', focus);
      window.removeEventListener('storage', storage);
      window.removeEventListener(workshopCatalogEvent, refresh);
    };
  }, [owner, reload, sessionReady]);

  async function act(action: CommunityAction) {
    if (lock.current || !ready) return false;
    lock.current = true;
    setBusy(true);
    setFailure(undefined);
    try {
      if (communityCloud) {
        const next = await writeCloudCommunity(state, actor, action);
        if (activeOwner.current === owner) {
          setSnapshot({ owner, state: next });
          void reload();
        }
      } else {
        const save = () => setSnapshot({ owner, state: writeLocalCommunity(localStorage, actor, action) });
        if (navigator.locks) await navigator.locks.request(communityKey, save);
        else save();
      }
      return true;
    } catch (error) {
      setFailure({ owner, message: error instanceof Error ? error.message : 'Не удалось сохранить. Проверьте свободное место в браузере.' });
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return { state, actor, ready, busy, error: failure?.owner === owner ? failure.message : '', act, reload, cloud: communityCloud };
}
