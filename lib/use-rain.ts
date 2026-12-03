'use client';

import { rainVolume } from '@/domain/rain';
import { snowIntensity as normalizeSnow } from '@/domain/snow';
import { communityCloud } from './community-client';
import { useSavedPreference } from './player-preferences';
import { useAtmosphereSound } from './use-atmosphere-sound';
import { RainSound } from './rain-sound';

type RainPreferences = { enabled: boolean; sound: boolean; volume: number; snowIntensity: number };
function rainOf(value: unknown): RainPreferences {
  const saved = value as Partial<RainPreferences> | null | undefined;
  return {
    enabled: saved?.enabled === true,
    sound: saved?.sound === true,
    volume: rainVolume(saved?.volume),
    snowIntensity: normalizeSnow(saved?.snowIntensity),
  };
}
const rainSound = () => new RainSound();

export function useRain() {
  const { value, ready, set } = useSavedPreference('rain', 'myroom:rain', rainOf);
  const { enabled, volume, snowIntensity } = value;
  const audio = useAtmosphereSound(rainSound, volume, communityCloud ? value.sound : undefined,
    'Не удалось включить дождь. Попробуй ещё раз.');
  const configure = (settings: Omit<RainPreferences, 'sound'>) => {
    const next = rainOf(settings);
    audio.setLevel(next.volume);
    set(previous => ({ ...next, sound: previous.sound }));
  };
  const changeVolume = (value: number) => {
    const next = rainVolume(value);
    audio.setLevel(next);
    set(previous => ({ ...previous, volume: next }));
  };
  const changeSnowIntensity = (value: number) => set(previous => ({ ...previous, snowIntensity: normalizeSnow(value) }));
  const toggle = () => set(previous => ({ ...previous, enabled: !previous.enabled }));
  const setSoundEnabled = (sound: boolean) => {
    if (!ready) return Promise.resolve(false);
    if (communityCloud) set(previous => ({ ...previous, sound }));
    return audio.play(sound);
  };
  const toggleSound = () => setSoundEnabled(!audio.sound);
  return { configure, enabled, volume, snowIntensity, ready, sound: audio.sound, busy: audio.busy,
    error: audio.error, toggle, toggleSound, setSoundEnabled, changeVolume, changeSnowIntensity };
}
