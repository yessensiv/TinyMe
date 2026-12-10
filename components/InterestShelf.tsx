'use client';
import { useCallback, useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { coinLabel } from '@/lib/notification-events';
import dynamic from 'next/dynamic';
const InterestRoom = dynamic(() => import('./InterestRoom'), { ssr: false });
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CassetteTape,
  Check,
  ChevronLeft,
  ChevronRight,
  Disc3,
  Gamepad2,
  GitFork,
  Heart,
  LibraryBig,
  LockKeyhole,
  Pencil,
  Plus,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import {
  blankEntry,
  interestTypes, cassetteMoods, type Mood,
  type Interest,
  type ShelfAction,
  type ShelfData,
} from '@/domain/interests';
import { browserId } from '@/lib/browser-id';
import { changeShelf, loadShelf, shelfChanged } from '@/lib/interest-shelves';
import InterestMap from './InterestMap';
import CommentThread from './CommentThread';
import styles from './interest-shelf.module.css';

type Place = { id: string; name: string };
type Tab = 'Коллекция' | 'Дневник' | 'Карта связей';
type Props = {
  owner: string;
  viewer: string;
  places?: Place[];
  initialShelf?: string;
  initialDiary?: boolean;
  graph?: boolean;
  track?: string;
  tracks?: Place[];
  onPlay?: (id: string) => void;
  publicView?: boolean;
  listed?: boolean;
  onGraph?: (open: boolean) => void;
};
const tabs: Tab[] = ['Коллекция', 'Дневник', 'Карта связей'];

const coverSymbols = new Map<string, string>([
  ['Спорт','🏅'], ['Футбол','⚽'], ['Баскетбол','🏀'], ['Хоккей','🏒'],
  ['Теннис','🎾'], ['Скейтбординг','🛹'], ['Волейбол','🏐'],
  ['Творчество','🎨'], ['Рисунок','🖌️'], ['Скульптура','🗿'], ['Брелок','🔑'], ['Одежда','🧵'],
  ['Музыка','🎵'], ['Трек','🎧'], ['Альбом','💿'], ['Концерт','🎤'], ['Инструмент','🎸'],
  ['Игры и книги','📚'], ['Видеоигра','🎮'], ['Настолка','🎲'], ['Книга','📖'], ['Комикс','💬'], ['Манга','📚'],
]);

function shapeOf(e:Interest){
  if(e.category==='Спорт')return 'ticket';
  if(e.category==='Творчество')return 'sketch';
  if(e.category==='Музыка')return 'vinyl';
  if(e.category==='Игры и книги')return ['Настолка','Видеоигра'].includes(e.medium)?'cartridge':'book';
}
function Artifact({entry,interactive=false}:{entry:Interest;interactive?:boolean}){
  const [opened,setOpened]=useState(false);
  const shape=shapeOf(entry), a=entry.artifact??{};
  const back=interactive&&opened;
  const content=<div className={styles.artifact} data-shape={shape} data-open={back}>
    {shape==='vinyl'&&<i className={styles.disc}/>}
    <div className={styles.face}>
      <small>{shape === 'cartridge' ? <Gamepad2 size={16} aria-hidden="true"/> : <span aria-hidden="true">{coverSymbols.get(entry.medium) ?? coverSymbols.get(entry.category)} </span>}{entry.medium}</small>
      {shape==='sketch'&&a.photo?.startsWith('data:image/jpeg;base64,')&&<img className={styles.workPhoto} src={a.photo} alt={entry.title}/>}
      <strong>{entry.title}</strong>
      {shape==='ticket'&&(back?<span>{entry.caption||'На обороте пока нет записи.'}</span>:<><span>{[a.date,a.score].filter(Boolean).join(' · ')}</span><i className={styles.teamStripe} style={{background:'linear-gradient(90deg,'+(a.home||'#7c453f')+' 50%, '+(a.away||'#446556')+' 50%)'}}/></>)}
      {shape==='cartridge'&&<span>{a.character}</span>}
      {shape==='book'&&back&&<span>{a.quote||'Закладка без цитаты'}</span>}
      {shape==='vinyl'&&<span>{entry.caption}</span>}
    </div>
  </div>;
  if(!interactive||!['ticket','book','vinyl'].includes(shape??''))return content;
  return <div className={styles.inspectObject}>{content}<button type="button" aria-pressed={opened} onClick={()=>setOpened(!opened)}>{shape==='ticket'?'Перевернуть билет':shape==='book'?'Открыть закладку':opened?'Убрать пластинку':'Достать пластинку'}</button></div>;
}
async function readWorkPhoto(file:File){
  const bitmap=await createImageBitmap(file);
  try{
    const canvas=document.createElement('canvas');
    for(const size of [300,220,150,100]){
      const scale=Math.min(1,size/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      const ctx=canvas.getContext('2d')!;ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const url=canvas.toDataURL('image/jpeg',.65);if(url.length<=7500)return url;
    }
    throw Error('Фото слишком большое');
  }finally{bitmap.close();}
}
function Cover({ entry }: { entry: Interest }) {
  if(shapeOf(entry))return <Artifact entry={entry}/>;
  return (
    <div className={styles.cover} data-category={entry.category}>
      <span className={styles.label}>
        {entry.medium}
        <strong>{entry.title}</strong>
      </span>
      {entry.category === 'Кино и ТВ' ? (
        <div className={styles.tape}>
          <i />
          <b />
          <i />
        </div>
      ) : entry.category === 'Дневник' ? (
        <BookOpen />
      ) : (
        <span className={styles.coverSymbol} aria-hidden="true">
          {coverSymbols.get(entry.medium.trim()) ?? coverSymbols.get(entry.category)}
        </span>
      )}
    </div>
  );
}
function PageDate({ created }: { created: string }) {
  return <time className={styles.pageDate} dateTime={created}>
    {new Date(created).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}
  </time>;
}

function Editor({
  entry,
  entries,
  places,
  track,
  tracks,
  onSave,
  onClose,
  busy,
}: {
  entry: Interest;
  entries: Interest[];
  places: Place[];
  track?: string;
  tracks: Place[];
  onSave: (e: Interest) => void;
  onClose: () => void;
  busy: boolean;
}) {
  const [draft, setDraft] = useState(entry);
  const [customType,setCustomType] = useState(!interestTypes[entry.category].includes(entry.medium));
  const prefix = useId();
  const field = <K extends keyof Interest>(key: K, value: Interest[K]) =>
    setDraft((prev) => ({ ...prev, [key]: value }));
  const shape=shapeOf(draft);
  const [photoBusy,setPhotoBusy]=useState(false),[photoError,setPhotoError]=useState('');
  const detail=(key:keyof NonNullable<Interest['artifact']>,value:string)=>setDraft(prev=>({...prev,artifact:{...prev.artifact,[key]:value}}));
  const diary = draft.category === 'Дневник';
  return (
    <form
      className={diary ? styles.journalEditor : styles.editor}
      data-collection={!diary}
      onSubmit={(e) => {
        e.preventDefault();
        const {date, score, home, away, photo, character, quote} = draft.artifact ?? {};
        const details = { ticket: {date, score, home, away}, sketch: {photo}, cartridge: {character}, book: {quote}, vinyl: undefined };
        onSave({...draft, artifact: shape ? details[shape] : undefined, medium:draft.medium.trim(),mood:draft.category==='Кино и ТВ'?draft.mood:undefined});
      }}
    >
      <div className={styles.row}>
        {!diary && (
          <div className={styles.previewTape} aria-hidden="true">
            <Cover entry={draft} />
            {draft.category === 'Кино и ТВ' && draft.mood && <span data-tone={cassetteMoods.indexOf(draft.mood)}>{draft.mood}</span>}
          </div>
        )}
        <h2>{diary ? 'Страница дневника' : 'Карточка коллекции'}</h2>
        <button type="button" aria-label="Закрыть редактор" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      {diary && <PageDate created={draft.created} />}
      <fieldset disabled={busy}>
        {!diary && (
          <div className={styles.pair}>
            <label>
              Увлечение
              <select
                value={draft.category}
                onChange={(e) => {
                  setCustomType(false);
                  setDraft({...draft,category:e.target.value,medium:interestTypes[e.target.value][0]});
                }}
              >
                {Object.keys(interestTypes)
                  .filter((c) => c !== 'Дневник')
                  .map((c) => (
                    <option key={c}>{c}</option>
                  ))}
              </select>
            </label>
            <label>
              Вид
              <select
                value={customType ? '' : draft.medium}
                onChange={(e) => {
                  setCustomType(!e.target.value);
                  field('medium',e.target.value);
                }}
              >
                {interestTypes[draft.category].map((c) => (
                  <option key={c}>{c}</option>
                ))}
                <option value="">Свой вариант…</option>
              </select>
            </label>
            {customType && <label>Свой вариант
              <input required maxLength={60} value={draft.medium} onChange={e=>field('medium',e.target.value)}
                placeholder={draft.category==='Спорт'?'Например, волейбол':'Введи название вида'}/>
            </label>}
          </div>
        )}
        <label>
          Название
          <input
            autoFocus
            required
            maxLength={120}
            placeholder={
              diary ? 'Как запомнился день?' : 'Например, Унесённые призраками'
            }
            value={draft.title}
            onChange={(e) => field('title', e.target.value)}
          />
        </label>
        {shape==='ticket'&&<div className={styles.pair}>
          <label>Дата матча<input type="date" value={draft.artifact?.date??''} onChange={e=>detail('date',e.target.value)}/></label>
          <label>Счёт<input maxLength={20} placeholder="2 : 1" value={draft.artifact?.score??''} onChange={e=>detail('score',e.target.value)}/></label>
          <label>Цвет первой команды<input type="color" value={draft.artifact?.home??'#7c453f'} onChange={e=>detail('home',e.target.value)}/></label>
          <label>Цвет второй команды<input type="color" value={draft.artifact?.away??'#446556'} onChange={e=>detail('away',e.target.value)}/></label>
        </div>}
        {shape==='sketch'&&<label>Фото работы<input type="file" accept="image/png,image/jpeg,image/webp" disabled={photoBusy} onChange={async e=>{
          const file=e.target.files?.[0];if(!file)return;setPhotoBusy(true);setPhotoError('');
          try{detail('photo',await readWorkPhoto(file));}catch{setPhotoError('Не удалось прочитать фото. Выбери JPG, PNG или WebP.');}finally{setPhotoBusy(false);}
        }}/>{photoError&&<span role="alert">{photoError}</span>}{draft.artifact?.photo&&<button type="button" onClick={()=>detail('photo','')}>Убрать фото</button>}</label>}
        {shape==='book'&&<label>Любимая цитата<textarea maxLength={400} value={draft.artifact?.quote??''} onChange={e=>detail('quote',e.target.value)}/></label>}
        {shape==='cartridge'&&<label>Любимый персонаж<input maxLength={80} value={draft.artifact?.character??''} onChange={e=>detail('character',e.target.value)}/></label>}
        <label>
          {diary
            ? 'Что из сегодняшнего дня хочется оставить?'
            : 'Авторская подпись'}
          <textarea
            rows={3}
            maxLength={2000}
            value={draft.caption}
            onChange={(e) => field('caption', e.target.value)}
          />
        </label>
        <div className={styles.pair}>
          <label>
            Предмет комнаты
            <select
              value={draft.shelf}
              onChange={(e) => {
                const p = places.find((p) => p.id === e.target.value);
                setDraft({
                  ...draft,
                  shelf: p?.id ?? '',
                  shelfName: p?.name ?? '',
                });
              }}
            >
              <option value="">Только в коллекции</option>
              {draft.shelf && !places.some((p) => p.id === draft.shelf) && (
                <option value={draft.shelf}>{draft.shelfName}</option>
              )}
              {places.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Связанная запись
            <select
              value={draft.related}
              onChange={(e) => field('related', e.target.value)}
            >
              <option value="">Выбрать позже</option>
              {entries
                .filter((e) => e.id !== draft.id)
                .map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.title}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <div className={styles.pair}>
          <label>
            Другие интересы
            <input
              maxLength={120}
              placeholder="Например, футбол"
              value={draft.tags}
              onChange={(e) => field('tags', e.target.value)}
            />
          </label>
          <label>
            Музыка воспоминания
            <input
              maxLength={160}
              list={prefix}
              value={draft.track}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  track: e.target.value,
                  trackId: tracks.find((t) => t.name === e.target.value)?.id,
                })
              }
            />
            <datalist id={prefix}>
              {[
                ...new Set(
                  [track, ...tracks.map((t) => t.name)].filter(Boolean),
                ),
              ].map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </label>
        </div>
        {draft.category === 'Кино и ТВ' && <fieldset className={styles.stickers}>
          <legend>Наклейка настроения</legend>
          {cassetteMoods.map((m,i)=><button key={m} type="button" data-tone={i} aria-pressed={draft.mood===m}
            onClick={()=>field('mood',draft.mood===m?undefined:m)}>{m}</button>)}
        </fieldset>}
        {draft.category === 'Кино и ТВ' && (
          <label>
            Статус
            <select
              value={draft.watched ? 'yes' : 'no'}
              onChange={(e) => field('watched', e.target.value === 'yes')}
            >
              <option value="no">Хочу посмотреть</option>
              <option value="yes">Посмотрел</option>
            </select>
          </label>
        )}
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={draft.shared}
            onChange={(e) => field('shared', e.target.checked)}
          />
          Показывать в публичном профиле
        </label>
        <button className={styles.primary} disabled={photoBusy || !draft.title.trim() || !draft.medium.trim()}>
          <Check size={16} />
          Сохранить
        </button>
      </fieldset>
    </form>
  );
}

export default function InterestShelf({
  owner,
  viewer,
  places = [],
  initialShelf = '',
  initialDiary = false,
  graph = false,
  track,
  tracks = [],
  onPlay,
  publicView = false,
  listed = false,
  onGraph,
}: Props) {
  const own = !publicView && owner === viewer;
  const [data, setData] = useState<ShelfData>({ entries: [], responses: [] });
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const [tab, setTab] = useState<Tab>(
    graph ? 'Карта связей' : initialDiary ? 'Дневник' : 'Коллекция',
  );
  const [category, setCategory] = useState('Все'),
    [mood,setMood]=useState<Mood|''>(''),
    [status, setStatus] = useState('Все'),
    [shelf, setShelf] = useState(initialShelf);
  const [editing, setEditing] = useState<Interest>(),
    [selected, setSelected] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true,
      version = 0;
    const params = new URLSearchParams(window.location.search);
    let linkedEntry = publicView && params.get('comment') ? params.get('entry') : null;
    const load = async () => {
      const v = ++version;
      try {
        const next = await loadShelf(owner);
        if (alive && v === version) {
          setData(next);
          setReady(true);
          setError('');
          if (linkedEntry) {
            const entry=next.entries.find(e=>e.id===linkedEntry && e.shared);
            if (entry && next.responses.some(r=>r.entry===entry.id && r.id===params.get('comment'))) {
              setSelected(entry.id);
              setTab(entry.category==='Дневник'?'Дневник':'Коллекция');
            } else setNotice('Этот комментарий больше недоступен.');
            linkedEntry=null;
          }
        }
      } catch (e) {
        if (alive && v === version) {
          setData({ entries: [], responses: [] });
          setError((e as Error).message);
        }
      }
    };
    void load();
    const poll = publicView ? setInterval(() => void load(), 8000) : undefined;
    window.addEventListener(shelfChanged, load);
    window.addEventListener('storage', load);
    window.addEventListener('focus', load);
    return () => {
      alive = false;
      clearInterval(poll);
      window.removeEventListener(shelfChanged, load);
      window.removeEventListener('storage', load);
      window.removeEventListener('focus', load);
    };
  }, [owner, publicView]);
  useEffect(() => {
    if (!publicView || !viewer || viewer === owner) return;
    void changeShelf({ type: 'visit', owner })
      .then((n) => {
        if (n) setNotice('За посещение комнаты +' + n + ' ' + coinLabel(n));
      })
      .catch((e) => setError(e.message));
  }, [owner, publicView, viewer]);
  const act = useCallback(async (action: ShelfAction) => {
    setBusy(true);
    setError('');
    try {
      const n = await changeShelf(action);
      const message = action.type === 'deleteDiary' ? 'Страница удалена' :
        action.type === 'reply' ? 'Ответ опубликован' :
        action.type === 'removeComment' ? 'Комментарий удалён' :
        (action.type === 'like' || action.type === 'commentLike') ? (action.active ? 'Лайк поставлен' : 'Лайк снят') : 'Сохранено';
      setNotice(n ? message + ' · +' + n + ' ' + coinLabel(n) : message);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  const entries = data.entries.filter((e) => !publicView || e.shared);
  const map = publicView ? tab === 'Карта связей' : graph,
    diary = !map && tab === 'Дневник';
  const list = entries
    .filter(
      (e) =>
        (diary ? e.category === 'Дневник' : e.category !== 'Дневник') &&
        (diary || !mood || (e.category==='Кино и ТВ' && e.mood===mood)) &&
        (diary || !shelf || e.shelf === shelf) &&
        (diary || category === 'Все' || e.category === category) &&
        (diary ||
          status === 'Все' ||
          (e.category === 'Кино и ТВ' &&
            e.watched === (status === 'Посмотрел'))),
    )
    .sort((a, b) => b.created.localeCompare(a.created));
  const filmFilters = (category === 'Все' || category === 'Кино и ТВ') && (!publicView || entries.some(e => e.category === 'Кино и ТВ'));
  const active = entries.find((e) => e.id === selected);
  function browseMood(m:Mood){
    changeTab('Коллекция');setCategory('Кино и ТВ');setStatus('Все');setMood(m);
  }
  function sticker(e:Interest){
    if(e.category!=='Кино и ТВ'||!e.mood||!cassetteMoods.includes(e.mood))return null;
    const m=e.mood;
    return <button className={styles.sticker} data-tone={cassetteMoods.indexOf(m)} aria-label={'Показать кассеты: '+m} onClick={()=>browseMood(m)}>{m}</button>;
  }
  const show = (e: Interest) => {
    setSelected(e.id);
    setEditing(undefined);
  };
  const newEntry = (related = '') => {
    const draft = blankEntry(
      owner,
      browserId(),
      diary || related
        ? 'Дневник'
        : category === 'Все'
          ? 'Кино и ТВ'
          : category,
    );
    setEditing({
      ...draft,
      related,
      shelf,
      shelfName: places.find((p) => p.id === shelf)?.name ?? '',
    });
  };
  const changeTab = (t: Tab) => {
    setTab(t);setMood('');
    setEditing(undefined);
    setSelected('');
    setShelf('');
    if (!publicView && (graph || t === 'Карта связей'))
      onGraph?.(t === 'Карта связей');
  };
  return (
    <section
      className={[styles.space, publicView ? styles.publicShelf : styles.privateShelf].filter(Boolean).join(' ')}
      aria-label={publicView ? 'Полка комнаты' : 'Увлечения'}
    >
      <header className={styles.header}>
        <div>
          <span className={styles.kicker}>
            {publicView && listed ? 'Публичная комната' : 'ТВОЯ ЛИЧНАЯ БИБЛИОТЕКА'}
          </span>
          {publicView ? <h2>Комната и полка</h2> : <h1>
            {diary
                ? 'Мой дневник'
                : map
                  ? 'Карта связей'
                  : 'Увлечения'}
          </h1>}
          {!publicView && <p className={styles.shelfSubtitle}>{diary?'Сохраняй моменты, к которым хочется вернуться.':map?'Замечай связи между любимыми историями.':'Фильмы, книги, музыка и всё, что делает тебя тобой.'}</p>}
        </div>
      {publicView && listed && (
        <button
          className={styles.profile}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(
                location.origin + '/profiles/' + encodeURIComponent(owner),
              );
              setNotice('Ссылка на комнату скопирована');
            } catch {
              setNotice(
                location.origin + '/profiles/' + encodeURIComponent(owner),
              );
            }
          }}
        >
          <Share2 size={15} />
          Поделиться комнатой
        </button>
      )}
        {own && !editing && (
          <button className={styles.primary} onClick={() => newEntry()}>
            <Plus size={18} />
            {diary ? 'Новая страница' : 'Добавить в коллекцию'}
          </button>
        )}
      </header>
      {publicView && !active && !editing && data.furniture != null && (
        <div className={styles.scene}>
          <InterestRoom
            items={data.furniture}
            appearance={data.appearance}
            select={(id) => {
              const first = entries.find((e) => e.shelf === id);
              if (first) {
                setShelf(id);
                setTab(first.category === 'Дневник' ? 'Дневник' : 'Коллекция');
                show(first);
              }
            }}
          />
        </div>
      )}
      <nav className={styles.tabs} aria-label="Разделы увлечений">
        {tabs.map((t, i) => {
          const Icon = [LibraryBig, BookOpen, GitFork][i];
          return (
            <button
              key={t}
              aria-pressed={
                (map ? 'Карта связей' : diary ? 'Дневник' : 'Коллекция') === t
              }
              onClick={() => changeTab(t)}
            >
              <Icon size={16} />
              {t}
              {!publicView && i<2 && <span className={styles.tabCount}>{entries.filter(entry=>i===1?entry.category==='Дневник':entry.category!=='Дневник').length}</span>}
            </button>
          );
        })}
      </nav>
      {error && <p role="alert">{error}</p>}
      {notice && !active?.shared && (
        <p role="status" className={styles.notice}>
          {notice}
        </p>
      )}
      {editing && own ? (
        <Editor
          key={editing.id}
          entry={editing}
          entries={entries}
          places={places}
          track={track}
          tracks={tracks}
          busy={busy}
          onClose={() => setEditing(undefined)}
          onSave={async (entry) => {
            if (await act({ type: 'save', entry })) {
              setEditing(undefined);
              setSelected(entry.id);
            }
          }}
        />
      ) : active ? (
        <article className={`${styles.detail} ${styles.entryDetail}`}>
          <div className={`${styles.row} ${styles.detailNav}`}>
            <button onClick={() => setSelected('')}>
              <ArrowLeft size={15} />
              {publicView ? 'Вернуться на полку' : 'Назад'}
            </button>
            {own && (
              <button onClick={() => setEditing(active)}>
                <Pencil size={15} />
                Редактировать
              </button>
            )}
            {own && active.category === 'Дневник' && (
              <button type="button" disabled={busy} onClick={async () => {
                if (!window.confirm(`Удалить страницу «${active.title}» вместе с комментариями и лайками? Восстановить её нельзя.`)) return;
                if (await act({ type: 'deleteDiary', entry: active.id })) setSelected('');
              }}>
                <Trash2 size={15} /> Удалить страницу
              </button>
            )}
          </div>
          <div className={styles.entryMain}>
          {active.category === 'Дневник' ? (
            <section className={styles.journalPage}>
              <PageDate created={active.created} />
              <h2>{active.title}</h2>
              <p className={styles.handwriting}>{active.caption}</p>
            </section>
          ) : <>
          <header className={styles.entryHeading}>
            <div><span>{active.category}</span><PageDate created={active.created}/></div>
            <h2>{active.title}</h2>
          </header>
          <div className={styles.stage}>
            <>{shapeOf(active)?<Artifact key={active.id} interactive entry={active}/>:<Cover entry={active}/>}</>{sticker(active)}
          </div>
          {active.caption && <p className={styles.entryCaption}>{active.caption}</p>}
          </>}
          <p className={styles.entryMetadata}>
            {[
              active.medium,
              active.category === 'Кино и ТВ'
                ? active.watched
                  ? 'Посмотрел'
                  : 'Хочу посмотреть'
                : '',
              active.shelfName,
              active.tags,
              active.track,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <div className={styles.tools}>
            {list.length > 1 &&
              list.some((e) => e.id === active.id) &&
              [-1, 1].map((d) => (
                <button
                  key={d}
                  onClick={() =>
                    show(
                      list[
                        (list.findIndex((e) => e.id === active.id) +
                          d +
                          list.length) %
                          list.length
                      ],
                    )
                  }
                >
                  {d < 0 ? (
                    <ChevronLeft size={16} />
                  ) : (
                    <ChevronRight size={16} />
                  )}{' '}
                  {d < 0 ? 'Предыдущая' : 'Следующая'}
                </button>
              ))}
            {own &&
              active.trackId &&
              onPlay &&
              tracks.some((t) => t.id === active.trackId) && (
                <button onClick={() => onPlay(active.trackId!)}>
                  <Disc3 size={16} />
                  {active.track}
                </button>
              )}
            {own && (
              <button onClick={() => newEntry(active.id)}>
                <BookOpen size={16} />
                Продолжить в дневнике
              </button>
            )}
            {entries
              .filter((e) => e.id === active.related || e.related === active.id)
              .map((e) => (
                <button key={e.id} onClick={() => show(e)}>
                  <GitFork size={15} />
                  {e.title}
                </button>
              ))}
          </div>
          </div>
          {active.shared && (
            <section className={styles.thread}>
              <div className={styles.row}>
                <h3>Обсуждение</h3>
                <button
                  aria-label="Нравится"
                  aria-pressed={data.responses.some(
                    (r) =>
                      r.entry === active.id && r.author === viewer && r.liked,
                  )}
                  disabled={!viewer || busy}
                  onClick={() =>
                    act({
                      type: 'like',
                      id: browserId(),
                      entry: active.id,
                      body: '',
                      active: !data.responses.some(
                        (r) =>
                          r.entry === active.id &&
                          r.author === viewer &&
                          r.liked,
                      ),
                    })
                  }
                >
                  <Heart size={16} />
                  {
                    data.responses.filter(
                      (r) => r.entry === active.id && r.liked,
                    ).length
                  }
                </button>
              </div>
              <CommentThread key={active.id} viewer={viewer === 'guest' ? undefined : viewer} busy={busy}
                ownerId={active.owner} onAuthorAction={action=>void act({...action,entry:active.id})}
                comments={data.responses.filter(r => r.entry === active.id && !r.liked).map(r => ({
                  ...r, publicProfile: r.authorPublic, likeCount: r.likeCount ?? 0, likedByMe: !!r.likedByMe,
                }))}
                onPost={(body,parentId) => act({type:'reply',id:browserId(),entry:active.id,body,parentId})}
                onLike={(commentId,activeLike) => void act({type:'commentLike',entry:active.id,commentId,active:activeLike})}
                onRemove={commentId => void act({type:'removeComment',entry:active.id,commentId})}/>
              {notice && <p role="status" className={styles.notice}>{notice}</p>}
            </section>
          )}
        </article>
      ) : map ? (
        <InterestMap
          entries={entries}
          open={show}
          play={onPlay}
          openShelf={(id) => {
            changeTab('Коллекция');
            setShelf(id);
            setCategory('Все');
            setStatus('Все');
          }}
        />
      ) : (
        <>
          {!diary && (
            <div className={styles.filters}>
              <label>
                Увлечение
                <select
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value);setMood('');
                    setStatus('Все');
                  }}
                >
                  {[
                    'Все',
                    ...Object.keys(interestTypes).filter(
                      (c) => c !== 'Дневник',
                    ),
                  ].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
              {filmFilters && (
                <label>
                  Просмотр
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  >
                    {['Все', 'Посмотрел', 'Хочу посмотреть'].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
              )}
              {own &&
                category !== 'Все' &&
                entries.some((e) => e.category === category) && (
                  <button
                    disabled={busy}
                    onClick={() => {
                      const shared = !entries.some(
                        (e) => e.category === category && e.shared,
                      );
                      if (
                        !shared ||
                        window.confirm(
                          'Опубликовать все записи коллекции «' +
                            category +
                            '» вместе с подписями?',
                        )
                      )
                        void act({ type: 'visibility', category, shared });
                    }}
                  >
                    <Share2 size={15} />
                    {entries.some((e) => e.category === category && e.shared)
                      ? 'Скрыть коллекцию'
                      : 'Опубликовать коллекцию'}
                  </button>
                )}
              {filmFilters && <label>Настроение<select value={mood} onChange={e=>setMood(e.target.value as Mood|'')}>
                <option value="">Все настроения</option>{cassetteMoods.map(m=><option key={m}>{m}</option>)}</select></label>}
              {shelf && (
                <button
                  aria-label="Снять фильтр предмета"
                  onClick={() => setShelf('')}
                >
                  {places.find((p) => p.id === shelf)?.name ??
                    entries.find((e) => e.shelf === shelf)?.shelfName ??
                    'Предмет комнаты'}{' '}
                  <X size={15} />
                </button>
              )}
            </div>
          )}
          {list.length > 0 ? (
            <div className={diary ? styles.contents : styles.grid}>
              {list.map((e) => (
              <div key={e.id} className={styles.tile}>
                <button
                  className={diary ? styles.pageLink : styles.card}
                  onClick={() => show(e)}
                >
                  {diary ? <PageDate created={e.created} /> : <Cover entry={e} />}
                  <strong>{e.title}</strong>
                  {diary && e.caption && <span className={styles.excerpt}>{e.caption}</span>}
                  <small>
                    {!diary && e.medium}
                    {own &&
                      (e.shared ? (
                        <Share2 size={12} />
                      ) : (
                        <LockKeyhole size={12} />
                      ))}
                  </small>
                </button>{sticker(e)}
              </div>))}
            </div>
          ) : (
            <div className={diary ? styles.firstPage : styles.empty}>
              {diary ? (
                <BookOpen size={42} />
              ) : (
                <div className={styles.emptyArt} aria-hidden="true">
                  <i />
                  <i />
                  <i />
                  <b>
                    <CassetteTape size={52} />
                  </b>
                </div>
              )}
              <h2>
                {!ready
                  ? 'Открываем полку…'
                  : diary
                    ? 'Первая страница'
                    : publicView
                      ? 'На полке пока пусто'
                      : mood ? 'Кассет с таким настроением пока нет' : 'Место для твоей коллекции'}
              </h2>
              {ready && (
                <p>
                  {diary
                    ? 'Что из сегодняшнего дня хочется оставить?'
                    : own
                      ? 'Начни с любимого фильма, книги или вещи, которую сделал сам.'
                      : 'Здесь появятся записи, которыми поделился хозяин.'}
                </p>
              )}
              {ready && own && !entries.length && <div className={styles.starterChoices}>
                {diary?<button type="button" onClick={()=>newEntry()}><Plus size={15}/>Написать первую страницу</button>:[{category:'Кино и ТВ',label:'Любимый фильм',Icon:CassetteTape},{category:'Игры и книги',label:'Книга или игра',Icon:BookOpen},{category:'Музыка',label:'Музыкальная находка',Icon:Disc3}].map(({category,label,Icon})=><button key={category} type="button" onClick={()=>setEditing(blankEntry(owner,browserId(),category))}><Icon size={18}/><span>{label}</span><Plus size={13}/></button>)}
              </div>}
            </div>
          )}
        </>
      )}
      {own && viewer !== 'guest' && (
        <Link className={styles.profile} href={'/profiles/' + owner}>
          Мой профиль и настройки публикации <ArrowRight size={15} />
        </Link>
      )}
    </section>
  );
}
