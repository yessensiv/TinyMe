'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { browserId } from '@/lib/browser-id';
import { usePathname, useRouter } from 'next/navigation';
import { Armchair, ArrowUpRight, DoorOpen, Heart, Star, MessageCircle, Layers, LockKeyhole, Plus, Share2, ShoppingBag, Trash2, Users, UserRound } from 'lucide-react';
import CommentThread from '@/components/CommentThread';
import SocialInbox from '@/components/SocialInbox';
import FurniturePreview from '@/components/FurniturePreview';
import { shopProductPath } from '@/domain/shop';
import { ratingFor, type Review, type CommunityState } from '@/domain/community';
import type { useCommunity } from '@/lib/use-community';
import { canOpenStudioSection } from '@/lib/use-studio-access';
import { useCommunitySession } from './community-session';
import { Catalog, CatalogBackLink, CatalogHeading, CommunityPage, ProfilePage, SelectionPage } from './workspace';
import { AddToSelection } from './editors';
import workspace from './workspace.module.css';
import profileStyles from './profile.module.css';
import ProfileAvatar from './profile-avatar';

import styles from './community.module.css';
import item from './product.module.css';

type Model=ReturnType<typeof useCommunity>;
type View='catalog'|'product'|'community'|'profile'|'selection';
const path=(base:string,id:string)=>`${base}/${encodeURIComponent(id)}`;
function visibleProfile(model: Model, id: string) {
  return model.state.profiles.find(profile => profile.id === id && (profile.public || id === model.actor?.id));
}

function author(model: Model, id: string) {
  return visibleProfile(model, id)?.name ?? (id === model.actor?.id ? model.actor.name : 'Пользователь');
}

function Author({ model, id, avatar = false, postingName }: { model: Model; id: string; avatar?: boolean; postingName?: string }) {
  const name = visibleProfile(model,id)?.name || postingName || author(model, id);
  const content = <>{avatar && <ProfileAvatar name={name} src={visibleProfile(model,id)?.avatar} size={36}/>}<span>{name}</span></>;
  const className = avatar ? styles.author : undefined;
  return id === model.actor?.id || visibleProfile(model, id)
    ? <Link className={className} href={path('/profiles', id)}>{content}</Link>
    : <span className={className}>{content}</span>;
}

function Empty({title,text}:{title:string;text:string}){return <div className={styles.empty}><Layers size={28}/><h2>{title}</h2><p>{text}</p></div>;}
function Rating({state,id}:{state:CommunityState;id:string}){const r=ratingFor(state,id);return <span className={styles.rating}><Star size={15}/>{r.count?`${r.average.toFixed(1)} · ${r.count} отзывов`:'Пока без оценок'}</span>;}
function ShareButton(){const [status,setStatus]=useState('');async function copy(){try{if(!navigator.clipboard)throw Error('UNAVAILABLE');await navigator.clipboard.writeText(window.location.href);setStatus('Ссылка скопирована');}catch{setStatus('Скопируйте адрес из строки браузера');}}return <><button type="button" className={styles.quiet} onClick={()=>void copy()}><Share2 size={16}/>Поделиться</button><span role="status">{status}</span></>;}

export default function CommunityApp({view='catalog',id}:{view?:View;id?:string}){
  const { access, model } = useCommunitySession();
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (view === 'community' && model.actor && new URLSearchParams(window.location.search).get('profile') === '1') {
      router.replace(path('/profiles', model.actor.id));
    }
  }, [view, model.actor, router]);
  return <main className={`${styles.page} ${workspace.workspace} ${view==='profile'?profileStyles.surface:''}`}>
    <header className={`${styles.header} ${workspace.navigation}`}>
      <Link href="/" className={styles.brand} aria-label="TinyMe, главная">tiny me<span>.</span></Link>
      <nav aria-label="Разделы TinyMe">
        <Link aria-current={view === 'catalog' ? 'page' : view === 'product' ? 'location' : undefined} href="/catalog"><Armchair size={17} aria-hidden="true"/>Каталог</Link>
        <Link aria-current={view === 'community' ? 'page' : view === 'selection' ? 'location' : undefined} href="/community"><Users size={17} aria-hidden="true"/>Сообщество</Link>
        {model.actor && <Link aria-current={view === 'profile' && id === model.actor.id ? 'page' : undefined} href={path('/profiles', model.actor.id)}><UserRound size={17} aria-hidden="true"/>Мой профиль</Link>}
        {canOpenStudioSection(access, 'overview') && <Link className={workspace.adminLink} href="/admin">Мастерская</Link>}
      </nav>
      <div className={workspace.navigationActions}>
        {model.actor && model.cloud && <SocialInbox key={model.actor.id} owner={model.actor.id}/>}
        {model.ready && !model.actor && <Link className={workspace.loginLink} href={{ pathname: '/login', query: { next: pathname } }}>Войти</Link>}
        <Link className={`${styles.roomLink} ${workspace.roomLink}`} href="/room"><DoorOpen size={17} aria-hidden="true"/>В комнату</Link>
      </div>
    </header>
    {view === 'catalog' && <CatalogHeading/>}
    {!model.cloud&&<p className={styles.mode}><LockKeyhole size={14}/>Локальный режим · профили, отзывы и подборки доступны только в этом браузере.</p>}
    {model.error&&<div role="alert" className={styles.error}>{model.error}{!model.ready&&<button type="button" onClick={()=>void model.reload()}>Повторить загрузку</button>}</div>}
    {!model.ready?<p role="status" className={styles.loading}>Открываем каталог…</p>:<>
      {view==='catalog'&&<Catalog model={model}/>}
      {view==='product'&&<ProductPage model={model} id={id??''}/>}
      {view==='community'&&<CommunityPage model={model}/>}
      {view==='profile'&&<ProfilePage key={id} model={model} id={id??''} renderReview={(review,readOnly)=><ReviewCard model={model} review={review} showProduct readOnly={readOnly}/>}/>}
      {view==='selection'&&<SelectionPage model={model} id={id??''}/>}
    </>}
  </main>;
}
function ProductPage({model,id}:{model:Model;id:string}){
  const [writeReview,setWriteReview]=useState(false);
  const p=model.state.products.find(p=>p.id===id&&!p.archived);
  const own=model.state.reviews.find(r=>r.productId===id&&r.userId===model.actor?.id);
  if(!p)return <Empty title="Вещь не найдена" text="Возможно, она больше не доступна в каталоге."/>;
  const reviews = model.state.reviews.filter(review => review.productId === id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return <article className={item.page}>
    <CatalogBackLink/>
    <section className={item.hero}>
      <div className={item.art} style={{backgroundColor: p.color + '25'}}>
        <FurniturePreview product={p}/>
      </div>
      <div className={item.info}>
        <div className={item.breadcrumb}><span className={item.category}>{p.category}</span>{p.collectionTitle && <><span aria-hidden="true">/</span><span className={item.category}>{p.collectionTitle}</span></>}</div>
        <h1>{p.name}</h1>
        <a className={item.ratingLink} href="#reviews"><Rating state={model.state} id={id}/></a>
        <p>{p.description}</p>
        <dl className={item.facts}>
          <div><dt>Цена в монетах</dt><dd>{p.price} <span aria-hidden="true">◈</span></dd></div>
          <div><dt>Размер в клетках</dt><dd>{p.w} × {p.h}</dd></div>
        </dl>
        <div className={item.actions}>
          <Link href={shopProductPath(id)} className={styles.primary}><ShoppingBag size={16} aria-hidden="true"/>Открыть в магазине</Link>
          <AddToSelection model={model} productId={id}/>
        </div>
        <div className={item.actions}><a href={model.actor?'#write-review':'#reviews'} onClick={()=>setWriteReview(true)} className={styles.quiet}><MessageCircle size={16}/>{model.actor ? own ? 'Мой отзыв' : 'Оставить отзыв' : 'К отзывам'}</a><ShareButton/></div>
      </div>
    </section>
    <section id="reviews" className={item.feedback}>
      <aside className={item.reviewSummary}><span>ОПЫТ УЧАСТНИКОВ</span><h2>Отзывы <span>{reviews.length}</span></h2>
        {reviews.length>0?<><strong>{ratingFor(model.state,id).average.toFixed(1)}<small>/ 5</small></strong><p>Оценки тех, кто уже нашёл место для этой вещи в своей комнате.</p></>:<p>Пока без оценок. Поделись первым впечатлением — это поможет другим выбрать.</p>}
      </aside><div className={item.reviewBody}>
      {model.actor&&<details id="write-review" className={item.reviewEditor} open={writeReview} onToggle={event=>setWriteReview(event.currentTarget.open)}><summary><MessageCircle size={16}/>{own?'Редактировать мой отзыв':'Поделиться впечатлением'}<Plus size={15}/></summary><ReviewForm key={own?`${own.id}:${own.rating}:${own.text}`:id} model={model} productId={id} existing={own}/></details>}
      {reviews.length > 0 && <div className={styles.reviews}>{reviews.map(review =>
        <ReviewCard key={review.id} model={model} review={review}/>)}</div>}
      {!reviews.length && <div className={item.noReviews}><Star size={25}/><h3>История только начинается</h3><p>Здесь появятся впечатления и обсуждения участников.</p></div>}
    </div></section></article>;
}
function ReviewForm({model,productId,existing}:{model:Model;productId:string;existing?:Review}){
  const [rating,setRating]=useState(existing?.rating??5),[body,setBody]=useState(existing?.text??''),[saved,setSaved]=useState(false);
  return <form className={styles.compose} onSubmit={e=>{e.preventDefault();void model.act({type:'review',id:existing?.id??browserId(),productId,rating,text:body}).then(ok=>{if(ok)setSaved(true);});}}><fieldset disabled={model.busy}><legend>{existing?'Твой отзыв':'Твоя оценка'}</legend><div className={styles.stars} role="radiogroup" aria-label="Оценка товара">{[1,2,3,4,5].map(n=><label key={n}><input type="radio" name="rating" checked={rating===n} onChange={()=>{setRating(n);setSaved(false);}} value={n}/><Star size={24} fill={n<=rating?'currentColor':'none'}/><span className={styles.srOnly}>{n} из 5</span></label>)}</div><label><span>Текст отзыва</span><textarea required maxLength={2000} rows={3} placeholder="Что понравилось? Как вещь вписалась в твою комнату?" value={body} onChange={e=>{setBody(e.target.value);setSaved(false);}}/></label><div className={styles.between}><small>Один отзыв на вещь. Его можно изменить.</small><button className={styles.primary}>{model.busy?'Сохраняем…':existing?'Сохранить отзыв':'Опубликовать отзыв'}</button></div>{saved&&<p role="status">Отзыв сохранён.</p>}</fieldset></form>;
}
function ReviewCard({model,review:r,showProduct=false,readOnly=false}:{model:Model;review:Review;showProduct?:boolean;readOnly?:boolean}){
  const likes = model.state.likes.filter(like => like.reviewId === r.id);
  const liked = likes.some(like => like.userId === model.actor?.id);
  const comments = model.state.comments.filter(comment => comment.reviewId === r.id);
  const product = showProduct && model.state.products.find(product => product.id === r.productId);
  return <article className={styles.review}>
    {product && !product.archived && <Link className={styles.reviewProduct} href={path('/catalog',product.id)}>
      <FurniturePreview product={product}/><span><small>Отзыв о вещи</small><strong>{product.name}</strong></span><ArrowUpRight size={16}/>
    </Link>}
    <div className={styles.between}><Author model={model} id={r.userId} postingName={r.name} avatar/><time dateTime={r.createdAt}>{new Date(r.createdAt).toLocaleDateString('ru-RU')}</time></div>
    <div className={styles.rating} aria-label={r.rating+' из 5'}>{'★'.repeat(r.rating)}{'☆'.repeat(5-r.rating)}</div>
    <p className={styles.bodyText}>{r.text}</p>
    <div className={styles.actions}>
      <button type="button" className={styles.quiet} disabled={readOnly||!model.actor||model.busy} aria-pressed={liked} onClick={()=>void model.act({type:'like',reviewId:r.id,active:!liked})}>
        <Heart size={16} fill={liked?'currentColor':'none'}/>Нравится
      </button>
      {likes.length > 0 && <details className={styles.likers}>
        <summary>Кому понравилось · {likes.length}</summary>
        <ul>{likes.map(like => <li key={like.userId}>
          {visibleProfile(model,like.userId) || model.actor?.id === like.userId
            ? <Author model={model} id={like.userId} avatar/>
            : <span><LockKeyhole size={14}/>Скрытый профиль</span>}
        </li>)}</ul>
      </details>}
      <span><MessageCircle size={16}/>Ответы · {comments.length}</span>{!readOnly&&r.userId===model.actor?.id&&<button type="button" disabled={model.busy} onClick={()=>{if(confirm('Удалить отзыв и комментарии к нему?'))void model.act({type:'deleteReview',id:r.id});}}><Trash2 size={15}/>Удалить отзыв</button>}</div>
    <CommentThread key={r.id} viewer={model.actor?.id} readOnly={readOnly} busy={model.busy}
      ownerId={r.userId} ownerName={r.name} onAuthorAction={action=>void model.act({...action,reviewId:r.id})}
      comments={comments.sort((a,b) => a.createdAt.localeCompare(b.createdAt)).map(c => ({
        id:c.id, author:c.userId, name:visibleProfile(model,c.userId)?.name || c.name || author(model,c.userId),
        body:c.text, created:c.createdAt, parentId:c.parentId, pinned:c.pinned, authorHeart:c.authorHeart, publicProfile:!!visibleProfile(model,c.userId)?.public,avatar:visibleProfile(model,c.userId)?.avatar,
        likeCount:c.likes?.length ?? 0, likedByMe:!!model.actor && !!c.likes?.includes(model.actor.id),
      }))}
      onPost={(text,parentId) => model.act({type:'comment',id:browserId(),reviewId:r.id,text,parentId})}
      onLike={(commentId,active) => void model.act({type:'commentLike',commentId,active})}
      onRemove={id => void model.act({type:'deleteComment',id})}/>

  </article>;
}
