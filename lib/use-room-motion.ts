"use client";
import { useEffect, useState } from 'react';
import { useSavedPreference } from './player-preferences';
const motionOf = (value: unknown) => value === 'off' ? 'off' : 'on';
export function useRoomMotion() {
 const {value,ready,set}=useSavedPreference('motion','myroom:motion',motionOf,true);
 const [reduced,setReduced]=useState(false);
 useEffect(()=>{
  const query=window.matchMedia('(prefers-reduced-motion: reduce)');
  const update=()=>setReduced(query.matches);
  update();query.addEventListener('change',update);
  return ()=>query.removeEventListener('change',update);
 },[]);
 const toggle=()=>set(previous=>previous==='on'?'off':'on');
 return {enabled:ready&&value==='on'&&!reduced,reduced,toggle,ready};
}
