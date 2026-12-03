import type { ReactNode } from 'react';
import LocalAccess from '@/components/LocalAccess';
import { StudioWorkspace } from '@/features/admin/studio-catalog-provider';

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <LocalAccess>
      <StudioWorkspace>{children}</StudioWorkspace>
    </LocalAccess>
  );
}
