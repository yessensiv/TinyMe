"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import packageInfo from "../package.json";
import ThemeSelector from "./ThemeSelector";
import LocalAccountPanel from "./LocalAccountPanel";
import { useLocalAccount } from '@/lib/use-local-account';
import { listeningMinutes, listeningPrizes } from '@/domain/interests';
import { useEffect, useState, useCallback, useLayoutEffect, useRef, useMemo } from "react";
import {
  Search,
  Snowflake,
  Music2,
  Coins,
  Leaf,
  Plus,
  Minus,
  Check,
  ArrowRight,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Repeat,
  Shuffle,
  Palette,
  Sparkles,
  LampDesk,
  X,
  HardDrive,
  CloudRain,
  Sun,
  Moon,
  Move,
  Expand,
  Minimize,
  Undo2,
} from "lucide-react";
import { diaryShelfId, showcaseItems } from "@/engine/isometric";
import {availablePlacement, initialPlacement} from '@/domain/drag';
import { defaultShopFilters, isShopPath, readShopFilters, shopCardId, shopCardTarget, shopHref, shopProductId, shopProductPath, type ShopFilters } from '@/domain/shop';
import {posterArt} from '@/engine/poster-assets';
import type {Product} from '@/domain/model';
import {useStudio} from '@/lib/use-studio';
import {studioProducts} from '@/domain/studio';
import { productOf as originalProductOf, placementError, Item, type Placement } from "@/domain/model";
import { usePlacementHistory } from '@/lib/use-placement-history';
import { useRoom } from "@/lib/use-room";
import { communityCloud } from '@/lib/community-client';
import { usePreferencesError } from '@/lib/player-preferences';
import { useAtmosphere } from "@/lib/use-atmosphere";
import { useWinterWind } from "@/lib/use-winter-wind";
import { useRain } from "@/lib/use-rain";
import { useStorm } from "@/lib/use-storm";
import RainPanel from "./RainPanel";
import Select from "./Select";
import { useRoomLighting } from "@/lib/use-room-lighting";
import { useSeason } from '@/lib/use-season';
import { seasonNames, seasons } from '@/domain/season';
import { useAccentLights } from '@/lib/use-accent-lights';
import { lightingName } from "@/domain/lighting";
import { useRoomMotion } from "@/lib/use-room-motion";
import { useMusic } from "@/lib/use-music";
import type { StatisticsPeriod } from "@/lib/music-statistics";
import ResidentPanel from './ResidentPanel';
import { useRoomResident } from '@/lib/use-room-resident';

import { appearanceOf, colorPresets, type Appearance } from "@/domain/appearance";
import FurnitureColorPanel from "./FurnitureColorPanel";
import FurniturePreview from "./FurniturePreview";
import FurnitureInspector from "./FurnitureInspector";
import RoomStage from "./RoomStage";
import AppNavigation from "./AppNavigation";

import SessionStrip from "./SessionStrip";
import NotificationCenter from "./NotificationCenter";
import { useNotifications } from "@/lib/use-notifications";
import { useNotificationSound } from "@/lib/use-notification-sound";
const CollectibleViewer=dynamic(()=>import('./CollectibleViewer'),{ssr:false});
const ResidentWardrobe=dynamic(()=>import('./ResidentWardrobe'),{ssr:false});
const InterestShelf = dynamic(() => import('./InterestShelf'));
const MusicLibrary = dynamic(() => import('./MusicLibrary'));
const MusicStatistics = dynamic(() => import('./MusicStatistics'));
const RoomShop = dynamic(() => import('./RoomShop'), {
  loading: () => <p role="status">Открываем магазин…</p>,
});
const RoomCanvas = dynamic(() => import("./RoomCanvas"), {
  ssr: false,
  loading: () => (
    <div className="room-loading">
      <Leaf size={16}  strokeWidth={1.75}/>
      <p>Открываем твою комнату…</p>
    </div>
  ),
});
function mm(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}
export default function MyRoom({ initialView = 'room', initialProductId }: { initialView?: 'room' | 'graph' | 'shop'; initialProductId?: string }) {
  const r = useRoom();
  const preferenceError = usePreferencesError();
  const setNotice = r.setNotice;
  useEffect(() => { if (preferenceError) setNotice(preferenceError); }, [preferenceError, setNotice]);
  const studio=useStudio();
  const liveProducts=useMemo(()=>new Map(studio.data?studioProducts(studio.data,false).map(p=>[p.id,p]):[]),[studio.data]);
  const productOf = useCallback((item: Item) => {
    const original = originalProductOf(item);
    const live = liveProducts.get(item.productId);
    return live ? { ...original, name: live.name, category: live.category } : original;
  }, [liveProducts]);
  const identity = useLocalAccount();
  const libraryOwner = r.user?.id ?? identity.account?.id ?? 'guest';
  const [interestShelf,setInterestShelf] = useState('');
  const moves = usePlacementHistory(r.room.items, r.user?.id ?? 'guest', r.command, r.setNotice);
  const notificationSound = useNotificationSound();
  const notifications = useNotifications({ scope: r.user?.id ?? "guest", loaded: r.loaded, balance: r.room.balance }, r.notice, notificationSound.play);
  const motion = useRoomMotion();
  const resident = useRoomResident(r.user?.id ?? 'guest');
  const [wardrobe, setWardrobe] = useState(false);
  const lighting = useRoomLighting();
  const accentLights = useAccentLights(r.setNotice);
  const season=useSeason(r.setNotice);
  const rain = useRain();
  const wind = useWinterWind();
  const storm = useStorm(motion.enabled);
  const atmosphere=useAtmosphere({lighting,season,accentLights,rain,storm,wind},r.setNotice);
  const [rainOpen,setRainOpen]=useState(false);
  const music = useMusic(libraryOwner, r.setNotice);
  const musicYear=new Date().getFullYear();
  const minutesThisYear=listeningMinutes(music.music.stats,musicYear);
  const [restMode,setRestMode]=useState(false);
  const [restVolumeOpen,setRestVolumeOpen]=useState(false);
  useEffect(()=>{
    if(!restMode || !restVolumeOpen)return;
    const panel=document.getElementById('player-volume-controls');
    const trigger=document.querySelector<HTMLButtonElement>('.rest-volume-trigger');
    let timer:ReturnType<typeof setTimeout>;
    let dragging=false;
    const close=()=>{
      if(panel?.contains(document.activeElement))trigger?.focus();
      setRestVolumeOpen(false);
    };
    const schedule=()=>{clearTimeout(timer);if(!dragging)timer=setTimeout(close,2000);};
    const down=(event:PointerEvent)=>{
      if(panel?.contains(event.target as Node)){dragging=true;clearTimeout(timer);}
      else if(!trigger?.contains(event.target as Node))setRestVolumeOpen(false);
    };
    const release=()=>{if(dragging){dragging=false;schedule();}};
    schedule();
    document.addEventListener('pointerdown',down);
    document.addEventListener('pointerup',release);
    document.addEventListener('pointercancel',release);
    panel?.addEventListener('input',schedule);
    panel?.addEventListener('keydown',schedule);
    return()=>{
      clearTimeout(timer);
      document.removeEventListener('pointerdown',down);
      document.removeEventListener('pointerup',release);
      document.removeEventListener('pointercancel',release);
      panel?.removeEventListener('input',schedule);
      panel?.removeEventListener('keydown',schedule);
    };
  },[restMode,restVolumeOpen]);
  const restTrigger=useRef<HTMLButtonElement>(null);
  const restExit=useRef<HTMLButtonElement>(null);
  const restPlayer=useRef<HTMLElement>(null);
  const shell=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(!restMode || !restPlayer.current)return;const player=restPlayer.current;const measure=()=>shell.current?.style.setProperty('--rest-player-height',`${player.getBoundingClientRect().height}px`);measure();const observer=new ResizeObserver(measure);observer.observe(player);return()=>observer.disconnect();},[restMode]);
  useEffect(()=>{if(!restMode)return;const overflow=document.body.style.overflow;document.body.style.overflow='hidden';restExit.current?.focus();const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){setRainOpen(false);setRestMode(false);}};window.addEventListener('keydown',escape);return()=>{document.body.style.overflow=overflow;window.removeEventListener('keydown',escape);restTrigger.current?.focus();};},[restMode]);
  const lastMusicVolume=useRef(.3);
  useEffect(()=>{if(music.music.volume>0)lastMusicVolume.current=music.music.volume;},[music.music.volume]);
  const [{ view, shopOpened }, setViewState] = useState<{ view: string; shopOpened: boolean }>(() => ({
    view: initialView,
    shopOpened: initialView === 'shop',
  }));
  const setView = useCallback((next: string) => {
    setViewState(current => current.view === next ? current : {
      view: next,
      shopOpened: current.shopOpened || next === 'shop',
    });
  }, []);
  const [productId, setProductId] = useState(initialProductId);
  const [shopFilters, setShopFilters] = useState(defaultShopFilters);
  const [shopReturnTarget, setShopReturnTarget] = useState<string>();

  useLayoutEffect(()=>{
    const read=()=>{
      const url=new URL(window.location.href);
      if (isShopPath(url.pathname)) {
        setProductId(shopProductId(url.pathname));
        setShopFilters(readShopFilters(url.searchParams));
        setShopReturnTarget(shopCardTarget(url.hash));
        setView('shop');
      } else if(url.pathname==='/graph') {

        setView('graph');
      } else if(url.pathname==='/room') {
        setProductId(undefined);
        const desired=url.searchParams.get('view');
        if (desired === 'shop') {
          setShopFilters(readShopFilters(url.searchParams));
          setShopReturnTarget(shopCardTarget(url.hash));
        }
        setView(desired==='interests'?'progress':desired&&['progress','shop','inventory','music','stats','profile','settings'].includes(desired)?desired:'room');
      }
    };
    read();window.addEventListener('popstate',read);
    return()=>window.removeEventListener('popstate',read);
  },[setView]);
  const interestGraph=(open:boolean)=>{
    window.history.pushState(null,'',open?'/graph':'/room?view=interests');
    setView(open?'graph':'progress');
  };
  const [inventorySearch,setInventorySearch]=useState('');
  const [inventoryStatus,setInventoryStatus]=useState('Все');
  const [inventoryCategory,setInventoryCategory]=useState('Все категории');
  const [inventorySort,setInventorySort]=useState('newest');
  const panelLocation = view === 'shop' && productId !== undefined ? shopProductPath(productId) : view;
  const previousView=useRef(panelLocation);
  useLayoutEffect(()=>{
    if(previousView.current===panelLocation)return;
    previousView.current=panelLocation;
    window.scrollTo({top:0,behavior:'instant'});
    document.getElementById('main-content')?.scrollTo({top:0,behavior:'instant'});
    const heading=document.querySelector<HTMLElement>(view==='room'?'.room-heading h1':'main h1');
    if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}
  },[view, panelLocation]);
  const [inspect,setInspect]=useState<{product:Product;color?:string|null}|null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState<Placement | null>(null);
  const [furnitureColor, setFurnitureColor] = useState<{id:string;color:string|null} | null>(null);
  const [colorDraft, setColorDraft] = useState<Appearance | null>(null);
  useEffect(()=>{
    const activePanel=()=>document.querySelector<HTMLElement>('#furniture-colors, #room-colors, .accent-settings[open], .rest-mode #player-volume-controls[data-open="true"]');
    const close=(panel:HTMLElement,restoreFocus:boolean)=>{
      if(r.busy)return;
      const trigger=panel.matches('details')?panel.querySelector<HTMLElement>('summary'):document.querySelector<HTMLElement>(`[aria-controls="${panel.id}"]`);
      if(panel.matches('details'))(panel as HTMLDetailsElement).open=false;
      else if(panel.id==='player-volume-controls')setRestVolumeOpen(false);
      else if(panel.id==='room-colors')setColorDraft(null);
      else setFurnitureColor(null);
      if(restoreFocus)trigger?.focus({preventScroll:true});
    };
    const outside=(event:Event)=>{
      const panel=activePanel(),target=event.target as Element;
      if(!panel || !target.isConnected || panel.contains(target) || target.closest('[role="listbox"], .rain-panel, .resident-wardrobe'))return;
      if(panel.id==='furniture-colors' && target.closest('.resident-growth-panel'))return;
      if(panel.id && target.closest(`[aria-controls="${panel.id}"]`))return;
      close(panel,false);
    };
    const escape=(event:KeyboardEvent)=>{
      const panel=activePanel();
      if(event.key==='Escape' && !event.defaultPrevented && panel && !document.querySelector('[role="listbox"]')){
        event.preventDefault();event.stopPropagation();close(panel,true);
      }
    };
    document.addEventListener('pointerdown',outside);
    document.addEventListener('click',outside);
    document.addEventListener('keydown',escape,true);
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('click',outside);document.removeEventListener('keydown',escape,true);};
  },[r.busy]);
  const [zoom, setZoom] = useState(1);
  const [showcase, setShowcase] = useState(false);
  const [expanded, setExpanded] = useState(false);
  // Decorative effects may degrade independently of the scene renderer.
  const [quietEffects,setQuietEffects]=useState(false);
  useEffect(()=>{
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){setQuietEffects(true);return;}
    let frame=0,previous=0,total=0,count=0;
    const tick=(now:number)=>{
      if(document.hidden){previous=0;frame=requestAnimationFrame(tick);return;}
      if(previous){total+=now-previous;count++;}previous=now;
      if(count<180)frame=requestAnimationFrame(tick);
      else if(total/count>1000/52)setQuietEffects(true);
    };
    const timer=setTimeout(()=>{frame=requestAnimationFrame(tick);},3000);
    return()=>{clearTimeout(timer);cancelAnimationFrame(frame);};
  },[]);
  const [paletteOpen,setPaletteOpen]=useState(false);
  useEffect(()=>{
    const undo=(event:KeyboardEvent)=>{
      const target=event.target as HTMLElement;
      if(view!=='room'||restMode||draft||r.busy||!moves.canUndo||event.shiftKey||event.altKey||event.repeat||!(event.ctrlKey||event.metaKey)||event.key.toLowerCase()!=='z')return;
      if(target.closest('input,textarea,select,[contenteditable="true"],[role="dialog"]'))return;
      event.preventDefault();void moves.undo();
    };
    window.addEventListener('keydown',undo);
    return()=>window.removeEventListener('keydown',undo);
  },[view,restMode,draft,r.busy,moves]);
  const [islandOpen,setIslandOpen]=useState(false);
  const [purchaseThreshold, setPurchaseThreshold] = useState(100);
  useEffect(() => {
    try {
      const value = localStorage.getItem('tinyme:purchase-threshold');
      if (value !== null && /^\d{1,7}$/.test(value)) setPurchaseThreshold(Number(value));
    } catch {}
  }, []);
  const dockReturn=useRef<HTMLElement|null>(null);
  const navigate=(next:string,nextProductId?:string)=>{
    const url = new URL(window.location.href);
    if (next === 'shop') {
      const returnTo = nextProductId === undefined && view === 'shop' ? productId : undefined;
      const path = shopHref(shopFilters, nextProductId, returnTo);
      if (url.pathname === '/room' && view !== 'room' && !url.searchParams.has('view')) {
        window.history.replaceState(null, '', `/room?view=${encodeURIComponent(view)}`);
      }
      if (nextProductId !== undefined && view === 'shop' && productId === undefined) {
        window.history.replaceState(null, '', shopHref(shopFilters, undefined, nextProductId));
      }
      if (url.pathname + url.search + url.hash !== path) window.history.pushState(null, '', path);
      setProductId(nextProductId);
      setShopReturnTarget(returnTo === undefined ? undefined : shopCardId(returnTo));
    } else if (next === 'progress' || url.pathname === '/graph' || isShopPath(url.pathname) || url.searchParams.has('view')) {
      const path = next === 'room' ? '/room' : `/room?view=${next==='progress'?'interests':encodeURIComponent(next)}`;
      if (url.pathname + url.search !== path) window.history.pushState(null, '', path);
      setProductId(undefined);
    }
    if(next==='progress')setInterestShelf('');
    dockReturn.current=document.activeElement as HTMLElement;
    if(next!=='room'){setExpanded(false);setSelected(null);setDraft(null);setRainOpen(false);setColorDraft(null);setFurnitureColor(null);}
    setView(next);
  };
  const updateShopFilters = useCallback((filters: ShopFilters) => {
    window.history.replaceState(null, '', shopHref(filters));
    setShopFilters(filters);
    setShopReturnTarget(undefined);
  }, []);
  useEffect(()=>{const prior=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=prior;};},[]);
  useEffect(()=>{
    if(view==='room')return;
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!e.defaultPrevented&&!document.querySelector('dialog[open]')){if(window.location.pathname==='/graph'||isShopPath(window.location.pathname))window.history.pushState(null,'','/room');setProductId(undefined);setView('room');requestAnimationFrame(()=>dockReturn.current?.focus({preventScroll:true}));}};
    document.addEventListener('keydown',escape);return()=>document.removeEventListener('keydown',escape);
  },[view,setView]);
  const [period, setPeriod] = useState<StatisticsPeriod>("7");
  const ownedCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const owned of r.room.items) counts.set(owned.productId, (counts.get(owned.productId) ?? 0) + 1);
    return counts;
  }, [r.room.items]);
  const inInventory = view === 'inventory';
  const inventory = useMemo(() => {
    if (!inInventory) return [];
    return r.room.items.map((item, index) => {
      const product = productOf(item);
      const searchText = [product.name, product.category, product.game ?? ''].join(' ').toLocaleLowerCase('ru').replaceAll('ё', 'е');
      return { item, index, product, searchText };
    });
  }, [inInventory, r.room.items, productOf]);
  const inventoryCategories = useMemo(
    () => [...new Set(inventory.map(({ product }) => product.category))].sort((a, b) => a.localeCompare(b, 'ru')),
    [inventory],
  );
  const inventoryNames = useMemo(
    () => new Map(inventory.map(({ item, product }) => [item.id, product.name])),
    [inventory],
  );
  const inventoryItems = useMemo(() => {
    const query = inventorySearch.trim().toLocaleLowerCase('ru').replaceAll('ё', 'е');
    return inventory.filter(({ item, product, searchText }) =>
      (inventoryStatus === 'Все' || (inventoryStatus === 'В комнате' ? item.x !== null : item.x === null))
      && (inventoryCategory === 'Все категории' || product.category === inventoryCategory)
      && searchText.includes(query)
    ).sort((a, b) => {
      if (inventorySort === 'name') return a.product.name.localeCompare(b.product.name, 'ru');
      if (inventorySort === 'price-asc') return a.product.price - b.product.price;
      if (inventorySort === 'price-desc') return b.product.price - a.product.price;
      return inventorySort === 'oldest' ? a.index - b.index : b.index - a.index;
    });
  }, [inventory, inventoryCategory, inventorySearch, inventorySort, inventoryStatus]);
  const resetInventoryFilters = () => { setInventorySearch(''); setInventoryStatus('Все'); setInventoryCategory('Все категории'); };
  const item = r.room.items.find((i) => i.id === selected);
  const inspectorItem = view === 'room' && !showcase && !colorDraft && !furnitureColor ? item : undefined;
  const colorItem = view === 'room' && !showcase && furnitureColor ? item : undefined;
  const notificationCenter = <NotificationCenter notifications={view === 'shop' ? notifications.notifications.filter(entry => entry.kind !== 'coins') : notifications.notifications} onRemove={notifications.remove} inline={!!(inspectorItem || colorItem)} />;
  const draftError =
    item && draft
      ? placementError(r.room.items, item, draft.x, draft.y, draft.rotation, draft.parentId ?? null, draft.supportLevel??0, draft.wallHeight, draft.wallSide)
      : null;
  const selectItem = (id: string) => {
    setExpanded(true);
    setRainOpen(false);
    setColorDraft(null);
    setFurnitureColor(null);
    setSelected(id);
    setDraft(null);
  };
  const edit = (i: Item) => {
    setShowcase(false);
    setRainOpen(false);
    setColorDraft(null);
    setExpanded(true);
    setFurnitureColor(null);
    setSelected(i.id);
    const start = initialPlacement(i);
    setDraft(i.x === null ? availablePlacement(r.room.items, i, start) ?? start : start);
    setView("room");
  };
  const openFurnitureColor = (target: Item) => {
    setExpanded(true);
    setSelected(target.id); setDraft(null); setColorDraft(null); setShowcase(false); setView('room');
    setRainOpen(false);
    setFurnitureColor({id:target.id,color:target.color ?? null});
  };
  const storeItem = async (target: Item) => {
    if (r.busy || target.x === null) return;
    const hasContents = r.room.items.some(i => i.parentId === target.id);
    if (await r.command('remove', {id: target.id})) {
      setDraft(null); setSelected(null); setFurnitureColor(null); setExpanded(false);
      r.setNotice(hasContents ? 'Мебель и вещи на ней убраны в «Мои вещи». Их можно поставить обратно.' : `${productOf(target).name} — в «Моих вещах». Можно поставить обратно в любое время.`);
    }
  };
  const place = async () => {
    if (!item || !draft || draftError) return;
    if (await moves.move({ id: item.id, ...draft })) {
      setDraft(null);
      r.setNotice("Предмет на своём месте");
    }
  };
  const rotateItem = async (id: string, direction: number) => {
    if (r.busy || colorDraft || furnitureColor) return;
    const target = r.room.items.find(i => i.id === id);
    if (!target) return;
    if(productOf(target).surface==='wall')return;
    if (draft && selected === id) {
      setDraft({ ...draft, rotation: (draft.rotation + direction * 90 + 360) % 360 });
      return;
    }
    if(target.x===null || target.y===null)return;
    const rotation = (target.rotation + direction * 90 + 360) % 360;
    const placement = {...initialPlacement(target), rotation};
    const error = placementError(r.room.items, target, placement.x, placement.y, rotation, placement.parentId, placement.supportLevel);
    if (error) { r.setNotice(error + ". Сначала передвиньте предмет на свободное место."); return; }
    if (await moves.move({ id, ...placement })) r.setNotice("Поворот сохранён");
  };
  return (
    <div ref={shell} style={{"--ambient":storm.enabled?"#a99cca":rain.enabled?(season.season==='winter'?"#9fbfc9":"#91a5bd"):lighting.daylight>.8?"#b9bda2":lighting.daylight>.2?"#c49e8e":"#a79cc4"} as React.CSSProperties} className={`app-shell immersive ${restMode?"rest-mode":""}`} data-view={view} data-palette={paletteOpen} data-effects={quietEffects?"quiet":"full"}>
      {restMode && <div className="rest-topbar">
        <div className="rest-atmosphere" role="group" aria-label="Атмосфера в режиме отдыха">
          <button className="button secondary" aria-expanded={rainOpen} aria-controls="rain-settings" onClick={()=>setRainOpen(!rainOpen)}><CloudRain size={16} strokeWidth={1.75}/>Атмосфера</button>
          <Select aria-label="Свет в режиме отдыха" disabled={!lighting.ready} value={lighting.mode} onValueChange={value=>lighting.choose(value as 'auto'|'day'|'evening'|'night')} options={[{value:'auto',label:'Авто'},{value:'day',label:'День'},{value:'evening',label:'Вечер'},{value:'night',label:'Ночь'}]}/>
          <Select aria-label="Сезон в режиме отдыха" disabled={!season.ready} value={season.mode} onValueChange={value=>season.choose(value as typeof season.mode)} options={[{value:'auto',label:'Авто · сезон'},...seasons.map(value=>({value,label:seasonNames[value]}))]}/>
          <Select aria-label="Движение персонажа" disabled={!resident.lookReady} value={resident.mode} onValueChange={value=>resident.choose(value as typeof resident.mode)} options={[{value:'auto',label:'Житель · сам'},{value:'direct',label:'Идти по клику'},{value:'paused',label:'Житель · пауза'},{value:'hidden',label:'Скрыть жителя'}]}/>
          {!motion.enabled && <button className="button secondary" disabled={motion.reduced} onClick={motion.toggle}>{motion.reduced?'Движение ограничено системой':'Включить движение'}</button>}
        </div>
        <button ref={restExit} className="button secondary rest-exit" onClick={()=>{setRainOpen(false);setRestMode(false);}}><X size={16} strokeWidth={1.75}/>Вернуться <span>· Esc</span></button>
      </div>}
      {restMode && rainOpen && <RainPanel atmosphere={atmosphere} wind={wind} winter={season.season==='winter'} rain={rain} storm={storm} onClose={()=>setRainOpen(false)}/>}
      <a className="skip-link" href="#main-content">К содержимому</a>
      <AppNavigation
        view={view==='graph'?'progress':view}
        onNavigate={navigate}
        balance={r.room.balance}
        activeMs={r.room.activeMs} running={r.timerRunning}
        status={r.status}
        cloud={!!r.user}
      />
      <div className="immersive-room">

              <div className="page-heading room-heading">
                <div>
                  <span className="room-overline">
                    Твоё личное пространство
                  </span>
                  <h1>{lighting.daylight>=.8?"Тихий день":lighting.daylight<=.2?"Тихая ночь":"Тихий вечер"}</h1>
                  <p>У всего свой ритм. Здесь — твой.</p>
                </div>
                <div className="room-heading-actions"><button ref={restTrigger} className="button secondary" onClick={()=>{setSelected(null);setDraft(null);setExpanded(false);setRainOpen(false);setFurnitureColor(null);setColorDraft(null);setRestMode(true);}}><Moon size={16} strokeWidth={1.75}/>Режим отдыха</button>
                <button
                  className="button secondary"
                  title="Обустроить комнату"
                  onClick={() => setView("inventory")}
                >
                  <Move size={16}  strokeWidth={1.75}/>
                  Обустроить
                </button></div>
                <div className="room-secondary-actions">
                  <button className="palette-trigger button secondary" aria-expanded={paletteOpen} onClick={()=>setPaletteOpen(v=>!v)}><CloudRain size={16}/>Атмосфера</button>
                  {item && !showcase && !colorDraft && !furnitureColor && moves.canUndo && <button className="button secondary undo-move" disabled={r.busy || !!draft} onClick={()=>void moves.undo()} title="Отменить перестановку · Ctrl+Z" aria-keyshortcuts="Control+z Meta+z"><Undo2 size={16}/>Отменить</button>}
                </div>
              </div>
              <div
                className="room-view-switch"
                aria-label="Режим просмотра комнаты"
              >
                <button
                  aria-pressed={!showcase}
                  onClick={() => setShowcase(false)}
                >
                  Моя комната
                </button>
                <button
                  aria-pressed={showcase}
                  onClick={() => {
                    setColorDraft(null);
                    setFurnitureColor(null);
                    setShowcase(true);
                    setDraft(null);
                    setSelected(null);
                  }}
                >
                  Пример интерьера
                </button>
                <span>
                  {showcase
                    ? "Образец обстановки"
                    : "Твоя мебель и расстановка"}
                </span>
              </div>
              <div className="room-layout" inert={view !== "room"}>
                <RoomStage
                  expanded={expanded}
                  onClose={() => { setDraft(null); setSelected(null); setExpanded(false); }}
                  inspector={inspectorItem && <FurnitureInspector
                    key={inspectorItem.id} item={inspectorItem} items={r.room.items} draft={draft} error={draftError} busy={r.busy} notifications={notificationCenter}
                    onDraft={setDraft} onEdit={() => edit(inspectorItem)} onRotate={direction => rotateItem(inspectorItem.id,direction)}
                    onColor={() => openFurnitureColor(inspectorItem)} onToggle={() => { void r.command('toggle',{id:inspectorItem.id}); }}
                    onShelf={()=>{navigate("progress");setInterestShelf(inspectorItem.id);}} onRemove={() => { void storeItem(inspectorItem); }}
                    onPlace={place} onClose={() => { setFurnitureColor(null); setSelected(null); setDraft(null); setExpanded(false); }}/>
                  }
                >
                  <div className="scene-label">
                    <span className="live-dot" />
                    {showcase ? "Вечерняя студия" : "Моё пространство"}
                  </div>
                  <div className="sun-badge lighting-controls" role="group" aria-label="Освещение комнаты">
                    <button className="rain-menu-button" aria-label="Погода и звуки" title="Погода и фоновые звуки" aria-expanded={rainOpen} aria-controls="rain-settings" data-active={rain.enabled||rain.sound||storm.enabled||storm.sound||wind.sound} onClick={e=>{const lights=e.currentTarget.closest(".room-stage")?.querySelector<HTMLDetailsElement>(".accent-settings");if(lights)lights.open=false;setRainOpen(!rainOpen);setColorDraft(null);setFurnitureColor(null);}}>{season.season==='winter'?<Snowflake size={16} strokeWidth={1.75}/>:<CloudRain size={16} strokeWidth={1.75}/>}<span>Погода</span></button>
                    {lighting.daylight>.5?<Sun size={16} strokeWidth={1.75}/>:<Moon size={16} strokeWidth={1.75}/>}
                    <Select aria-label="Режим освещения" variant="quiet"
                      title="Авто: рассвет 06:00–08:00, закат 18:00–20:00 по времени устройства"
                      disabled={!lighting.ready} value={lighting.mode} onValueChange={value => lighting.choose(value as 'auto'|'day'|'evening'|'night')}
                      options={[
                        {value:'auto', label:lighting.mode==='auto' ? `Авто · ${lightingName(lighting.daylight)}` : 'Авто'},
                        {value:'day', label:'День'}, {value:'evening', label:'Вечер'}, {value:'night', label:'Ночь'},
                      ]}/>
                  </div>
                  <RoomCanvas
                    active={view === 'room'}
                    accentLights={accentLights.value}
                    season={season.season}
                    onInteract={id => {
                      if (id === diaryShelfId) {
                        navigate('progress');
                        setInterestShelf(diaryShelfId);
                        return;
                      }
                      const target=r.room.items.find(i=>i.id===id);
                      if(!target)return;
                      const kind=productOf(target).kind;
                      if(kind==='record' && target.productId!=='film-projector')navigate('music');
                      else if(kind==='shelf'||kind==='books'||target.productId==='film-projector'){navigate('progress');setInterestShelf(id);}
                      else void r.command('toggle',{id});
                    }}
                    residentLook={resident.look}
                    residentScene={resident.scene}
                    residentMode={resident.mode}
                    residentCommand={resident.command}
                    onResidentStatus={resident.setStatus}
                    raining={rain.enabled}
                    snowIntensity={rain.snowIntensity}
                    storming={storm.enabled}
                    lightning={storm.flash}
                    daylight={lighting.daylight}
                    motionEnabled={motion.enabled && !wardrobe}
                    musicPlaying={music.playing}
                    readSpectrum={music.readSpectrum}
                    appearance={showcase ? undefined : colorDraft ?? r.room.appearance}
                    interactionLocked={restMode}
                    onRotate={rotateItem}
                    items={showcase ? showcaseItems : furnitureColor ? r.room.items.map(i=>i.id===furnitureColor.id?{...i,color:furnitureColor.color}:i) : r.room.items}
                    selected={showcase ? null : selected}
                    draft={showcase ? null : draft}
                    editing={!showcase && !!draft}
                    zoom={zoom}
                      readOnly={showcase}
                      disabled={r.busy || !r.loaded || !!colorDraft || !!furnitureColor}
                      onDragMessage={r.setNotice}
                      onDrop={async (id, placement) => {
                        const saved = await moves.move({ id, ...placement });
                        if (saved) r.setNotice("Новое место сохранено");
                        return saved;
                      }}
                    onSelect={
                      showcase
                        ? () =>
                            r.setNotice(
                              "Это пример интерьера. Мебель доступна в магазине.",
                            )
                        : selectItem
                    }
                    onPlacementPreview={placement => setDraft(placement)}
                    onDeselect={() => setSelected(null)}
                  />
                  {!showcase && (
                    <div className="room-tools">
                      <div className="room-tool-group">
                      <label className="season-control room-tool"><span>Сезон</span><Select aria-label="Время года" variant="quiet"
                          title="Авто — по месяцу на устройстве, северное полушарие"
                          disabled={!season.ready} value={season.mode} onValueChange={season.choose}
                          options={[
                            {value:'auto', label:season.ready && season.mode==='auto' ? 'Авто · '+seasonNames[season.season] : 'Авто'},
                            ...seasons.map(value => ({value, label:seasonNames[value]})),
                          ]}/></label>
                      <button className="room-tool" aria-expanded={!!colorDraft} aria-controls="room-colors" disabled={r.busy || !r.loaded}
                        onClick={() => { setRainOpen(false); setFurnitureColor(null); if(!colorDraft)setIslandOpen(false); setColorDraft(colorDraft ? null : { ...appearanceOf(r.room.appearance) }); setDraft(null); }}>
                        <Palette size={16}  strokeWidth={1.75}/> Цвета комнаты
                      </button>
                      <details className="accent-settings" onToggle={e=>{if(e.currentTarget.open){setRainOpen(false);setColorDraft(null);setFurnitureColor(null);setIslandOpen(false);}}} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();e.currentTarget.open=false;e.currentTarget.querySelector('summary')?.focus();}}}>
                        <summary className="room-tool"><Palette size={16} strokeWidth={1.75}/>Свет и гирлянда</summary>
                        <div className="accent-settings-panel" aria-label="Настройки вечернего света">
                          <div className="light-panel-heading"><strong>Вечерний свет</strong><button type="button" className="icon-button" aria-label="Закрыть настройки света" onClick={e=>{const details=e.currentTarget.closest("details");if(details){details.open=false;details.querySelector("summary")?.focus();}}}><X size={18}/></button></div>
                          <div className="accent-settings-content">
                      <div className="accent-light-controls" role="group" aria-label="Вечернее освещение">
                        <button type="button" className="room-tool accent-light-toggle" aria-pressed={accentLights.value.garland} aria-label="Гирлянда" disabled={!accentLights.ready || !accentLights.value.garlandInstalled} onClick={()=>accentLights.toggle('garland')}>
                          <Sparkles size={16} strokeWidth={1.75}/>Гирлянда <span aria-hidden="true">{!accentLights.value.garlandInstalled?'Убрана':accentLights.value.garland?'Вкл':'Выкл'}</span>
                        </button>
                        <button type="button" className="room-tool accent-light-toggle" aria-pressed={accentLights.value.desk} aria-label="Подсветка стола" disabled={!accentLights.ready} onClick={()=>accentLights.toggle('desk')}>
                          <LampDesk size={16} strokeWidth={1.75}/>Подсветка стола <span aria-hidden="true">{accentLights.value.desk?'Вкл':'Выкл'}</span>
                        </button>
                      </div>
                          <p className="light-save-hint">{communityCloud ? 'Настройки сохраняются в аккаунте' : 'Настройки сохраняются на устройстве'}</p>
                          {(['garland','desk'] as const).map(source=>{
                            const name=source==='garland'?'Гирлянда':'Подсветка стола';
                            const colorKey=source==='garland'?'garlandColor':'deskColor';
                            const brightnessKey=source==='garland'?'garlandBrightness':'deskBrightness';
                            return <fieldset key={source} disabled={!accentLights.ready}>
                              <legend>{name}</legend>
                              {source==='garland' && <label className="accent-mode">Режим<Select aria-label="Режим гирлянды" disabled={!accentLights.ready}
                                value={accentLights.value.garlandMode ?? 'steady'}
                                onValueChange={value => accentLights.update({garlandMode:value as typeof accentLights.value.garlandMode})}
                                options={[
                                  {value:'steady',label:'Постоянный свет'}, {value:'flow',label:'Переливание цветов'},
                                  {value:'twinkle',label:'Мягкое мерцание'}, {value:'flow-twinkle',label:'Переливание и мерцание'},
                                ]}/><small>{accentLights.value.garlandMode?.includes('flow')?'Цвета сменяются сами · выбранный цвет сохранён для постоянного света.':'Используется выбранный ниже цвет.'} Эффекты работают, когда включена анимация комнаты.</small></label>}
                              <label className="accent-color">Цвет<input type="color" aria-label={name+': цвет'} value={accentLights.value[colorKey]} onChange={e=>accentLights.update({[colorKey]:e.target.value})}/></label>
                              <div className="accent-swatches" role="group" aria-label={name+': готовые цвета'}>
                                {[['Тёплый','#ffbb6b'],['Лаванда','#c4a5ff'],['Розовый','#ff9db8'],['Мятный','#9de4c1'],['Ледяной','#a3d9ff']].map(([label,color])=><button key={color} type="button" aria-label={name+': '+label} aria-pressed={accentLights.value[colorKey]===color} onClick={()=>accentLights.update({[colorKey]:color})}><i style={{background:color}}/></button>)}
                              </div>
                              <label className="accent-brightness">Яркость <output className="tabular-nums">{accentLights.value[brightnessKey]}%</output><input type="range" min="0" max="100" step="1" aria-label={name+': яркость'} value={accentLights.value[brightnessKey]} onChange={e=>accentLights.update({[brightnessKey]:Number(e.target.value)})}/></label>
                              {source==='garland' && <button type="button" className="room-tool accent-install" onClick={()=>accentLights.update({garlandInstalled:!accentLights.value.garlandInstalled})}>{accentLights.value.garlandInstalled?'Убрать гирлянду':'Повесить гирлянду'}</button>}
                            </fieldset>;
                          })}
                          </div>
                        </div>
                      </details>
                      </div>

                    </div>
                  )}
                  {colorDraft && !showcase && (
                    <section className="color-panel" id="room-colors" aria-label="Отделка комнаты" onKeyDown={e => { if(e.key === "Escape") { e.stopPropagation(); setColorDraft(null); } }}>
                      <div className="color-panel-heading"><strong>Твоя палитра</strong><button aria-label="Закрыть выбор цветов" disabled={r.busy} onClick={()=>setColorDraft(null)}><X size={16} strokeWidth={1.75}/></button></div>
                      <div className="palette-presets">
                        {colorPresets.map(preset => <button key={preset.name} disabled={r.busy} aria-label={preset.name} title={preset.name}
                          aria-pressed={Object.keys(preset.colors).every(key => preset.colors[key as keyof Appearance] === colorDraft[key as keyof Appearance])}
                          onClick={()=>setColorDraft({...preset.colors})}>
                          <span style={{background:preset.colors.wallLeft}}/><span style={{background:preset.colors.wallRight}}/><span style={{background:preset.colors.floor}}/>
                        </button>)}
                      </div>
                      <div className="color-fields">
                        {([['wallLeft','Левая стена'],['wallRight','Правая стена'],['floor','Пол']] as const).map(([key,label])=><label key={key}>
                          <input type="color" aria-label={label} value={colorDraft[key]} disabled={r.busy} onInput={e=>setColorDraft({...colorDraft,[key]:e.currentTarget.value})} onChange={e=>setColorDraft({...colorDraft,[key]:e.target.value})}/><span>{label}</span>
                        </label>)}
                      </div>
                      <p>Цвета видны сразу. Сохраните понравившийся вариант.</p>
                      <div className="color-actions"><button className="button primary" disabled={r.busy} onClick={async()=>{
                        if(await r.command('appearance',{appearance:colorDraft})) { setColorDraft(null);r.setNotice('Цвета комнаты сохранены'); }
                      }}>{r.busy ? 'Сохраняется…' : 'Сохранить цвета'}</button><button className="button ghost" disabled={r.busy} onClick={()=>setColorDraft(null)}>Отменить цвета</button></div>
                    </section>
                  )}
                  {furnitureColor && colorItem && <FurnitureColorPanel item={colorItem} color={furnitureColor.color} busy={r.busy} notifications={notificationCenter}
                    onChange={color=>setFurnitureColor({...furnitureColor,color})} onClose={()=>setFurnitureColor(null)}
                    onSave={async()=>{if(await r.command('color',{id:furnitureColor.id,color:furnitureColor.color})){setFurnitureColor(null);r.setNotice('Цвет мебели сохранён');}}}/>}
                  {!showcase && <ResidentPanel items={r.room.items} mode={resident.mode} status={resident.status}
                    atmosphereOpen={paletteOpen} onOpen={()=>{setPaletteOpen(false);setRainOpen(false);}}
                    onStyle={() => setWardrobe(true)} styleReady={resident.lookReady}
                    disabled={r.busy || !r.loaded || !resident.lookReady || !!draft || !!colorDraft || !!furnitureColor}
                    motion={motion.enabled} reduced={motion.reduced} onEnableMotion={motion.toggle}
                    onMode={resident.choose} onAction={resident.send}/>}
                  {rainOpen && !restMode && <RainPanel atmosphere={atmosphere} wind={wind} winter={season.season==='winter'} rain={rain} storm={storm} onClose={()=>setRainOpen(false)}/>}
                  <div className="scene-footer">
                    <span>
                      {showcase
                        ? "Пример интерьера — твоя комната сохранена"
                        : draft
                          ? "Перетащи предмет или укажи место на сцене"
                            : resident.mode === 'direct' ? 'Клик по полу — идти · По лампе — свет · Тяни предмет, чтобы переместить' : "Тяните мышкой · Правая кнопка — поворот"}
                    </span>
                    <div className="zoom-controls tabular-nums">
                      <button aria-label={motion.reduced ? 'Анимация отключена настройкой уменьшения движения' : motion.enabled ? 'Остановить анимацию' : 'Включить анимацию'}
                        title={motion.reduced ? 'В системе включено уменьшение движения' : motion.enabled ? 'Остановить анимацию' : 'Включить анимацию'}
                        aria-pressed={motion.enabled} disabled={motion.reduced || !motion.ready} onClick={motion.toggle}><Sparkles size={16} strokeWidth={1.75}/></button>
                      <button
                        aria-label={
                          expanded ? "Свернуть комнату" : "Развернуть комнату"
                        }
                        onClick={() => { if(expanded) {setDraft(null);setSelected(null);} setExpanded(v => !v); }}
                      >
                        {expanded ? (
                          <Minimize size={16}  strokeWidth={1.75}/>
                        ) : (
                          <Expand size={16}  strokeWidth={1.75}/>
                        )}
                      </button>
                      <button
                        aria-label="Уменьшить"
                        onClick={() => setZoom((z) => Math.max(0.6, z - 0.1))}
                      >
                        <Minus size={16}  strokeWidth={1.75}/>
                      </button>
                      <span>{Math.round(zoom * 100)}%</span>
                      <button
                        aria-label="Увеличить"
                        onClick={() => setZoom((z) => Math.min(1.4, z + 0.1))}
                      >
                        <Plus size={16}  strokeWidth={1.75}/>
                      </button>
                    </div>
                  </div>
                </RoomStage>
              </div>
              <SessionStrip
                activeMs={r.room.activeMs}
                activity={r.activity}
                cloud={!!r.user}
                running={r.timerRunning}
                onToggle={r.toggleTimer}
                musicSeconds={music.music.stats.reduce(
                  (a, s) => a + s.seconds,
                  0,
                )}
                onStats={() => setView("stats")}
              />
              <div className="below-room">
                <span>
                  <Leaf size={16}  strokeWidth={1.75}/>
                  Здесь не нужно никуда спешить.
                </span>
                <button
                  className="text-button"
                  onClick={() => {setRestMode(false);setView("music");}}
                >
                  Добавить свою музыку <Plus size={16}  strokeWidth={1.75}/>
                </button>
              </div>
      </div>

      <main id="main-content" tabIndex={-1} className="main pb-32 font-sans" aria-hidden={view === "room"} inert={view === "room"}>
        <div className="page-content">
          {(view==='progress'||view==='graph')&&identity.ready&&<InterestShelf key={libraryOwner+':'+interestShelf} owner={libraryOwner} viewer={libraryOwner}
            initialDiary={interestShelf === diaryShelfId || r.room.items.some(i=>i.id===interestShelf&&i.productId==='journal-book')} initialShelf={interestShelf === diaryShelfId ? '' : interestShelf} places={r.room.items.filter(i=>i.x!==null).map(i=>({id:i.id,name:productOf(i).name}))}
            graph={view==='graph'} onGraph={interestGraph} track={music.current?.title} tracks={music.music.tracks.map(t=>({id:t.id,name:t.title}))} onPlay={id=>{navigate('music');if(music.current.id!==id||!music.playing)void music.play(id);}}/>}
          {shopOpened && <RoomShop active={view === 'shop'} owner={r.user?.id} workshop={studio} productId={productId} filters={shopFilters} returnTarget={shopReturnTarget} onFiltersChange={updateShopFilters}
            balance={r.room.balance} ownedCounts={ownedCounts} threshold={purchaseThreshold}
            busy={r.busy || !r.loaded} onNavigate={id => navigate('shop', id)} onInspect={product => setInspect({ product })}
            onNotice={r.setNotice} onPurchase={async product => {
              const bought = await r.command('purchase', { productId: product.id, price: product.price });
              if (bought) notificationSound.play('purchase');
              return bought;
            }} />}
          {view === "inventory" && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">ВСЁ, ЧТО ТЫ ВЫБРАЛ</div>
                  <h1>Мои вещи.</h1>
                  <p>Расставляй, меняй местами, пробуй по-новому.</p>
                </div>
                <button
                  className="button secondary"
                  onClick={() => navigate('shop')}
                >
                  <Plus size={16}  strokeWidth={1.75}/>В магазин
                </button>
              </div>
              <section className="inventory-toolbar" aria-label="Поиск и фильтры моих вещей">
              <div className="shop-search-row">
                <div className="shop-search"><Search size={16} strokeWidth={1.75} aria-hidden="true"/><input type="search" aria-label="Поиск в моих вещах" placeholder="Найти среди своих вещей…" value={inventorySearch} onChange={e=>setInventorySearch(e.target.value)}/>{inventorySearch && <button type="button" aria-label="Очистить поиск в моих вещах" onClick={()=>setInventorySearch('')}><X size={16} strokeWidth={1.75}/></button>}</div>
                <span className="search-count tabular-nums" role="status">Найдено: {inventoryItems.length} из {r.room.items.length}</span>
              </div>
              <div className="inventory-filter-row">
                <div className="tabs" role="group" aria-label="Где находятся вещи">{['Все','В комнате','В инвентаре'].map(status=><button key={status} className={inventoryStatus===status?'selected':''} aria-pressed={inventoryStatus===status} onClick={()=>setInventoryStatus(status)}>{status}</button>)}</div>
                <div className="inventory-selects"><Select aria-label="Категория моих вещей" value={inventoryCategory} onValueChange={setInventoryCategory} options={['Все категории',...inventoryCategories].map(value=>({value,label:value}))}/>
                <Select aria-label="Порядок моих вещей" value={inventorySort} onValueChange={setInventorySort} options={[{value:'newest',label:'Сначала новые'},{value:'oldest',label:'Сначала старые'},{value:'name',label:'По названию'},{value:'price-asc',label:'Сначала дешевле'},{value:'price-desc',label:'Сначала дороже'}]}/></div>
                {(inventorySearch || inventoryStatus!=='Все' || inventoryCategory!=='Все категории') && <button className="button secondary" onClick={resetInventoryFilters}>Сбросить фильтры</button>}
              </div>
              </section>
              {inventoryItems.length===0 && <div className="search-empty"><Search size={24} aria-hidden="true"/><h2>Подходящих вещей пока нет</h2><p>Попробуй другое название, категорию или место хранения.</p><button className="button secondary" onClick={resetInventoryFilters}>Показать все вещи</button></div>}
              <div className="product-grid">
                {inventoryItems.map(({ item: i, product }) => (
                  <article className="product-card" key={i.id}>
                    <div className="product-image">
                      {(product.kind==='collectible'||!!posterArt[i.productId])?<button className="collectible-preview-button" aria-label={`Рассмотреть ${product.name}`} aria-haspopup="dialog" onClick={()=>setInspect({product,color:i.color})}><FurniturePreview product={product} color={i.color}/><span className="collectible-preview-hint">Рассмотреть</span></button>:<FurniturePreview product={product} color={i.color} />}
                      <span>{i.x === null ? "В инвентаре" : "В комнате"}</span>
                    </div>
                    <small>{i.parentId ? `На мебели: ${inventoryNames.get(i.parentId) ?? 'поверхность'}` : product.category}</small>
                    <h3>{product.name}</h3>
                    <button className="button secondary full" aria-label={`Цвет: ${product.name}`} disabled={r.busy} onClick={()=>openFurnitureColor(i)}><Palette size={16} strokeWidth={1.75}/>Цвет</button>
                    <button
                      className="button secondary full"
                      disabled={r.busy}
                      onClick={() => edit(i)}
                    >
                      <Move size={16}  strokeWidth={1.75}/>
                      {i.x === null ? "Поставить в комнату" : "Переставить"}
                    </button>
                    {i.x !== null && <button className="button secondary full" disabled={r.busy} onClick={()=>{void storeItem(i);}}>Убрать в мои вещи</button>}
                  </article>
                ))}
              </div>
            </>
          )}
          {view === "music" && <MusicLibrary music={music} />}
          {view === "stats" && <MusicStatistics music={music.music} period={period} onPeriod={setPeriod}
            playing={music.playing} currentId={music.current.id} onPlay={music.play} onBrowse={() => setView("music")}
            rewards={<section className="interest-prizes listening-prizes">
              <header><h2>Музыка с наградой</h2><p>Коллекционные проигрыватели · {musicYear}</p></header>
              {listeningPrizes.map(p => {
                const owned = r.room.items.some(i => i.productId === p.id);
                const ready = minutesThisYear >= p.minutes;
                return <div className="listening-prize" key={p.id}>
                  <div><strong>{p.name}</strong><span>{owned ? 'В коллекции' : p.minutes.toLocaleString('ru-RU') + ' минут'}</span></div>
                  <progress value={Math.min(minutesThisYear, p.minutes)} max={p.minutes} aria-label={p.name + ': прогресс прослушивания'}/>
                  <button className="button secondary" disabled={r.busy || !ready || owned} onClick={() => void r.command('music-prize', {id:p.id, minutes:minutesThisYear})}>{owned ? 'Получено' : ready ? 'Получить' : 'Ещё ' + (p.minutes - minutesThisYear).toLocaleString('ru-RU') + ' мин'}</button>
                </div>;
              })}
              <p className="listening-prizes-total">За этот год: {minutesThisYear.toLocaleString('ru-RU')} мин с музыкой</p>
            </section>} />}
          {view === "profile" && <>
            <div className="page-heading"><h1>Мой профиль</h1></div>
            <Link className="button secondary" href="/community">Найти друга</Link>
            {communityCloud && r.user ? <Link className="button secondary" href={'/profiles/' + encodeURIComponent(r.user.id)}>Открыть профиль</Link> : <LocalAccountPanel/>}
          </>}
          {view === "settings" && (
            <>
              <div className="page-heading">
                <div>
                  <div className="eyebrow">ТАК, КАК ТЕБЕ УДОБНО</div>
                  <h1>Настройки.</h1>
                  <p>Твоё пространство, твои привычки.</p>
                </div>
              </div>
              <div className="settings-grid">
                <ThemeSelector />
                <section className="settings-card">
                  <Coins size={16} aria-hidden="true"/>
                  <h2>Покупки в магазине</h2>
                  <label>Подтверждать покупки от
                    <input type="number" min={0} max={1000000} value={purchaseThreshold} onChange={event => {
                      const value = Math.trunc(Math.min(1000000, Math.max(0, Number(event.target.value))));
                      setPurchaseThreshold(value);
                      try { localStorage.setItem('tinyme:purchase-threshold', String(value)); } catch { r.setNotice('Не удалось сохранить порог на устройстве.'); }
                    }}/> монет
                  </label>
                  <p>Укажи 0, чтобы покупать без подтверждения.</p>
                </section>
                <section className="settings-card">
                  <HardDrive size={16} strokeWidth={1.75}/>
                  <h2>{communityCloud ? 'Сохранение в аккаунте' : 'Локальное сохранение'}</h2>
                  <p>{communityCloud ? 'Комната, монеты, покупки, избранное, коллекции и музыка доступны на устройствах, где ты вошёл в аккаунт.' : 'Комната, покупки, музыка и коллекции остаются в этом браузере.'}</p>
                  {communityCloud && r.user ? <Link className="button primary" href={'/profiles/' + encodeURIComponent(r.user.id)}>Мой профиль</Link> : <button className="button primary" onClick={()=>setView('profile')}>О сохранении</button>}
                </section>
                <section className="settings-card">
                  <Volume2 size={16}  strokeWidth={1.75}/>
                  <h2>Музыка и спокойствие</h2>
                  <button className="button secondary" onClick={()=>{setView("room");setRainOpen(true);}}>Погода и фоновые звуки</button>
                  <label className="volume-setting tabular-nums">
                    Громкость{" "}
                    <strong>{Math.round(music.music.volume * 100)}%</strong>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step=".01"
                      value={music.music.volume}
            style={{background: `linear-gradient(to right, var(--color-accent) ${music.music.volume * 100}%, var(--border-control) 0)`}}
                      onChange={(e) => music.setVolume(Number(e.target.value))}
                    />
                  </label>
                  <p>
                    Анимации учитывают настройку уменьшения движения на твоём
                    устройстве.
                  </p>
                  <p className="footnote">
                    Рабочая версия · {packageInfo.version}
                  </p>
                </section>
                <section className="settings-card notification-sound-settings">
                  <Coins size={16} strokeWidth={1.75} aria-hidden="true" />
                  <h2>Звуки уведомлений</h2>
                  <p id="notification-sounds-description">Оставьте звук покупки, а монеты получайте в тишине. Музыка, дождь и гром настраиваются отдельно.</p>
                  <button className="sound-setting-toggle" role="switch" aria-checked={notificationSound.enabled}
                    aria-label="Звуки уведомлений" aria-describedby="notification-sounds-description" onClick={notificationSound.toggle}>
                    <span>{notificationSound.enabled ? "Звуки включены" : "Звуки выключены"}</span>
                    <span className="sound-switch-track" aria-hidden="true"><i /></span>
                  </button>
                  <div className="sound-channel-list">
                    {([
                      { kind: "purchase", label: "Покупки", description: "Тихий аккорд после покупки мебели" },
                      { kind: "coins", label: "Начисление монет", description: "Звук при пополнении баланса" },
                    ] as const).map(({ kind, label, description }) => (
                      <div className="sound-channel-row" key={kind}>
                        <button className="sound-setting-toggle" role="switch" aria-checked={notificationSound.channels[kind]}
                          aria-label={`Звук: ${label}`} aria-describedby={`sound-${kind}-description`}
                          disabled={!notificationSound.enabled} onClick={() => notificationSound.toggleKind(kind)}>
                          <span className="sound-channel-copy"><strong>{label}</strong>
                            <span id={`sound-${kind}-description`}>{description}</span>
                            <small>{notificationSound.enabled && notificationSound.channels[kind] ? "Со звуком" : "Без звука"}</small>
                          </span>
                          <span className="sound-switch-track" aria-hidden="true"><i /></span>
                        </button>
                        <button className="button secondary small sound-channel-preview" aria-label={`Послушать: ${label}`}
                          disabled={!notificationSound.enabled || !notificationSound.channels[kind]} onClick={() => void notificationSound.preview(kind)}>
                          <Play size={16} strokeWidth={1.75} aria-hidden="true" /><span>Пример</span>
                        </button>
                      </div>
                    ))}
                  </div>
                  <small className="sound-setting-note">Уведомления остаются на экране даже без звука. Выбор сохраняется на этом устройстве.</small>
                  {notificationSound.message && <p role="status">{notificationSound.message}</p>}
                </section>
              </div>
            </>
          )}
        </div>
      </main>
      <footer ref={restPlayer} className="player" data-expanded={islandOpen}
        onFocusCapture={e=>{if(!(e.target as HTMLElement).closest('.play-button,.island-toggle'))setIslandOpen(true);}}
        onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setIslandOpen(false);}}
        onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setIslandOpen(false);}}}>
        <button className="island-toggle" aria-label="Развернуть плеер" aria-expanded={islandOpen} onClick={()=>setIslandOpen(v=>!v)}><span>•••</span></button>
        <button
          className={`album-art ${music.playing ? "is-playing" : ""}`}
          aria-label="Открыть музыку"
          onClick={() => {setRestMode(false);setView("music");}}
        >
          <div className="record-disc" />
        </button>
        <div className="player-track">
          <strong>{music.current?.title ?? "Выбери музыку"}</strong>
          <span>
            {music.current?.builtin
              ? "tiny me · спокойная мелодия"
              : "Моя коллекция"}
          </span>
        </div>
        <div className="player-center">
          <div className="transport">
            <button
              aria-label="Случайный порядок"
              aria-pressed={music.music.shuffle}
              className={music.music.shuffle ? "enabled" : ""}
              onClick={() =>
                music.setMusic((s) => ({ ...s, shuffle: !s.shuffle }))
              }
            >
              <Shuffle size={20}  strokeWidth={1.75}/>
            </button>
            <button aria-label="Предыдущий трек" onClick={() => music.next(-1)}>
              <SkipBack size={20}  strokeWidth={1.75}/>
            </button>
            <button
              className="play-button"
              aria-label={music.playing ? "Пауза" : "Воспроизвести"}
              onClick={() => music.play()}
            >
              {music.playing ? (
                <Pause size={20}  strokeWidth={1.75}/>
              ) : (
                <Play size={20}  strokeWidth={1.75}/>
              )}
            </button>
            <button aria-label="Следующий трек" onClick={() => music.next()}>
              <SkipForward size={20}  strokeWidth={1.75}/>
            </button>
            <button
              aria-label={`Повтор: ${music.music.repeat}`}
              className={music.music.repeat !== "off" ? "enabled" : ""}
              onClick={() =>
                music.setMusic((s) => ({
                  ...s,
                  repeat:
                    s.repeat === "all"
                      ? "one"
                      : s.repeat === "one"
                        ? "off"
                        : "all",
                }))
              }
            >
              <Repeat size={20}  strokeWidth={1.75}/>
              {music.music.repeat === "one" && <small>1</small>}
            </button>
          </div>
          <div className="seek-row tabular-nums">
            <span>{mm(music.position)}</span>
            <div className="seek-track" key={music.current?.id} data-playing={music.playing}>
              <span className="seek-progress" aria-hidden="true" style={{width:`${Math.min(100, Math.max(0, music.position / (music.current?.duration || 1) * 100))}%`}}/>
            <input
              aria-label="Позиция воспроизведения"
              type="range"
              min="0"
              max={music.current?.duration ?? 1}
              step=".1"
              value={music.position}
              style={{background: `linear-gradient(to right, var(--color-accent) ${Math.min(100, Math.max(0, music.position / (music.current?.duration || 1) * 100))}%, var(--border-control) 0)`}}
              onChange={(e) => music.seek(Number(e.target.value))}
            />
            </div>
            <span>{mm(music.current?.duration ?? 0)}</span>
          </div>
        </div>
        {restMode && <button className="rest-volume-trigger" aria-label="Громкость музыки" aria-expanded={restVolumeOpen} aria-controls="player-volume-controls" onClick={()=>setRestVolumeOpen(!restVolumeOpen)}><Volume2 size={18} strokeWidth={1.75}/></button>}
        <div id="player-volume-controls" className="player-volume" data-open={restVolumeOpen} onKeyDown={e=>{if(restMode && e.key==='Escape'){e.stopPropagation();setRestVolumeOpen(false);document.querySelector<HTMLButtonElement>('.rest-volume-trigger')?.focus();}}}>
          {restMode && <span className="rest-volume-label">Громкость</span>}
          <button
            aria-label={music.music.volume ? "Выключить звук музыки" : "Включить звук музыки"}
            onClick={() => music.setVolume(music.music.volume ? 0 : lastMusicVolume.current)}
          >
            {music.music.volume ? <Volume2 size={20} strokeWidth={1.75}/> : <VolumeX size={20} strokeWidth={1.75}/>}
          </button>
          <input
            aria-label="Громкость"
            type="range"
            min="0"
            max="1"
            step=".01"
            value={music.music.volume}
            style={{background: `linear-gradient(to right, var(--color-accent) ${music.music.volume * 100}%, var(--border-control) 0)`}}
            onChange={(e) => music.setVolume(Number(e.target.value))}
          />
          {restMode && <output className="rest-volume-value tabular-nums">{Math.round(music.music.volume*100)}%</output>}
          <button
            className="icon-button"
            aria-label="Открыть плейлист"
            onClick={() => {setRestMode(false);setView("music");}}
          >
            <Music2 size={20}  strokeWidth={1.75}/>
          </button>
        </div>
      </footer>
      {!inspectorItem && !colorItem && notificationCenter}
      {inspect&&<CollectibleViewer product={inspect.product} color={inspect.color} onClose={()=>setInspect(null)}/>}
      {wardrobe&&resident.lookReady&&<ResidentWardrobe key={r.user?.id??'guest'} look={resident.look} onClose={()=>setWardrobe(false)} onSave={look=>{
        const saved=resident.saveLook(look);setWardrobe(false);
        r.setNotice(saved ? 'Образ обновлён' : 'Не удалось сохранить образ. Попробуй снова.');
      }}/>}
    </div>
  );
}

