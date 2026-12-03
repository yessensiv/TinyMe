"use client";
import { useEffect, useState } from 'react';
import { resolveDaylight, validLightingMode, type LightingMode } from '@/domain/lighting';
import { useSavedPreference } from './player-preferences';
const lightingOf = (value: unknown): LightingMode => validLightingMode(value) ? value : 'evening';
export function useRoomLighting() {
 const { value: mode, ready, set } = useSavedPreference('lighting', 'myroom:lighting', lightingOf, true);
 const [daylight,setDaylight]=useState(.28);
 useEffect(()=>{
  const update=()=>setDaylight(resolveDaylight(mode,new Date()));
  update();const timer=setInterval(update,30000);
  const visible=()=>{if(!document.hidden)update();};
  document.addEventListener('visibilitychange',visible);window.addEventListener('focus',update);
  return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',visible);window.removeEventListener('focus',update);};
 },[mode]);
 const choose=(value:LightingMode)=>{set(() => value);};
 return {mode,daylight,choose,ready};
}
