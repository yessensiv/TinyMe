'use client';
import { Suspense } from 'react';
import { StudioPage } from './studio-page';
import { StudioCatalogProvider } from './studio-catalog-provider';

export function AdminPanel() {
  return <StudioCatalogProvider><Suspense><StudioPage section="overview"/></Suspense></StudioCatalogProvider>;
}
