"use client";
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Resident, ResidentAction, ResidentCommand, ResidentMode } from '@/domain/resident';
import { residentLookKey, residentLookOf, type ResidentLook } from '@/domain/resident-look';
import { useSavedPreference } from './player-preferences';

function residentModeOf(value: unknown): ResidentMode {
  return value === 'direct' || value === 'paused' || value === 'hidden' ? value : 'auto';
}

export type ResidentScene = { body: Resident | null; geometry: string; commandKey: number };
export function useRoomResident(scope: string) {
  const scene = useRef<ResidentScene>({ body: null, geometry: '', commandKey: 0 });
  const sequence = useRef(0);
  const { value: mode, set: setMode } = useSavedPreference('residentMode', 'myroom:resident-mode', residentModeOf, true);
  const { value: look, ready: lookReady, set: setLook } = useSavedPreference('residentLook', residentLookKey(scope), residentLookOf);
  const [status, setStatus] = useState('Осматривается');
  const [command, setCommand] = useState<ResidentCommand | null>(null);
  useEffect(() => {
    scene.current = { body: null, geometry: '', commandKey: sequence.current };
    setCommand(null); setStatus('Осматривается');
  }, [scope]);
  const saveLook = useCallback((value: ResidentLook) => setLook(() => residentLookOf(value)), [setLook]);
  const choose = useCallback((value: ResidentMode) => {
    setMode(() => value); setCommand(null);
  }, [setMode]);
  const send = useCallback((action: ResidentAction) => {
    choose('direct');
    setCommand({ key: ++sequence.current, action });
  }, [choose]);
  const sendSkill = useCallback((skillId: string) => {
    choose('direct');
    setCommand({ key: ++sequence.current, skillId });
  }, [choose]);
  const reactSkill = useCallback((skillId: string) => setCommand({key:++sequence.current,skillId}),[]);
  return { scene, mode, choose, status, setStatus, command, send, sendSkill, reactSkill, saveLook, look, lookReady };
}
