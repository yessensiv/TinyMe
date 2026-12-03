'use client';

import { useEffect, useRef, useState } from 'react';
import { rainVolume } from '@/domain/rain';
import { nextStormDelay, stormStrike, type Lightning } from '@/domain/storm';
import { communityCloud } from './community-client';
import { useSavedPreference } from './player-preferences';
import { useAtmosphereSound } from './use-atmosphere-sound';
import { ThunderSound } from './thunder-sound';

type StormPreferences = { enabled: boolean; sound: boolean; volume: number };
function stormOf(value: unknown): StormPreferences {
  const saved = value as Partial<StormPreferences> | null | undefined;
  return { enabled: saved?.enabled === true, sound: saved?.sound === true, volume: rainVolume(saved?.volume) };
}
const thunderSound = () => new ThunderSound();

export function useStorm(motionEnabled: boolean) {
  const { value, ready, set } = useSavedPreference('storm', 'myroom:storm', stormOf);
  const { enabled, volume } = value;
  const audio = useAtmosphereSound(thunderSound, volume, communityCloud ? value.sound : undefined,
    'Не удалось загрузить гром. Попробуй ещё раз.');
  const [flash, setFlash] = useState<Lightning | null>(null);
  const [cooldown, setCooldown] = useState(false);
  const last = useRef(-Infinity);
  const cooldownTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(cooldownTimer.current), []);

  const strike = () => {
    const now = performance.now();
    if (document.hidden || now - last.current < 8000) return;
    last.current = now;
    const event = stormStrike(now);
    if (enabled && motionEnabled) setFlash(event);
    if (audio.sound) audio.engine.current?.play(event);
    setCooldown(true);
    clearTimeout(cooldownTimer.current);
    cooldownTimer.current = setTimeout(() => setCooldown(false), 8000);
  };
  const strikeRef = useRef(strike);
  strikeRef.current = strike;
  useEffect(() => {
    if (!enabled && !audio.sound) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      strikeRef.current();
      timer = setTimeout(tick, nextStormDelay());
    };
    timer = setTimeout(tick, 2500);
    return () => clearTimeout(timer);
  }, [enabled, audio.sound]);

  const configure = (settings: Omit<StormPreferences, 'sound'>) => {
    const next = stormOf(settings);
    audio.setLevel(next.volume);
    setFlash(null);
    set(previous => ({ ...next, sound: previous.sound }));
  };
  const toggle = () => {
    set(previous => ({ ...previous, enabled: !previous.enabled }));
    setFlash(null);
  };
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
  return { configure, enabled, volume, ready, flash: enabled ? flash : null, sound: audio.sound, busy: audio.busy,
    error: audio.error, cooldown, toggle, toggleSound, setSoundEnabled, changeVolume, strike, motionEnabled };
}
