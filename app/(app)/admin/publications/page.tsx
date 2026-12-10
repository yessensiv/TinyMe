import { Suspense } from 'react';
import { StudioPage } from '@/features/admin/studio-page';

export default function Page() {
  return <Suspense><StudioPage section="publications" /></Suspense>;
}
