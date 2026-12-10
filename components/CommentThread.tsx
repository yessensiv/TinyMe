'use client';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { validProfileImage } from '@/domain/social-profile';
import { ChevronDown, Heart, ListFilter, Pin, Send, X } from 'lucide-react';
import type { AuthorAction, AuthorMarks } from '@/domain/comment-moderation';
import styles from './comment-thread.module.css';

export type ThreadComment = AuthorMarks & {
  id: string; author: string; name: string; body: string; parentId?: string | null;
  created?: string; publicProfile?: boolean; avatar?: string; likeCount: number; likedByMe: boolean;
};
type Props = {
  comments: ThreadComment[]; viewer?: string; busy: boolean; readOnly?: boolean;
  onPost: (body: string, parentId?: string) => Promise<boolean>;
  onLike: (id: string, active: boolean) => void;
  onRemove: (id: string) => void;
  ownerId: string;
  ownerName?: string;
  onAuthorAction: (action: AuthorAction) => void;
};
const dateFormat = new Intl.DateTimeFormat('ru',{ day:'numeric', month:'short', year:'numeric' });
const ink = ['#e6cdc1','#c5d6cf','#d3cce3','#e0d5b9','#bdcfde'];
function portrait(id: string) {
  let hash=0;
  for (const char of id) hash=(hash*31+char.charCodeAt(0))>>>0;
  return ink[hash%ink.length];
}

export default function CommentThread({ comments, viewer, busy, readOnly, onPost, onLike, onRemove, ownerId, ownerName, onAuthorAction }: Props) {
  const [targetId, setTarget] = useState('');
  const [draft, setDraft] = useState('');
  const [sort,setSort] = useState('recent');
  const [expanded,setExpanded] = useState<Set<string>>(new Set());
  const [highlight,setHighlight] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const focused = useRef<HTMLElement>(null);
  const scrolled = useRef('');
  const prefix=useId();
  const {byId, roots, branches, rootOf} = useMemo(()=>{
    const byId=new Map(comments.map(c=>[c.id,c]));
    const children=new Map<string,ThreadComment[]>();
    for (const comment of comments) {
      const parent=!comment.pinned && comment.parentId && byId.has(comment.parentId) ? comment.parentId : '';
      if (!children.has(parent)) children.set(parent,[]);
      children.get(parent)!.push(comment);
    }
    const roots=children.get('')??[];
    const rootOf=new Map<string,string>();
    const branches=new Map<string,ThreadComment[]>();
    for (const root of roots) {
      rootOf.set(root.id,root.id);
      const branch:ThreadComment[]=[];
      const stack=[...(children.get(root.id)??[])].reverse();
      while (stack.length) {
        const child=stack.pop()!;
        branch.push(child);
        rootOf.set(child.id,root.id);
        const nested=children.get(child.id)??[];
        for(let i=nested.length-1;i>=0;i--)stack.push(nested[i]);
      }
      branches.set(root.id,branch);
    }
    roots.sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned) || (sort==='popular' ? b.likeCount-a.likeCount : 0) || (b.created??'').localeCompare(a.created??''));
    return {byId,roots,branches,rootOf};
  },[comments,sort]);
  useEffect(()=>{
    const id=new URLSearchParams(window.location.search).get('comment');
    if(!id || !rootOf.has(id) || scrolled.current===id) return;
    const root=rootOf.get(id)!;
    const frame=requestAnimationFrame(()=>{
      if(root!==id)setExpanded(old=>old.has(root)?old:new Set([...old,root]));
      setHighlight(id);
    });
    return()=>cancelAnimationFrame(frame);
  },[rootOf]);
  useEffect(()=>{
    if(highlight && focused.current && scrolled.current!==highlight){
      focused.current.focus({preventScroll:true});
      focused.current.scrollIntoView({block:'center'});
      scrolled.current=highlight;
    }
  },[highlight,expanded]);
  const target=byId.get(targetId);
  const canPost=!!viewer && !readOnly;
  const canModerate=canPost && viewer===ownerId;
  function renderComment(c: ThreadComment) {
    const parent=c.parentId?byId.get(c.parentId):undefined;
    return <article key={c.id} ref={highlight===c.id?focused:undefined} tabIndex={-1}
      className={styles.comment} data-highlight={highlight===c.id} aria-label={'Комментарий '+c.name}>
      <span className={styles.avatar} style={{backgroundColor:portrait(c.author),overflow:'hidden'}} aria-hidden="true">{c.avatar&&validProfileImage(c.avatar,'avatar')?<Image unoptimized src={c.avatar} alt="" width={36} height={36} style={{width:'100%',height:'100%',objectFit:'cover'}}/>:c.name.slice(0,1)}</span>
      <div className={styles.message}>
        {c.pinned && <div className={styles.pinned}><Pin size={13}/>Закреплено автором</div>}
        <div className={styles.byline}><strong>{c.publicProfile?<Link href={'/profiles/'+c.author}>{c.name}</Link>:c.name}</strong>
          {c.created && <time dateTime={c.created}>{dateFormat.format(new Date(c.created))}</time>}</div>
        {parent && <small>в ответ {parent.name}</small>}
        <p>{c.body}</p>
        <div className={styles.actions}>
          <button type="button" aria-label={'Лайк комментарию '+c.name} aria-pressed={c.likedByMe} disabled={!canPost || busy}
            onClick={()=>onLike(c.id,!c.likedByMe)}><Heart size={15} fill={c.likedByMe?'currentColor':'none'}/>{c.likeCount}</button>
          {canPost && <button type="button" disabled={busy} onClick={()=>{setTarget(c.id);field.current?.focus();}}>Ответить</button>}
          {c.authorHeart && <span className={styles.authorHeart} title={ownerName ? 'Сердце от '+ownerName : 'Сердце автора'}><Heart size={13} fill="currentColor"/>От автора</span>}
          {canModerate && <>
            <button type="button" disabled={busy} aria-pressed={!!c.authorHeart}
              onClick={()=>onAuthorAction({type:'authorComment',commentId:c.id,mark:'heart',active:!c.authorHeart})}>
              {c.authorHeart?'Снять сердце':'Дать сердце'}</button>
            <button type="button" disabled={busy} aria-pressed={!!c.pinned}
              onClick={()=>onAuthorAction({type:'authorComment',commentId:c.id,mark:'pin',active:!c.pinned})}>
              {c.pinned?'Открепить':'Закрепить'}</button>
          </>}
          {canPost && (c.author===viewer || canModerate) && <button type="button" disabled={busy} onClick={()=>{
            if (!window.confirm('Удалить комментарий '+c.name+'? Ответы останутся в обсуждении.')) return;
            if (canModerate) onAuthorAction({type:'authorComment',commentId:c.id,mark:'remove',active:true});
            else onRemove(c.id);
          }}>Удалить</button>}
        </div>
      </div>
    </article>;
  }
  return <div className={styles.thread}>
    <div className={styles.toolbar}><strong>Комментарии <span>{comments.length}</span></strong>
      {roots.length>1 && <label><ListFilter size={15}/><select value={sort} aria-label="Порядок комментариев" onChange={e=>setSort(e.target.value)}>
        <option value="recent">Сначала новые</option><option value="popular">По лайкам</option></select></label>}
    </div>
    {canPost && <form className={styles.composer} onSubmit={async e=>{
      e.preventDefault();
      if(!draft.trim()||busy||(targetId&&!target))return;
      if(await onPost(draft.trim(),target?.id)){
        if(target){const root=rootOf.get(target.id)!;setExpanded(old=>new Set([...old,root]));}
        setDraft('');setTarget('');
      }
    }}>
      {targetId && <div className={styles.recipient}><span>{target?'Ответ для '+target.name:'Исходный комментарий удалён'}</span>
        <button type="button" aria-label="Отменить ответ" disabled={busy} onClick={()=>{setTarget('');field.current?.focus();}}><X size={14}/></button></div>}
      <div className={styles.inputRow}><input ref={field} value={draft} disabled={busy} maxLength={1000}
        aria-label={target?'Ответ для '+target.name:'Комментарий'} placeholder={target?'Написать ответ…':'Оставить комментарий…'} onChange={e=>setDraft(e.target.value)}/>
        <button type="submit" aria-label="Отправить" disabled={busy||!draft.trim()|| (!!targetId&&!target)}><Send size={17}/></button></div>
      <small>Комментарий увидят вместе с твоим именем.</small>
    </form>}
    {!viewer&&!readOnly && <Link href="/login">Войти, чтобы ответить</Link>}
    {roots.map(root=>{
      const replies=branches.get(root.id)!;
      const open=expanded.has(root.id);
      return <div key={root.id} className={styles.group}>{renderComment(root)}
        {!!replies.length && <><button type="button" className={styles.fold} aria-expanded={open} aria-controls={prefix+root.id}
          onClick={()=>setExpanded(old=>{const next=new Set(old);if(open)next.delete(root.id);else next.add(root.id);return next;})}>
          <ChevronDown size={15}/>{open?'Скрыть ответы':'Ответы'} · {replies.length}</button>
          <div id={prefix+root.id} className={styles.branch} hidden={!open}>{open&&replies.map(renderComment)}</div></>}
      </div>;
    })}
  </div>;
}
