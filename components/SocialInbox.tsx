'use client';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { Bell, Heart, MessageCircleReply, Pin, X } from 'lucide-react';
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
  const [page,setPage] = useState<Inbox>();
  const [cursors,setCursors] = useState<string[]>([]);
  const [error,setError] = useState('');
  const [opening,setOpening] = useState('');
  const cursor = cursors.at(-1) ?? null;
  const refresh = useCallback(async (signal?: AbortSignal) => {
    if (!communityClient) return;
    const serial = ++generation.current;
    const request = communityClient.rpc('comment_inbox',{before_id:cursor});
    const result = await (signal ? request.abortSignal(signal) : request);
    if (signal?.aborted || generation.current !== serial) return;
    if (result.error) { setError('Не удалось загрузить уведомления.'); return; }
    setPage(result.data as Inbox);
    setError('');
  },[cursor]);
  useEffect(() => {
    const request = new AbortController();
    const initialLoad = window.setTimeout(() => { void refresh(request.signal); }, 0);
    return () => {
      window.clearTimeout(initialLoad);
      request.abort();
    };
  },[refresh]);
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
      aria-haspopup="dialog" onClick={() => { dialog.current?.showModal(); if (cursor) setCursors([]); else void refresh(); }}>
      <Bell size={19}/>{!!page?.unread && <span>{page.unread>99?'99+':page.unread}</span>}
    </button>
    <dialog ref={dialog} className={styles.panel} aria-label="Уведомления" onClick={e=>{if (e.target===dialog.current) {
      const box=dialog.current.getBoundingClientRect();
      if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)dialog.current.close();
    }}}>
      <header><h2>Уведомления</h2><button type="button" aria-label="Закрыть уведомления" onClick={()=>dialog.current?.close()}><X size={18}/></button></header>
      {error && <p role="alert">{error} <button onClick={()=>void refresh()}>Обновить</button></p>}
      {!page && !error && <p role="status">Загружаем…</p>}
      {page?.items.map(event => {
        const { icon: Icon, label } = eventTypes[event.kind];
        return <button type="button" key={event.id} className={styles.event} data-unread={!event.read}
        disabled={!!opening} onClick={()=>void visit(event)}>
        <span className={styles.icon}><Icon size={18} fill={event.kind==='author_heart'?'currentColor':'none'} aria-hidden="true"/></span>
        <span>{label} <strong>{event.name}</strong>
          <small>{event.excerpt}</small><time dateTime={event.created}>{formatDate.format(new Date(event.created))}</time></span>
      </button>; })}
      {page && !page.items.length && <p>{cursor?'На этой странице уведомлений больше нет.':'Здесь появятся ответы, лайки, закрепы и сердца автора на твои комментарии.'}</p>}
      {(!!cursor || page?.more) && <footer>
        {!!cursor && <button onClick={()=>setCursors(old=>old.slice(0,-1))}>Новее</button>}
        {page?.more && <button onClick={()=>setCursors(old=>[...old,page.items[page.items.length-1].id])}>Старее</button>}
      </footer>}
    </dialog>
  </>;
}
