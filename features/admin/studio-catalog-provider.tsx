'use client';

import { createContext, useContext, type ReactNode } from 'react';
import Link from 'next/link';
import { useLocalAccount } from '@/lib/use-local-account';
import { canOpenStudioSection, useStudioAccess, type StudioAccess } from '@/lib/use-studio-access';
import { useStudio } from '@/lib/use-studio';

const StudioCatalogContext = createContext<ReturnType<typeof useStudio> | null>(null);
const StudioAccessContext = createContext<StudioAccess | null>(null);

export function StudioWorkspace({ children }: { children: ReactNode }) {
  const { account } = useLocalAccount();
  const { access, ready, error } = useStudioAccess(account);
  if (error) return <main style={{ padding: 40 }}><p role="alert">{error}</p><Link href="/room">В комнату</Link></main>;
  if (!ready || !account) return <main style={{ padding: 40 }}><p role="status">Проверяем доступ к Мастерской…</p></main>;
  if (!canOpenStudioSection(access, 'overview')) {
    return <main style={{ padding: 40 }}><h1>Мастерская для администратора</h1><p>У этого аккаунта пока нет прав Мастерской.</p><Link href="/room">В комнату</Link></main>;
  }
  return <StudioAccessContext.Provider value={access}><StudioCatalogProvider>{children}</StudioCatalogProvider></StudioAccessContext.Provider>;
}

export function useStudioWorkspaceAccess() { return useContext(StudioAccessContext); }

export function StudioCatalogProvider({ children }: { children: ReactNode }) {
  const catalog = useStudio(true);
  return <StudioCatalogContext.Provider value={catalog}>{children}</StudioCatalogContext.Provider>;
}

export function useStudioCatalog() {
  const catalog = useContext(StudioCatalogContext);
  if (!catalog) throw new Error('Studio catalog provider is missing.');
  return catalog;
}
