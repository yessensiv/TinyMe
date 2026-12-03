'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type AudioSource = {
  start(volume: number): Promise<void>;
  stop(): void;
  setVolume(volume: number): void;
  dispose(): void;
};

export function useAtmosphereSound<Source extends AudioSource>(
  makeSource: () => Source, volume: number, preferred: boolean | undefined, failure: string,
) {
  const engine = useRef<Source | null>(null);
  const level = useRef(volume);
  const pending = useRef<Promise<boolean> | null>(null);
  const soundRef = useRef(false);
  const [sound, setSound] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const setLevel = useCallback((next: number) => {
    level.current = next;
    engine.current?.setVolume(next);
  }, []);
  useEffect(() => { setLevel(volume); }, [setLevel, volume]);

  const play = useCallback((on: boolean): Promise<boolean> => {
    setError('');
    if (!on) {
      if (pending.current) {
        engine.current?.dispose();
        engine.current = null;
        pending.current = null;
        setBusy(false);
      } else engine.current?.stop();
      soundRef.current = false;
      setSound(false);
      return Promise.resolve(true);
    }
    if (soundRef.current) return Promise.resolve(true);
    if (pending.current) return pending.current;

    const source = engine.current ??= makeSource();
    setBusy(true);
    pending.current = source.start(level.current).then(() => {
      if (engine.current !== source) return false;
      source.setVolume(level.current);
      soundRef.current = true;
      setSound(true);
      return true;
    }).catch(() => {
      if (engine.current === source) {
        setError(failure);
        source.dispose();
      }
      return false;
    }).finally(() => {
      if (engine.current === source) {
        if (!soundRef.current) engine.current = null;
        pending.current = null;
        setBusy(false);
      }
    });
    return pending.current;
  }, [failure, makeSource]);

  useEffect(() => {
    if (preferred === undefined) return;
    if (!preferred) {
      if (soundRef.current || pending.current) void play(false);
      return;
    }
    // The browser requires an interaction on this device before playing saved sounds.
    if (sound || busy || error) return;
    function restore(event: Event) {
      if (event.isTrusted) void play(true);
    }
    window.addEventListener('click', restore);
    window.addEventListener('keydown', restore);
    return () => {
      window.removeEventListener('click', restore);
      window.removeEventListener('keydown', restore);
    };
  }, [preferred, sound, busy, error, play]);

  useEffect(() => () => {
    engine.current?.dispose();
    engine.current = null;
    pending.current = null;
    soundRef.current = false;
  }, []);
  return { engine, sound, busy, error, play, setLevel };
}
