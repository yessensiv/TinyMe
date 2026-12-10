"use client";
import { browserId } from "@/lib/browser-id";
import { useCallback, useEffect, useRef, useState } from "react";
import { validFurnitureColor } from "@/domain/furniture-color";
import { validAppearance } from "@/domain/appearance";
import type { User } from "@supabase/supabase-js";
import {
  initialRoom,
  readSavedRoom,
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
  const [activity, setActivity] = useState("Таймер на паузе");
  const state = useRef(room);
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
          if (local) setRoom(readSavedRoom(local));
          else setRoom({...initialRoom(),balance:readStudio(localStorage).settings.startingCoins});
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
    const merged=accrue(base,activeMs-base.activeMs);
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
    if (!loaded || loadedKey !== roomKey || (communityCloud && !user)) return;
    const cloud = !!user;
    let live = true;
    let wanted = true;
    let pageShown = true;
    let running = false;
    let resumeRequested = false;
    let releaseLock: (() => void) | undefined;
    let lockTask: Promise<void> | undefined;
    let stopping: Promise<void> | undefined;
    let lockRequest: AbortController | undefined;
    const legacyLockName = "myroom:timer:" + (user?.id ?? localOwner);
    const canRun = () => live && wanted && pageShown && !document.hidden &&
      document.hasFocus() && (!cloud || navigator.onLine);
    const activityRequest = (action: string, id: string, seq: number) => rpc<ActivitySnapshot>("activity", {
      p_operation: browserId(), p_session: id, p_action: action, p_seq: seq,
    });
    const clock = new BackgroundSession({
      cloud,
      now: () => performance.now(),
      id: () => browserId(),
      request: async (action, id, seq) => {
        if (action !== "start") return activityRequest(action, id, seq);
        try {
          return await activityRequest(action, id, seq);
        } catch (error) {
          if (!(error instanceof Error) || error.message !== "ACTIVE_ELSEWHERE" || !canRun()) throw error;
          // Older tabs kept their lock and server session while hidden.
          const locks = resumeRequested ? undefined : await navigator.locks?.query().catch(() => undefined);
          const legacyTab = locks?.held?.some(lock => lock.name === legacyLockName);
          if (!canRun() || (!resumeRequested && !legacyTab)) throw error;
          return await activityRequest("takeover", id, seq);
        } finally {
          resumeRequested = false;
        }
      },
      elapsed: delta => { if (live) setRoom(s => accrue(s, delta)); },
      snapshot: data => {
        if (live) setRoom(s => mergeRoom(s, { ...s, activeMs: data.activeMs,
          balance: data.balance, balanceRevision: data.balanceRevision }));
      },
      status: (message, active) => {
        running = active;
        if (live) { setActivity(errorMessage(message)); setTimerRunning(active); }
      },
    });
    setTimerRunning(false);
    setActivity("Таймер на паузе");
    const begin = async () => {
      if (stopping) await stopping;
      if (!canRun() || lockRequest || releaseLock) return;
      if (!navigator.locks) { void clock.start(); return; }
      const request = new AbortController();
      lockRequest = request;
      lockTask = navigator.locks.request(`${legacyLockName}:foreground`, { signal: request.signal }, async lock => {
        lockRequest = undefined;
        if (!lock || !canRun() || stopping) return;
        if (!user) {
          setRoom(current => {
            try { return furnishStudio(reconcileLocal(current)); }
            catch { return current; }
          });
        }
        await new Promise<void>(resolve => {
          releaseLock = resolve;
          void clock.start();
        });
        releaseLock = undefined;
      }).then(() => {}, () => {
        if (lockRequest === request) lockRequest = undefined;
        if (live && !request.signal.aborted) {
          wanted = false;
          setActivity("Не удалось запустить таймер. Нажмите «Продолжить».");
        }
      });
    };
    const stop = (discard = false) => {
      if (stopping) return stopping;
      const held = lockTask;
      lockRequest?.abort();
      stopping = clock.pause(discard).then(async () => {
        releaseLock?.();
        await held;
      }).finally(() => {
        stopping = undefined;
      });
      return stopping;
    };
    const sync = () => {
      if (canRun()) void begin();
      else if (clock.isRunning || lockRequest) void stop(cloud && !navigator.onLine);
    };
    timerControl.current = () => {
      wanted = !running;
      resumeRequested = wanted;
      sync();
      if (canRun()) void clock.tick();
    };
    const blur = () => { void stop(cloud && !navigator.onLine); };
    const pagehide = () => { pageShown = false; blur(); };
    const pageshow = () => { pageShown = true; sync(); };
    window.addEventListener("focus", sync);
    window.addEventListener("blur", blur);
    window.addEventListener("offline", sync);
    window.addEventListener("online", sync);
    window.addEventListener("pagehide", pagehide);
    window.addEventListener("pageshow", pageshow);
    document.addEventListener("visibilitychange", sync);
    const timer = setInterval(() => {
      sync();
      if (canRun()) void clock.tick();
    }, cloud ? 10000 : 1000);
    sync();
    return () => {
      lockRequest?.abort();
      void clock.dispose().finally(() => releaseLock?.());
      live = false;
      timerControl.current = () => {};
      clearInterval(timer);
      window.removeEventListener("focus", sync);
      window.removeEventListener("blur", blur);
      window.removeEventListener("offline", sync);
      window.removeEventListener("online", sync);
      window.removeEventListener("pagehide", pagehide);
      window.removeEventListener("pageshow", pageshow);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [loaded, loadedKey, user?.id, roomKey, localOwner, reconcileLocal]);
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
    refresh,
  };
}
