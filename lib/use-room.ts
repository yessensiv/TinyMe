"use client";
import { browserId } from "@/lib/browser-id";
import { useCallback, useEffect, useRef, useState } from "react";
import { validFurnitureColor } from "@/domain/furniture-color";
import { validAppearance } from "@/domain/appearance";
import type { User } from "@supabase/supabase-js";
import {
  initialRoom,
  RoomData,
  accrue,

  placementError,
  productOf,
  mergeRoom,
  removeItem,
  type WallSide,
} from "@/domain/model";
import { supabase, rpc, errorMessage } from "./supabase";
import { communityCloud } from './community-client';
import { BackgroundSession, type ActivitySnapshot } from "./background-session";
import { furnishStudio } from '@/domain/studio-layout';
import {readStudio,studioProducts} from '@/domain/studio';
import { loadActiveStudio } from '@/lib/studio-catalog';
import { buyWorkshopProduct,roomProductSnapshot } from '@/domain/workshop-catalog';
import { localShelves, shelfChanged } from './interest-shelves';
import { listeningPrizes } from '@/domain/interests';
import { useLocalAccount } from './use-local-account';
export function useRoom() {
  const identity = useLocalAccount();
  const localOwner = identity.account?.id ?? 'guest';
  const roomKey = localOwner==='guest'?'myroom:guest:v1':'myroom:account:'+localOwner;
  const [loadedKey,setLoadedKey]=useState('');

  const [room, setRoom] = useState<RoomData>(initialRoom);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<'user' | 'admin'>('user');
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("Загрузка…");
  const [notice, setNotice] = useState("");
  const [activity, setActivity] = useState("Нажмите в комнате, чтобы начать");
  const [ready, setReady] = useState(false);
  const state = useRef(room);
  const rewardRef=useRef(1);
  useEffect(()=>{
    if (communityCloud) return;
    function refresh(){try{rewardRef.current=readStudio(localStorage).settings.reward;}catch{rewardRef.current=1;}}
    refresh();window.addEventListener('tinyme:workshop-catalog',refresh);window.addEventListener('storage',refresh);
    return ()=>{window.removeEventListener('tinyme:workshop-catalog',refresh);window.removeEventListener('storage',refresh);};
  },[]);
  useEffect(() => { state.current = room; }, [room]);
  const [timerRunning, setTimerRunning] = useState(false);
  const timerControl = useRef<() => void>(() => {});
  const mutation = useRef(false);
  const userRef = useRef<User | null>(user);
  const refresh = useCallback(async () => {
    const identity = userRef.current?.id;
    const r = await rpc<RoomData | null>("room_snapshot") ?? await rpc<RoomData>("bootstrap");
    if (identity === userRef.current?.id) setRoom(current => r.revision < current.revision ? current : mergeRoom(current,r));
    return r;
  }, []);
  useEffect(() => {
    let live = true;
    if(!identity.ready)return;
    let initialized = false;
    let accountId: string | null = null;
    let generation = 0;
    let authEventSeen = false;
    const init = async (u: User | null) => {
      if (!live) return;
      // Auth token refreshes must not restart a running background session.
      if (initialized && accountId === (u?.id ?? null)) {
        const current = generation;
        setUser(u);
        userRef.current = u;
        if (u && live && current === generation) setRole(u.app_metadata.role === 'admin' ? 'admin' : 'user');
        return;
      }
      const current = ++generation;
      const isCurrent = () => live && current === generation;
      initialized = true;
      accountId = u?.id ?? null;
      setLoaded(false);
      setUser(u);
      userRef.current = u;
      setRole('user');
      setRoom(initialRoom());

      try {
        if (u) {
          const data = await rpc<RoomData>('bootstrap');
          if (!isCurrent()) return;
          setRoom(data);
          setRole(u.app_metadata.role === 'admin' ? 'admin' : 'user');
          setStatus("Сохранено на сервере");
        } else if (communityCloud) {
          setStatus('Войди, чтобы открыть сохранённую комнату');
        } else {
          let local = localStorage.getItem(roomKey);
          // Preserve the former device-wide room for the first local account that opens it.
          if(!local && localOwner!=='guest' && !localStorage.getItem('myroom:legacy-room-owner')) {
            local=localStorage.getItem('myroom:guest:v1');
            if(local){localStorage.setItem(roomKey,local);localStorage.setItem('myroom:legacy-room-owner',localOwner);}
          }
          if (local) {
            try {
              const parsed = JSON.parse(local);
              if (parsed.version === 1 && Array.isArray(parsed.items))
                setRoom(furnishStudio(parsed));
              else setRoom(initialRoom());
            } catch {
              setRoom(initialRoom());
            }
          } else setRoom({...initialRoom(),balance:readStudio(localStorage).settings.startingCoins});
          setStatus("Сохранено на устройстве");
        }
      } catch (e) {
        if (!isCurrent()) return;
        setNotice(errorMessage((e as Error).message));
        setStatus("Ошибка загрузки");
      } finally {
        if (isCurrent()) {setLoadedKey(roomKey);setLoaded(true);}
      }
    };
    supabase?.auth
      .getSession()
      .then(({ data }) => { if (!authEventSeen) return init(data.session?.user ?? null); })
      .catch(() => { if (!authEventSeen) void init(null); });
    if (!supabase) void init(null);
    const sub = supabase?.auth.onAuthStateChange((_event, s) => {
      authEventSeen = true;
      setTimeout(() => {
        if (live) void init(s?.user ?? null);
      }, 0);
    });
    return () => {
      live = false;
      sub?.data.subscription.unsubscribe();
    };
  }, [roomKey,localOwner,identity.ready]);
  // Timer updates, collection credits and purchases may arrive from different tabs.
  // Keep the latest inventory revision and apply only the missing cumulative increments.
  const reconcileLocal=useCallback((current:RoomData)=>{
    const saved=JSON.parse(localStorage.getItem(roomKey)??'null') as RoomData|null;
    if(!saved || saved.version!==1)return current;
    const base=saved.revision>current.revision?saved:current;
    const activeMs=Math.max(saved.activeMs,current.activeMs);
    const credits=Math.max(saved.interestCredits??0,current.interestCredits??0);
    if(activeMs===base.activeMs && credits===(base.interestCredits??0))return base;
    const merged=accrue(base,activeMs-base.activeMs,rewardRef.current);
    return {...merged,interestCredits:credits,balance:merged.balance+credits-(base.interestCredits??0)};
  },[roomKey]);
  useEffect(()=>{
    if(!loaded || loadedKey!==roomKey || user || communityCloud)return;
    const persist=()=>{
      const next=reconcileLocal(state.current);
      const serialized=JSON.stringify(next);
      if(localStorage.getItem(roomKey)!==serialized)localStorage.setItem(roomKey,serialized);
      if(next!==state.current){state.current=next;setRoom(next);}
    };
    let alive=true;
    const write=()=>{if(alive)persist();};
    const task=navigator.locks?navigator.locks.request(roomKey,write):Promise.resolve().then(write);
    void task.then(()=>{if(alive)setStatus('Сохранено на устройстве');}).catch(()=>{if(alive)setStatus('Не удалось сохранить на устройстве');});
    return()=>{alive=false;};
  },[room,user,loaded,loadedKey,roomKey,reconcileLocal]);
  useEffect(() => {
    if (!user || !loaded) return;
    const sync = () => { if (!mutation.current) void refresh().catch(() => {}); };
    window.addEventListener('focus', sync);
    return () => window.removeEventListener('focus', sync);
  }, [user, loaded, refresh]);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 7000);
    return () => clearTimeout(id);
  }, [notice]);
  useEffect(() => {
    if (!loaded || !ready || (communityCloud && !user)) return;
    let live = true, started = false, wanted = false;
    let releaseLock: (() => void) | undefined;
    let lockTask: Promise<void> | undefined;
    let stopping: Promise<void> | undefined;
    let acquiring = false;
    const clock = new BackgroundSession({
      cloud: !!user,
      now: () => performance.now(),
      id: () => browserId(),
      request: (action, id, seq) => rpc<ActivitySnapshot>("activity", {
        p_operation: browserId(), p_session: id, p_action: action, p_seq: seq,
      }),
      elapsed: delta => { if (live) setRoom(s => accrue(s, delta, rewardRef.current)); },
      snapshot: data => {
        if (live) setRoom(s => mergeRoom(s, { ...s, activeMs: data.activeMs,
          balance: data.balance, balanceRevision: data.balanceRevision }));
      },
      status: (message, running) => {
        if (live) { setActivity(errorMessage(message)); setTimerRunning(running); }
      },
    });
    setTimerRunning(false);
    setActivity("Нажмите в комнате, чтобы начать");
    const begin = async () => {
      if (stopping) await stopping;
      if (!live || !wanted || !navigator.onLine || acquiring) return;
      if (releaseLock || !navigator.locks) { void clock.start(); return; }
      acquiring = true;
      try {
        lockTask = navigator.locks.request("myroom:timer:" + (user?.id ?? localOwner), { ifAvailable: true }, async lock => {
          acquiring = false;
          if (!live || !wanted || !navigator.onLine) return;
          if (!lock) {
            wanted = false;
            setTimerRunning(false);
            setActivity("Таймер уже работает в другой вкладке");
            return;
          }
          if (!user) {
            try {
              const saved = JSON.parse(localStorage.getItem(roomKey) ?? "null");
              if (saved?.version === 1 && Array.isArray(saved.items)) setRoom(furnishStudio(saved));
            } catch {}
          }
          await new Promise<void>(resolve => {
            releaseLock = resolve;
            void clock.start();
          });
          releaseLock = undefined;
        }).then(() => {});
        await lockTask;
      } catch {
        acquiring = false;
        if (live) { wanted = false; setActivity("Не удалось запустить таймер. Нажмите «Продолжить»."); }
      }
    };
    const stop = (discard = false) => {
      const held = lockTask;
      stopping = clock.pause(discard).then(async () => {
        releaseLock?.();
        await held;
      });
      return stopping;
    };
    const pause = () => {
      wanted = false;
      void stop();
    };
    const toggle = () => {
      started = true;
      if (wanted) pause();
      else { wanted = true; void begin(); }
    };
    timerControl.current = toggle;
    const mark = (event: Event) => {
      if (!event.isTrusted || started) return;
      // Explicit timer clicks have their own handler; do not toggle twice.
      if (event.target instanceof Element && event.target.closest("[data-session-toggle]")) return;
      started = true; wanted = true; void begin();
    };
    const events = ["pointerdown", "keydown", "touchstart", "wheel"];
    events.forEach(event => window.addEventListener(event, mark, { passive: true }));
    const offline = () => { void stop(true); };
    const online = () => { if (wanted) void begin(); };
    const visibility = () => { if (navigator.onLine) void clock.tick(); };
    const pagehide = () => { void stop(); };
    const pageshow = () => { if (wanted) void begin(); };
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    window.addEventListener("pagehide", pagehide);
    window.addEventListener("pageshow", pageshow);
    document.addEventListener("visibilitychange", visibility);
    const timer = setInterval(() => { if (navigator.onLine) void clock.tick(); }, user ? 10000 : 1000);
    return () => {
      void clock.dispose().finally(() => releaseLock?.());
      live = false;
      timerControl.current = () => {};
      clearInterval(timer);
      events.forEach(event => window.removeEventListener(event, mark));
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", online);
      window.removeEventListener("pagehide", pagehide);
      window.removeEventListener("pageshow", pageshow);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [loaded, ready, user?.id, roomKey,localOwner]);
  useEffect(()=>{
    if(!loaded || loadedKey!==roomKey)return;
    const sync=()=>{
      if(user){void refresh().catch(()=>{});return;}
      if(communityCloud)return;
      const total=localShelves().credits.filter(c=>c.owner===localOwner).reduce((sum,c)=>sum+c.amount,0);
      setRoom(current=>{
        const delta=total-(current.interestCredits??0);
        return delta>0?{...current,balance:current.balance+delta,interestCredits:total}:current;
      });
    };
    sync();window.addEventListener(shelfChanged,sync);
    const storage=(e:StorageEvent)=>{
      if(e.key==='tinyme:interest-shelves:v1')sync();
      if(!communityCloud && e.key===roomKey)setRoom(reconcileLocal);
    };
    window.addEventListener('storage',storage);
    return()=>{window.removeEventListener(shelfChanged,sync);window.removeEventListener('storage',storage);};
  },[loaded,roomKey,loadedKey,user,localOwner,refresh,reconcileLocal]);
  const command = async (kind: string, payload: Record<string, unknown>) => {
    if (mutation.current || !loaded || loadedKey!==roomKey || (communityCloud && !user)) return false;
    mutation.current = true;
    setBusy(true);
    setStatus("Сохраняется…");
    try {
      if (user) {
        if(kind==='music-prize'){
          await rpc('interest_music_prize',{p_id:payload.id});await refresh();setStatus('Сохранено в облаке');setNotice('Проигрыватель в инвентаре');return true;
        }
        const op = browserId();
        const body = { ...payload, revision: state.current.revision };
        let result: RoomData | undefined;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            result = await rpc<RoomData>("room_command", {
              p_operation: op,
              p_kind: kind,
              p_payload: body,
            });
            break;
          } catch (e) {
            if (
              attempt === 1 ||
              !/(fetch|network|timeout)/i.test((e as Error).message)
            )
              throw e;
          }
        }
        if (result) {
          if (userRef.current?.id !== user.id) return false;
          const confirmed = result;
          setRoom((s) => mergeRoom(s, confirmed));
        }
        setStatus("Сохранено в облаке");
      } else {
        const purchaseCatalog = kind === 'purchase' ? await loadActiveStudio() : null;
        const commit=()=>{
          const s = reconcileLocal(state.current);
          let next = { ...s, revision: s.revision + 1, items: [...s.items] };
          if(kind==='music-prize'){
            const prize=listeningPrizes.find(p=>p.id===payload.id);
            if(!prize || !Number.isFinite(payload.minutes) || Number(payload.minutes)<prize.minutes)throw Error('Недостаточно минут прослушивания');
            if(!next.items.some(i=>i.productId===prize.id))next.items.push({id:browserId(),productId:prize.id,x:null,y:null,rotation:0,on:false,
              workshopProduct:{id:prize.id,name:prize.name,category:'Музыка',kind:'record',price:0,color:prize.color,w:2,h:2,surface:'floor'}});
          }else if (purchaseCatalog) {
            const p = studioProducts(purchaseCatalog).find((p) => p.id === payload.productId);
            if (!p) throw Error('Вещь больше не доступна в магазине');
            if (p.id.startsWith('workshop:')) {
              next = buyWorkshopProduct(s, p, browserId());
            } else {
            if (s.balance < p.price) throw Error("INSUFFICIENT_FUNDS");
            next = {
              ...next,
              balance: s.balance - p.price,
              items: [
                ...s.items,
                {
                  id: browserId(),
                  productId: p.id,
                  workshopProduct: roomProductSnapshot(p),
                  x: null,
                  y: null,
                  rotation: 0,
                  on: false,
                },
              ],
            };
            }
          } else if (kind === "appearance") {
            if (!validAppearance(payload.appearance)) throw Error("Выберите допустимые цвета");
            next = { ...next, appearance: payload.appearance };
          } else {
            const item = s.items.find((i) => i.id === payload.id);
            if (!item) throw Error("Предмет не найден");
            if (kind === "color" && !validFurnitureColor(payload.color)) throw Error("Выберите допустимый цвет мебели");
            const isWallPlacement = kind === 'place' && productOf(item).surface === 'wall';
            const wallHeight = isWallPlacement && payload.wallHeight !== undefined ? Number(payload.wallHeight) : item.wallHeight;
            const wallSide = isWallPlacement && payload.wallSide !== undefined ? payload.wallSide as WallSide : item.wallSide;
            if (kind === "place") {
              const err = placementError(
                s.items,
                item,
                Number(payload.x),
                Number(payload.y),
                Number(payload.rotation),
                payload.parentId === undefined ? item.parentId ?? null : payload.parentId === null ? null : String(payload.parentId),
                payload.supportLevel === undefined ? (payload.parentId !== undefined && payload.parentId !== (item.parentId ?? null) ? 0 : item.supportLevel ?? 0) : Number(payload.supportLevel),
                wallHeight,
                wallSide,
              );
              if (err) throw Error(err);
            }
            next.items = kind === "remove" ? removeItem(s.items,item.id) : s.items.map((i) =>
              i.id !== item.id
                ? i
                : kind === "color"
                  ? { ...i, color: payload.color === null ? null : String(payload.color).toLowerCase() }
                : kind === "remove"
                  ? { ...i, x: null, y: null }
                  : kind === "toggle"
                    ? { ...i, on: !i.on }
                    : {
                        ...i,
                        x: Number(payload.x),
                        y: Number(payload.y),
                        rotation: Number(payload.rotation),
                        ...(wallHeight === undefined ? {} : { wallHeight }),
                        ...(wallSide === undefined ? {} : { wallSide }),
                        parentId: payload.parentId === undefined ? item.parentId ?? null : payload.parentId === null ? null : String(payload.parentId),
                        supportLevel: payload.supportLevel === undefined ? (payload.parentId !== undefined && payload.parentId !== (item.parentId ?? null) ? 0 : item.supportLevel ?? 0) : Number(payload.supportLevel),
                      },
            );
          }
          // Commit storage before acknowledging a guest edit; failed writes must not look saved.
          localStorage.setItem(roomKey,JSON.stringify(next));
          state.current=next;
          setRoom(next);
        };
        if(navigator.locks)await navigator.locks.request(roomKey,commit);else commit();
        setStatus("Сохранено на устройстве");
      }
      return true;
    } catch (e) {
      if (user?.id !== userRef.current?.id) return false;
      const msg = (e as Error).message;
      setNotice(errorMessage(msg));
      setStatus("Изменение не сохранено");
      if (user && /ROOM_VERSION_CONFLICT|fetch|network|timeout/i.test(msg))
        await refresh().catch(() => {});
      return false;
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  };
  return {
    room,
    user,
    role,
    loaded,
    busy,
    status,
    notice,
    setNotice,
    activity,
    timerRunning,
    toggleTimer: () => timerControl.current(),
    command,
    setReady,
    refresh,
  };
}
