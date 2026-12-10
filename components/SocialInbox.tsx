'use client';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { Bell, ChevronLeft, ChevronRight, Heart, MessageCircleReply, Pin, X } from 'lucide-react';
import { communityClient } from '@/lib/community-client';
import styles from './social-inbox.module.css';

const eventTypes = {
  like: { icon: Heart, label: 'Лайк от' },
  reply: { icon: MessageCircleReply, label: 'Ответ от' },
  pin: { icon: Pin, label: 'Твой комментарий закреплён ·' },
  author_heart: { icon: Heart, label: 'Сердце автора ·' },
};
type Event = {
  id: string; kind: keyof typeof eventTypes; read: boolean; name: string; comment: string;
  entry: string | null; profile: string | null; product: string | null; excerpt: string; created: string;
};
type Inbox = { items: Event[]; unread: number; more: boolean };
const formatDate = new Intl.DateTimeFormat('ru', {day:'numeric', month:'short',hour:'2-digit',minute:'2-digit'});

export default function SocialInbox({ owner }: { owner: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const generation = useRef(0);
  const seen = useRef(new Set<string>());
  const pendingReads = useRef(new Set<string>());
  const saving = useRef(false);
  const [page,setPage] = useState<Inbox>();
  const [cursors,setCursors] = useState<string[]>([]);
  const [error,setError] = useState('');
  const [opening,setOpening] = useState('');
  const [reload, setReload] = useState(0);
  const [readError, setReadError] = useState(false);
  const cursor = cursors.at(-1) ?? null;
  const refresh = useCallback(async (signal?: AbortSignal) => {
    if (!communityClient) return;
    const serial = ++generation.current;
    const request = communityClient.rpc('comment_inbox',{before_id:cursor});
    const result = await (signal ? request.abortSignal(signal) : request);
    if (signal?.aborted || generation.current !== serial || saving.current) return;
    if (result.error) { setError('Не удалось загрузить уведомления.'); return; }
    const next = result.data as Inbox;
    if (dialog.current?.open) {
      for (const item of next.items) {
        if (!item.read) seen.current.add(item.id);
      }
    }
    setPage(next);
    setError('');
  },[cursor]);
  useEffect(() => {
    const request = new AbortController();
    const initialLoad = window.setTimeout(() => { void refresh(request.signal); }, 0);
    return () => {
      window.clearTimeout(initialLoad);
      request.abort();
    };
  },[refresh, reload]);
  const refreshCurrentPage = useEffectEvent(() => { void refresh(); });
  useEffect(() => {
    const client = communityClient;
    if (!client) return;
    let active = true;
    let connected = false;
    let timer: number | undefined;
    const scheduleRefresh = () => {
      if (!active || document.hidden || timer !== undefined) return;
      timer = window.setTimeout(() => {
        timer = undefined;
        refreshCurrentPage();
      }, 150);
    };
    const channel = client.channel(`tinyme:comment-inbox:${owner}`, { config: { private: true } })
      .on('broadcast', { event: 'changed' }, scheduleRefresh);
    void client.realtime.setAuth().then(() => {
      if (active) channel.subscribe(status => {
        connected = status === 'SUBSCRIBED';
        if (connected) scheduleRefresh();
      });
    }).catch(() => { /* Polling keeps the inbox available when Realtime cannot connect. */ });
    const fallback = window.setInterval(() => {
      if (!connected) scheduleRefresh();
    }, 30_000);
    document.addEventListener('visibilitychange', scheduleRefresh);
    window.addEventListener('online', scheduleRefresh);
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.clearInterval(fallback);
      document.removeEventListener('visibilitychange', scheduleRefresh);
      window.removeEventListener('online', scheduleRefresh);
      void client.removeChannel(channel);
    };
  }, [owner]);
  function openInbox() {
    dialog.current?.showModal();
    if (cursor) {
      setCursors([]);
    } else {
      for (const item of page?.items ?? []) {
        if (!item.read) seen.current.add(item.id);
      }
      void refresh();
    }
  }

  async function closeInbox() {
    if (!communityClient || !seen.current.size) return;
    const viewed = new Set(seen.current);
    seen.current.clear();
    for (const id of pendingReads.current) viewed.delete(id);
    if (!viewed.size) return;

    for (const id of viewed) pendingReads.current.add(id);
    setPage(current => current && ({
      ...current,
      unread: Math.max(0, current.unread - viewed.size),
      items: current.items.map(item => viewed.has(item.id) ? { ...item, read: true } : item),
    }));
    if (saving.current) return;

    saving.current = true;
    setReadError(false);
    try {
      while (pendingReads.current.size) {
        const ids = Array.from(pendingReads.current).slice(0, 100);
        const { error: updateError } = await communityClient.rpc('read_comment_notifications', { notification_ids: ids });
        for (const id of ids) pendingReads.current.delete(id);
        if (updateError) setReadError(true);
      }
    } catch {
      pendingReads.current.clear();
      setReadError(true);
    } finally {
      saving.current = false;
      setReload(current => current + 1);
    }
  }

  async function visit(event: Event) {
    if (!communityClient || opening) return;
    setOpening(event.id);
    if (!event.read) {
      const result = await communityClient.rpc('read_comment_notification',{notification_id:event.id});
      if (result.error) { setError('Не удалось отметить уведомление прочитанным. Попробуй ещё раз.'); setOpening(''); return; }
    }
    const route = event.profile ? '/profiles/'+encodeURIComponent(event.profile) : '/catalog/'+encodeURIComponent(event.product!);
    const query = new URLSearchParams({comment:event.comment});
    if (event.entry) query.set('entry',event.entry);
    window.location.assign(route+'?'+query);
  }
  if (!communityClient) return null;
  return <>
    <button type="button" className={styles.bell} aria-label={'Уведомления'+(page?.unread ? ', непрочитано '+page.unread : '')}
      aria-haspopup="dialog" onClick={openInbox}>
      <Bell size={19}/>{!!page?.unread && <span>{page.unread>99?'99+':page.unread}</span>}
    </button>
    <dialog ref={dialog} className={styles.panel} aria-labelledby="comment-inbox-title" onClose={() => void closeInbox()} onClick={e=>{if (e.target===dialog.current) {
      const box=dialog.current.getBoundingClientRect();
      if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)dialog.current.close();
    }}}>
      <header className={styles.header}>
        <div>
          <h2 id="comment-inbox-title">Уведомления</h2>
          {page && <span className={styles.summary}>{page.unread ? `Непрочитанные · ${page.unread}` : 'Всё прочитано'}</span>}
        </div>
        <button type="button" aria-label="Закрыть уведомления" onClick={()=>dialog.current?.close()}><X size={18}/></button>
      </header>
      <div className={styles.list}>
        {readError && <p className={styles.message} role="alert">Не удалось сохранить статус прочтения.</p>}
        {error && <p className={styles.message} role="alert">{error} <button onClick={()=>void refresh()}>Обновить</button></p>}
        {!page && !error && <p className={styles.message} role="status">Загружаем…</p>}
        {page?.items.map(event => {
          const { icon: Icon, label } = eventTypes[event.kind];
          return <button type="button" key={event.id} className={styles.event} data-unread={!event.read}
            disabled={!!opening} onClick={()=>void visit(event)}>
            <span className={styles.icon} data-kind={event.kind}>
              <Icon size={17} fill={event.kind==='author_heart'?'currentColor':'none'} aria-hidden="true"/>
            </span>
            <span className={styles.copy}>
              <span className={styles.eventTitle}>{label} <strong>{event.name}</strong></span>
              <small>{event.excerpt}</small>
              <time dateTime={event.created}>{formatDate.format(new Date(event.created))}</time>
            </span>
            {!event.read && <span className={styles.dot} aria-label="Непрочитано"/>}
          </button>;
        })}
        {page && !page.items.length && <div className={styles.empty}>
          <Bell size={22} aria-hidden="true"/>
          <p>{cursor ? 'На этой странице больше нет уведомлений.' : 'Пока нет уведомлений'}</p>
          {!cursor && <span>Здесь появятся ответы и реакции на твои комментарии.</span>}
        </div>}
      </div>
      {(!!cursor || page?.more) && <footer>
        {!!cursor && <button onClick={()=>setCursors(old=>old.slice(0,-1))}><ChevronLeft size={15}/> Новее</button>}
        {page?.more && <button onClick={()=>setCursors(old=>[...old,page.items[page.items.length-1].id])}>Старее <ChevronRight size={15}/></button>}
      </footer>}
    </dialog>
  </>;
}
