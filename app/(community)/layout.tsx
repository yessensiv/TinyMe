import type { ReactNode } from 'react';
import { CommunitySessionProvider } from '@/features/community/community-session';

export default function CommunityLayout({ children }: { children: ReactNode }) {
  return <CommunitySessionProvider>{children}</CommunitySessionProvider>;
}
