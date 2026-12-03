'use client';

import { useEffect, useState } from 'react';
import type { LocalAccount } from './local-auth';
import { communityClient, communityCloud } from './community-client';

export const catalogSections = ['items', 'categories', 'collections'] as const;
export const studioSections = [...catalogSections, 'music', 'settings'] as const;
export type StudioSection = (typeof studioSections)[number];
export type StudioAccess = { full: boolean; sections: StudioSection[] };
export const fullStudioAccess: StudioAccess = { full: true, sections: [] };
const noAccess: StudioAccess = { full: false, sections: [] };

export function canOpenStudioSection(access: StudioAccess, section: string) {
  return access.full || (section === 'overview' ? access.sections.length > 0 : access.sections.some(value => value === section));
}

let pending: { accountId: string; request: Promise<StudioAccess> } | undefined;

async function readStudioAccess(accountId: string) {
  if (pending?.accountId === accountId) return pending.request;
  const client = communityClient;
  if (!client) throw Error('Подключение Supabase не настроено.');
  const request = Promise.resolve(client.rpc('my_studio_access')).then(({ data, error }) => {
    if (error) throw error;
    return data as StudioAccess;
  });
  pending = { accountId, request };
  try {
    return await request;
  } finally {
    if (pending?.request === request) pending = undefined;
  }
}

export function useStudioAccess(account: LocalAccount | null) {
  const accountId = account?.id;
  const [resolved, setResolved] = useState<{ accountId: string; access: StudioAccess; error: string }>();

  useEffect(() => {
    if (!communityCloud || !accountId) return;
    let active = true;
    async function refresh() {
      try {
        const access = await readStudioAccess(accountId!);
        if (active) setResolved({ accountId: accountId!, access, error: '' });
      } catch {
        if (active) setResolved({ accountId: accountId!, access: noAccess, error: 'Не удалось проверить права в Supabase.' });
      }
    }
    const timer = window.setInterval(() => { if (!document.hidden) void refresh(); }, 30_000);
    window.addEventListener('focus', refresh);
    void refresh();
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [accountId]);

  if (!communityCloud) return { access: account?.role === 'admin' ? fullStudioAccess : noAccess, ready: true, error: '' };
  const current = accountId && resolved?.accountId === accountId ? resolved : undefined;
  return { access: current?.access ?? noAccess, ready: !accountId || Boolean(current), error: current?.error ?? '' };
}
