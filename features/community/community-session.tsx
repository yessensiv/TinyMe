'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { useLocalAccount } from '@/lib/use-local-account';
import { useCommunity } from '@/lib/use-community';
import { useStudioAccess, type StudioAccess } from '@/lib/use-studio-access';

const CommunitySession = createContext<{
  model: ReturnType<typeof useCommunity>;
  access: StudioAccess;
} | null>(null);

export function CommunitySessionProvider({ children }: { children: ReactNode }) {
  const account = useLocalAccount();
  const model = useCommunity(account);
  const { access } = useStudioAccess(account.account);
  return <CommunitySession.Provider value={{ model, access }}>{children}</CommunitySession.Provider>;
}

export function useCommunitySession() {
  const session = useContext(CommunitySession);
  if (!session) throw Error('Community session is missing.');
  return session;
}
