"use client";
import { accentLightsKey, accentLightsOf, type AccentLights } from '@/domain/accent-lights';
import { useSavedPreference } from './player-preferences';
import { communityCloud } from './community-client';

export function useAccentLights(onNotice: (message: string) => void) {
  const { value, ready, set } = useSavedPreference('lights', accentLightsKey, accentLightsOf);
  const update = (patch: Partial<AccentLights>) => {
    if (!set(current => accentLightsOf({ ...current, ...patch })) && !communityCloud)
      onNotice('Свет переключён, но браузер не разрешил сохранить настройку.');
  };
  const toggle = (key: 'garland' | 'desk') => update({ [key]: !value[key] });
  return { value, ready, toggle, update };
}
