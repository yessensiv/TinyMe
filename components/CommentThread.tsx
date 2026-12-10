'use client';
import { useRef, useState } from 'react';
import Link from 'next/link';
import { Heart, Send, X } from 'lucide-react';
import styles from './comment-thread.module.css';

export type ThreadComment = {
  id: string; author: string; name: string; body: string; parentId?: string | null;
  publicProfile?: boolean; likeCount: number; likedByMe: boolean;
};
type Props = {
  comments: ThreadComment[]; viewer?: string; busy: boolean; readOnly?: boolean;
  onPost: (body: string, parentId?: string) => Promise<boolean>;
  onLike: (id: string, active: boolean) => void;
  onRemove: (id: string) => void;
};

export default function CommentThread({ comments, viewer, busy, readOnly, onPost, onLike, onRemove }: Props) {
  const [targetId, setTarget] = useState('');
  const [draft, setDraft] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const byId = new Map(comments.map(c => [c.id, c]));
  const children = new Map<string, ThreadComment[]>();
  for (const c of comments) {
    const parent = c.parentId && byId.has(c.parentId) ? c.parentId : '';
    const branch = children.get(parent);
    if (branch) branch.push(c);
    else children.set(parent, [c]);
  }
  const target = byId.get(targetId);
  const canPost = !!viewer && !readOnly;
  const pending = [...(children.get('') ?? [])].reverse();
  const ordered: ThreadComment[] = [];
  while (pending.length) {
    const comment = pending.pop()!;
    ordered.push(comment);
    const branch = children.get(comment.id) ?? [];
    for (let i = branch.length - 1; i >= 0; i--) pending.push(branch[i]);
  }
  return <div className={styles.thread}>
    {ordered.map(c => {
      const parent = c.parentId ? byId.get(c.parentId) : undefined;
      return <article key={c.id} className={styles.comment} data-reply={!!parent} aria-label={'Комментарий ' + c.name}>
        <span className={styles.avatar} aria-hidden="true">{c.name.slice(0,1)}</span>
        <div className={styles.message}>
          <strong>{c.publicProfile ? <Link href={'/profiles/' + c.author}>{c.name}</Link> : c.name}</strong>
          {parent && <small>в ответ {parent.name}</small>}
          <p>{c.body}</p>
          {canPost && <div className={styles.actions}>
            <button type="button" disabled={busy} onClick={() => { setTarget(c.id); field.current?.focus(); }}>Ответить</button>
            {c.author === viewer && <button type="button" disabled={busy} onClick={() => {
              if (window.confirm('Удалить свой комментарий?')) onRemove(c.id);
            }}>Удалить</button>}
          </div>}
        </div>
        <button className={styles.like} type="button" aria-label={'Лайк комментарию ' + c.name}
          aria-pressed={c.likedByMe} disabled={!canPost || busy} onClick={() => onLike(c.id, !c.likedByMe)}>
          <Heart size={16} fill={c.likedByMe ? 'currentColor' : 'none'}/>{c.likeCount}
        </button>
      </article>;
    })}
    {canPost && <form className={styles.composer} onSubmit={async e => {
      e.preventDefault();
      if (!draft.trim() || busy || (targetId && !target)) return;
      if (await onPost(draft.trim(), target?.id)) { setDraft(''); setTarget(''); }
    }}>
      {targetId && <div className={styles.recipient}><span>{target ? 'Ответ для ' + target.name : 'Исходный комментарий удалён'}</span>
        <button type="button" aria-label="Отменить ответ" disabled={busy} onClick={() => { setTarget(''); field.current?.focus(); }}><X size={14}/></button>
      </div>}
      <div className={styles.inputRow}>
        <input ref={field} value={draft} disabled={busy} maxLength={1000} aria-label={target ? 'Ответ для ' + target.name : 'Комментарий'}
          placeholder={target ? 'Написать ответ…' : 'Оставить комментарий…'} onChange={e => setDraft(e.target.value)}/>
        <button type="submit" aria-label="Отправить" disabled={busy || !draft.trim() || (!!targetId && !target)}><Send size={17}/></button>
      </div>
      <small>Комментарий увидят вместе с твоим именем.</small>
    </form>}
    {!viewer && !readOnly && <Link href="/login">Войти, чтобы ответить</Link>}
  </div>;
}
