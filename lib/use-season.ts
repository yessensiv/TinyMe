"use client";
import {useEffect,useState} from 'react';
import {parseSeason,resolveSeason,seasonKey} from '@/domain/season';
import {communityCloud} from './community-client';
import {useSavedPreference} from './player-preferences';
export function useSeason(onNotice:(message:string)=>void){
 const {value:mode,ready,set}=useSavedPreference('season',seasonKey,parseSeason,true);
 const [date,setDate]=useState<Date|null>(null);
 useEffect(()=>{
  const refresh=()=>setDate(new Date());refresh();
  const timer=setInterval(refresh,60000);window.addEventListener('focus',refresh);
  return()=>{clearInterval(timer);window.removeEventListener('focus',refresh);};
 },[]);
 const choose=(value:string)=>{setDate(new Date());if(!set(() => parseSeason(value)) && !communityCloud)onNotice('Сезон изменён, но браузер не разрешил сохранить настройку.');};
 return {mode,season:date?resolveSeason(mode,date):'summer' as const,ready:ready && date!==null,choose};
}
