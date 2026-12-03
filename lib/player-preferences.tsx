'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { communityClient, communityCloud } from './community-client';
import { loadPlayerSave, type PlayerSave } from './player-saves';

type Preference = 'theme' | 'lighting' | 'season' | 'lights' | 'rain' | 'storm' | 'wind' | 'motion' | 'residentLook' | 'residentMode';
type Values = Partial<Record<Preference, unknown>>;
type Scope = {
  owner: string;
  saved: PlayerSave<Values>;
  pending: Values;
  sending?: Values;
  timer?: number;
  reading: boolean;
  ready: boolean;
  error: string;
};
const empty = { values: {} as Values, owner: '', ready: false, error: '' };
const currentValues = (scope: Scope): Values => ({ ...scope.saved.value, ...scope.sending, ...scope.pending });
const Preferences = createContext({
  ...empty,
  update: (_owner: string, _name: Preference, _apply: (previous: unknown) => unknown): boolean => false,
});

export function themeOf(value: unknown) {
  return value === 'light' ? 'light' : 'dark';
}

export function PlayerPreferencesProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState(empty);
  const active = useRef<Scope | null>(null);
  const publish = useCallback((scope: Scope) => {
    if (active.current !== scope) return;
    const values = currentValues(scope);
    document.documentElement.dataset.theme = themeOf(values.theme);
    setSnapshot({ owner: scope.owner, values, ready: scope.ready, error: scope.error });
  }, []);

  const flush = useCallback(async (scope: Scope) => {
    const client = communityClient;
    if (!client || active.current !== scope || scope.sending || !Object.keys(scope.pending).length) return;
    window.clearTimeout(scope.timer);
    const changes = scope.pending;
    scope.pending = {};
    scope.sending = changes;
    try {
      const { data, error } = await client.rpc('patch_player_preferences', {
        expected_owner: scope.owner, preference_patch: changes,
      });
      if (error) throw error;
      if (active.current !== scope) return;
      const saved = data as PlayerSave<Values>;
      if (scope.saved.revision <= saved.revision) scope.saved = saved;
      scope.error = '';
    } catch {
      if (active.current !== scope) return;
      scope.pending = { ...changes, ...scope.pending };
      scope.error = 'Не удалось сохранить настройки. Повторим после восстановления связи.';
    } finally {
      scope.sending = undefined;
      if (active.current === scope) {
        publish(scope);
        if (Object.keys(scope.pending).length && navigator.onLine)
          scope.timer = window.setTimeout(() => void flush(scope), scope.error ? 4000 : 120);
      }
    }
  }, [publish]);

  useEffect(() => {
    const client = communityClient;
    if (!client) return;
    async function load(scope: Scope) {
      if (scope.reading) return;
      scope.reading = true;
      try {
        const saved = await loadPlayerSave<Values>(scope.owner, 'preferences');
        if (active.current !== scope) return;
        if (saved && scope.saved.revision <= saved.revision) scope.saved = saved;
        scope.ready = true;
        if (!Object.keys(scope.pending).length && !scope.sending) scope.error = '';
      } catch {
        if (!scope.ready) scope.error = 'Не удалось загрузить настройки. Они загрузятся при восстановлении связи.';
      } finally {
        scope.reading = false;
        publish(scope);
      }
    }
    const { data: subscription } = client.auth.onAuthStateChange((_event, session) => {
      const owner = session?.user.id;
      if (active.current?.owner === owner) return;
      window.clearTimeout(active.current?.timer);
      active.current = null;
      document.documentElement.dataset.theme = 'dark';
      setSnapshot(empty);
      if (!owner) return;
      const scope = { owner, saved: { revision: 0, value: {} }, pending: {}, reading: false, ready: false, error: '' };
      active.current = scope;
      publish(scope);
      // Defer network requests until Supabase finishes notifying its auth listeners.
      window.setTimeout(() => { if (active.current === scope) void load(scope); }, 0);
    });
    const sync = () => {
      const scope = active.current;
      if (!scope) return;
      if (Object.keys(scope.pending).length) void flush(scope);
      else void load(scope);
    };
    const visibility = () => {
      if (!document.hidden) return;
      if (active.current) void flush(active.current);
    };
    window.addEventListener('online', sync);
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      subscription.subscription.unsubscribe();
      window.clearTimeout(active.current?.timer);
      active.current = null;
      window.removeEventListener('online', sync);
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [publish, flush]);

  const update = useCallback((owner: string, name: Preference, apply: (previous: unknown) => unknown) => {
    const scope = active.current;
    if (!scope?.ready || scope.owner !== owner) return false;
    const current = currentValues(scope)[name];
    const next = apply(current);
    if (JSON.stringify(current) === JSON.stringify(next)) return true;
    scope.pending = { ...scope.pending, [name]: next };
    publish(scope);
    window.clearTimeout(scope.timer);
    scope.timer = window.setTimeout(() => void flush(scope), 120);
    return true;
  }, [publish, flush]);
  return <Preferences.Provider value={{ ...snapshot, update }}>{children}</Preferences.Provider>;
}

export function usePreferencesError() {
  return useContext(Preferences).error;
}

export function useSavedPreference<T>(name: Preference, storageKey: string, parse: (value: unknown) => T, text = false) {
  const cloud = useContext(Preferences);
  const [local, setLocal] = useState<{ key: string; value: T }>();
  const localValue = useRef(local);
  const remember = useCallback((entry: { key: string; value: T }) => {
    localValue.current = entry;
    setLocal(entry);
  }, []);
  useEffect(() => {
    if (communityCloud) return;
    const decode = (raw: string | null) => {
      let value: unknown;
      try { value = text ? raw : JSON.parse(raw ?? 'null'); } catch {}
      remember({ key: storageKey, value: parse(value) });
    };
    try { decode(localStorage.getItem(storageKey)); } catch { decode(null); }
    function sync(event: StorageEvent) {
      if (event.key === storageKey || event.key === null) decode(event.newValue);
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [parse, remember, storageKey, text]);
  const set = useCallback((apply: (previous: T) => T) => {
    if (communityCloud) return cloud.update(cloud.owner, name, previous => apply(parse(previous)));
    const entry = localValue.current;
    const next = apply(entry?.key === storageKey ? entry.value : parse(undefined));
    remember({ key: storageKey, value: next });
    try {
      localStorage.setItem(storageKey, text ? String(next) : JSON.stringify(next));
      return true;
    } catch { return false; }
  }, [cloud.owner, cloud.update, name, parse, remember, storageKey, text]);
  const raw = cloud.values[name];
  const parsed = useMemo(() => parse(raw), [parse, raw]);
  return {
    value: communityCloud ? parsed : local?.key === storageKey ? local.value : parsed,
    ready: communityCloud ? cloud.ready : local?.key === storageKey,
    set,
  };
}
