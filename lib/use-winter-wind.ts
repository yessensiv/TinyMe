'use client';

import { rainVolume } from '@/domain/rain';
import { communityCloud } from './community-client';
import { useSavedPreference } from './player-preferences';
import { useAtmosphereSound } from './use-atmosphere-sound';
import { WinterWind } from './winter-wind';

function windOf(value: unknown) {
  const saved = value as { sound?: boolean; volume?: number } | null | undefined;
  return { sound: saved?.sound === true, volume: rainVolume(saved?.volume) };
}
const windSound = () => new WinterWind();

export function useWinterWind() {
  const { value, ready, set } = useSavedPreference('wind', 'myroom:winter-wind', windOf);
  const audio = useAtmosphereSound(windSound, value.volume, communityCloud ? value.sound : undefined,
    'Не удалось включить ветер. Попробуй ещё раз.');
  const changeVolume = (value: number) => {
    const volume = rainVolume(value);
    audio.setLevel(volume);
    set(previous => ({ ...previous, volume }));
  };
  const setSoundEnabled = (sound: boolean) => {
    if (!ready) return Promise.resolve(false);
    if (communityCloud) set(previous => ({ ...previous, sound }));
    return audio.play(sound);
  };
  const toggleSound = () => setSoundEnabled(!audio.sound);
  return { volume: value.volume, ready, sound: audio.sound, busy: audio.busy,
    error: audio.error, toggleSound, setSoundEnabled, changeVolume };
}
