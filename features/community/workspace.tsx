'use client';
import { discoverInterests, shelfChanged } from '@/lib/interest-shelves';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import Image from 'next/image';
import ProfileAvatar from './profile-avatar';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, Check, Coins, Copy, Globe, Layers, LockKeyhole, Pencil, Plus, Search, ShoppingBag, SlidersHorizontal, Star, Trash2, Users, X } from 'lucide-react';
import FurniturePreview from '@/components/FurniturePreview';
import { browserId } from '@/lib/browser-id';
import { filterProducts, ratingFor, type Selection } from '@/domain/community';
import { catalogHref, emptyCatalogFilters, productFilters, readCatalogFilters, selectionCopy, selectionProducts, selectionTemplates, type CatalogFilters } from '@/domain/community-discovery';
import { AddToSelection, SelectionEditor, type CommunityModel } from './editors';
import base from './community.module.css';
import ui from './workspace.module.css';
const path = (base: string, id: string) => `${base}/${encodeURIComponent(id)}`;
const locationEvent = 'tinyme:catalog-location';
function subscribeLocation(callback: () => void) {
    window.addEventListener('popstate', callback);
    window.addEventListener(locationEvent, callback);
    return () => { window.removeEventListener('popstate', callback); window.removeEventListener(locationEvent, callback); };
}
function useQueryString() { return useSyncExternalStore(subscribeLocation, () => window.location.search, () => ''); }
export function CatalogBackLink() {
    const params = new URLSearchParams(useQueryString());
    const returnTo = params.get('returnTo') ?? '/catalog';
    const href = returnTo.startsWith('/catalog?') ? catalogHref(readCatalogFilters(new URLSearchParams(returnTo.split('?')[1]))) : '/catalog';
    return <Link className={base.back} href={href}>Вернуться в каталог</Link>;
}
export function EmptyState({ title, text, children }: {
    title: string;
    text: string;
    children?: ReactNode;
}) {
    return <div className={ui.empty}><span className={ui.emptyIcon}><Layers size={26}/></span><h2>{title}</h2><p>{text}</p>{children && <div className={ui.emptyActions}>{children}</div>}</div>;
}
export function ProductGrid({ model, ids, returnTo }: {
    model: CommunityModel;
    ids: string[];
    returnTo?: string;
}) {
    const router = useRouter();
    return <div className={ui.productGrid}>{selectionProducts(model.state, ids).map(p => {
            const rating = ratingFor(model.state, p.id);
            const href = path('/catalog', p.id) + (returnTo ? `?${new URLSearchParams({ returnTo })}` : '');
            const prefetch = () => router.prefetch(href);
            return <article key={p.id} className={ui.productCard}>
      <Link href={href} onMouseEnter={prefetch} onFocus={prefetch} className={ui.productArt} style={{ backgroundColor: `${p.color}20` }}><span className={ui.badge}>{p.category}</span><FurniturePreview product={p}/></Link>
      <div className={ui.productCopy}><h2><Link href={href} onMouseEnter={prefetch} onFocus={prefetch}>{p.name}</Link></h2><p className={ui.productRating}><Star size={14}/>{rating.count ? `${rating.average.toFixed(1)} · отзывов: ${rating.count}` : 'Ещё нет отзывов'}</p>
        <div className={ui.cardFacts}><small>{p.w} × {p.h} клетки{p.collectionTitle && ` · ${p.collectionTitle}`}</small>
          <strong className={ui.price} aria-label={`Цена в монетах: ${p.price}`}><Coins size={16} aria-hidden="true"/>{p.price}</strong></div>
        <AddToSelection model={model} productId={p.id}/>
      </div>
    </article>;
        })}</div>;
}
export function CatalogHeading() {
    return <section className={`${ui.hero} ${ui.catalogBanner}`} aria-labelledby="catalog-title">
      <Image className={ui.catalogBannerImage} src="/landing/evening-clear.webp" alt="" width={1040} height={850}
        sizes="(max-width: 760px) 45vw, 460px"/>
      <div className={ui.catalogIntro}>
        <h1 id="catalog-title">Каталог вещей</h1>
        <p>Собирай подборки и читай отзывы о мебели и декоре.</p>
        <Link href="/shop" className={base.quiet}><ShoppingBag size={17} aria-hidden="true"/>В магазин</Link>
      </div>
    </section>;
}

export function Catalog({ model }: { model: CommunityModel }) {
  const filters = readCatalogFilters(new URLSearchParams(useQueryString()));
  const [advanced, setAdvanced] = useState(false);
  const products = filterProducts(model.state, productFilters(filters));
  const available = model.state.products.filter(product => !product.archived);
  const categories = [...new Set(available.map(product => product.category))];
  const collections = [...new Set(available.flatMap(product => product.collectionTitle ? [product.collectionTitle] : []))];
  const moreCount = Number(Boolean(filters.collection)) + Number(filters.max !== '') + Number(filters.minRating > 0);

  function update(patch: Partial<CatalogFilters>) {
    const current = readCatalogFilters(new URLSearchParams(window.location.search));
    window.history.replaceState(null, '', catalogHref({ ...current, ...patch }));
    window.dispatchEvent(new Event(locationEvent));
  }

  const activeFilters: { label: string; reset: Partial<CatalogFilters> }[] = [];
  if (filters.query) activeFilters.push({ label: `Поиск: ${filters.query}`, reset: { query: '' } });
  if (filters.category) activeFilters.push({ label: filters.category, reset: { category: '' } });
  if (filters.collection) activeFilters.push({ label: `Коллекция: ${filters.collection}`, reset: { collection: '' } });
  if (filters.max !== '') activeFilters.push({ label: `До ${filters.max} монет`, reset: { max: '' } });
  if (filters.minRating) activeFilters.push({ label: `Оценка от ${filters.minRating}`, reset: { minRating: 0 } });

  return <>
    <section className={ui.catalogTools} aria-label="Поиск и фильтры каталога">
      <div className={ui.searchRow}>
        <label className={ui.search}><Search size={19} aria-hidden="true"/><span className={base.srOnly}>Найти вещь в каталоге</span>
          <input type="search" placeholder="Название или описание вещи…" value={filters.query} maxLength={200} onChange={event => update({ query: event.target.value })}/>
        </label>
        <button className={base.quiet} type="button" aria-expanded={advanced} aria-controls="catalog-filters" onClick={() => setAdvanced(value => !value)}>
          <SlidersHorizontal size={17} aria-hidden="true"/> Фильтры{moreCount > 0 && <span className={ui.filterCount}>{moreCount}</span>}
        </button>
        <label className={ui.sortLabel}><span className={base.srOnly}>Сортировка</span>
          <select value={filters.sort} onChange={event => update({ sort: event.target.value })}>
            <option value="name">По названию</option><option value="price-asc">Сначала дешевле</option>
            <option value="price-desc">Сначала дороже</option><option value="rating">По оценке</option>
          </select>
        </label>
      </div>
      <div className={ui.categoryRow}>
        <span id="catalog-categories">Категории</span>
        <div className={ui.chips} role="group" aria-labelledby="catalog-categories">
          <button type="button" aria-pressed={!filters.category} onClick={() => update({ category: '' })}>Все</button>
          {categories.map(category => <button key={category} type="button" aria-pressed={filters.category === category}
            onClick={() => update({ category: filters.category === category ? '' : category })}>{category}</button>)}
        </div>
      </div>
      <div id="catalog-filters" className={ui.advanced} hidden={!advanced}>
        {collections.length > 0 && <label>Коллекция<select value={filters.collection} onChange={event => update({ collection: event.target.value })}>
          <option value="">Все коллекции</option>{collections.map(collection => <option key={collection}>{collection}</option>)}
        </select></label>}
        <label>Цена до, монет<input type="number" min={0} max={1000000} placeholder="Любая цена" value={filters.max}
          onChange={event => update({ max: event.target.value })}/></label>
        <label>Оценка<select value={filters.minRating} onChange={event => update({ minRating: Number(event.target.value) })}>
          <option value={0}>Любая оценка</option><option value={4}>От 4 звёзд</option><option value={3}>От 3 звёзд</option>
        </select></label>
      </div>
    </section>
    <div className={ui.resultBar}>
      <p role="status">Найдено вещей: <strong>{products.length}</strong></p>
      {activeFilters.length > 0 && <div className={ui.activeFilters} role="group" aria-label="Активные фильтры">
        {activeFilters.map(({ label, reset }) => <button type="button" key={label} aria-label={`Убрать фильтр «${label}»`} onClick={() => update(reset)}>
          <span>{label}</span><X size={14} aria-hidden="true"/>
        </button>)}
        <button className={ui.textButton} type="button" onClick={() => update(emptyCatalogFilters)}>Сбросить всё</button>
      </div>}
    </div>
    {products.length > 0 ? <ProductGrid model={model} ids={products.map(product => product.id)} returnTo={catalogHref(filters)}/>
      : <EmptyState title="Вещи не найдены" text={activeFilters.length ? 'Измени запрос или сбрось фильтры.' : 'Здесь появятся вещи, когда их добавят в каталог.'}>
          {activeFilters.length > 0 && <button className={base.primary} type="button" onClick={() => update(emptyCatalogFilters)}>Показать все вещи</button>}
        </EmptyState>}
  </>;
}
export function SelectionCards({ model, selections, onEdit, onDelete }: {
    model: CommunityModel;
    selections: Selection[];
    onEdit?: (selection: Selection) => void;
    onDelete?: (selection: Selection) => void;
}) {
    return <div className={ui.selectionGrid}>{selections.map(selection => {
            const products = selectionProducts(model.state, selection.productIds);
            const author = model.state.profiles.find(p => p.id === selection.userId && (p.public || p.id === model.actor?.id));
            return <article key={selection.id} className={ui.selectionCard}>
      <Link className={ui.selectionArt} href={path('/collections', selection.id)}>{products.slice(0, 3).map(p => <FurniturePreview key={p.id} product={p}/>)}{!products.length && <Layers size={36}/>}</Link>
      <div className={ui.selectionCopy}><span className={ui.visibilityBadge}>{selection.public ? <Globe size={13}/> : <LockKeyhole size={13}/>}{selection.public ? 'Публичная' : 'Личная'}</span><h3><Link href={path('/collections', selection.id)}>{selection.title}</Link></h3><p>{selection.description || 'Маленькие детали, которые хочется сохранить вместе.'}</p>
        <div className={ui.selectionFooter}><small>{products.length} вещей <span>· {products.reduce((sum, p) => sum + p.price, 0)} ◈</span></small>{author ? <Link className={ui.authorLink} href={path('/profiles', author.id)}><ProfileAvatar name={author.name} src={author.avatar} size={22}/><span>{author.name}</span></Link> : <small>Пользователь</small>}</div>
        {onEdit && onDelete && selection.userId === model.actor?.id && <div className={ui.cardActions}><button className={base.quiet} type="button" onClick={() => onEdit(selection)}><Pencil size={14}/>Изменить</button><button className={base.quiet} aria-label={`Удалить подборку ${selection.title}`} type="button" disabled={model.busy} onClick={() => onDelete(selection)}><Trash2 size={15}/></button></div>}
      </div>
    </article>;
        })}</div>;
}
function Templates({ model, onChoose }: {
    model: CommunityModel;
    onChoose: (seed: {
        title: string;
        description: string;
        productIds: string[];
    }) => void;
}) {
    return <section className={ui.templateSection} id="selection-templates"><div className={ui.sectionTitle}><h2>Готовые шаблоны</h2><p>Возьми готовый набор вещей и измени его под свою комнату.</p></div><div className={ui.templateGrid}>{selectionTemplates(model.state.products).map(template => <article className={ui.templateCard} key={template.title}><div className={ui.templateArt}>{selectionProducts(model.state, template.productIds).map(p => <FurniturePreview key={p.id} product={p}/>)}</div><h3>{template.title}</h3><p>{template.description}</p>{model.actor ? <button className={base.quiet} type="button" onClick={() => onChoose(template)}><Plus size={15}/>Взять за основу</button> : <Link className={base.quiet} href={{ pathname: '/login', query: { next: '/community' } }}>Войти и создать</Link>}</article>)}</div></section>;
}
function ProfileVisibility({ model }: { model: CommunityModel }) {
  const actor = model.actor;
  if (!actor) return null;
  const visible = model.state.profiles.some(p => p.id === actor.id && p.public);
  return <button type="button" role="switch" aria-checked={visible} disabled={model.busy}
    aria-label="Показывать мой профиль" aria-describedby="profile-visibility-hint" className={ui.visibilitySwitch}
    onClick={() => void model.act({ type: 'profileVisibility', public: !visible })}>
    <span className={ui.switchTrack} aria-hidden="true" />
    <span><strong>Показывать мой профиль</strong>
      <small id="profile-visibility-hint">{visible ? 'Ты в списке участников. Твою комнату можно посетить.' : 'Профиль скрыт. Включи, чтобы другие могли найти тебя и зайти в комнату.'}</small>
    </span>
  </button>;
}
export function CommunityPage({ model }: { model: CommunityModel }) {
  const [tab, setTab] = useState<'selections' | 'people'>('people');
  const [query, setQuery] = useState('');
  const [created, setCreated] = useState<Selection>();
  const [seed, setSeed] = useState<{ title?: string; description?: string; productIds?: string[] } | null>(null);
  const needle = query.trim().toLocaleLowerCase('ru');
  const publicSelections = model.state.selections.filter(selection => selection.public);
  const [directory,setDirectory]=useState<{owner:string;label:string}[]>([]);
  useEffect(()=>{let live=true;const read=()=>void discoverInterests().then(d=>{if(live)setDirectory(d);}).catch(()=>{if(live)setDirectory([]);});read();window.addEventListener(shelfChanged,read);window.addEventListener('focus',read);window.addEventListener('storage',read);return()=>{live=false;window.removeEventListener(shelfChanged,read);window.removeEventListener('focus',read);window.removeEventListener('storage',read);};},[]);
  const publicProfiles = model.state.profiles.filter(profile => profile.public);
  const selections = publicSelections.filter(selection => `${selection.title} ${selection.description}`.toLocaleLowerCase('ru').includes(needle));
  const profiles = publicProfiles.filter(profile => `${profile.name} ${profile.bio} ${directory.filter(e=>e.owner===profile.id).map(e=>e.label).join(" ")}`.toLocaleLowerCase('ru').includes(needle));
  const viewingPeople = tab === 'people';
  if (needle) {
    const rank = (name: string) => {
      const value = name.toLocaleLowerCase('ru');
      return value === needle ? 0 : value.startsWith(needle) ? 1 : value.includes(needle) ? 2 : 3;
    };
    profiles.sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name, 'ru'));
  }
  const hasEntries = (viewingPeople ? publicProfiles : publicSelections).length > 0;

  function changeTab(next: typeof tab) {
    if (tab !== next) {
      setTab(next);
      setQuery('');
    }
  }

  return <div className={ui.communityPage}>
    <section className={ui.communityCover}>
      <div className={ui.communityIntro}><span className={ui.communityEyebrow}>ЛЮДИ И ВДОХНОВЕНИЕ</span><h1>Маленькие миры.<br/>Общие интересы.</h1><p>Знакомься, заглядывай в комнаты и сохраняй то, что вдохновляет.</p>
      {model.actor ? <div className={ui.heroActions}>
        <Link className={base.quiet} href={path('/profiles', model.actor.id)}><Layers size={16} aria-hidden="true"/>Мои подборки</Link>
        <button className={base.primary} type="button" onClick={() => setSeed({})}><Plus size={17} aria-hidden="true"/>Создать подборку</button>
      </div> : <Link className={base.primary} href={{ pathname: '/login', query: { next: '/community' } }}>Войти и создать подборку</Link>}
      </div>
      <aside className={ui.communitySummary} aria-label="Сообщество в цифрах">
        <div className={ui.summaryAvatars}>{publicProfiles.slice(0,4).map(profile=><ProfileAvatar key={profile.id} name={profile.name} src={profile.avatar} size={42}/>)}</div>
        <h2>У каждого — своя история</h2><p>Комнаты, находки и люди, с которыми есть что обсудить.</p>
        <div className={ui.communityNumbers}><span><strong>{publicProfiles.length}</strong>открытых профилей</span><span><strong>{publicSelections.length}</strong>подборок участников</span></div>
      </aside>
    </section>
    <div className={ui.communityToolbar}>
      <div className={ui.tabs} role="group" aria-label="Раздел сообщества">
        <button type="button" aria-pressed={!viewingPeople} onClick={() => changeTab('selections')}>
          <Layers size={17} aria-hidden="true"/>Подборки <span>{publicSelections.length}</span>
        </button>
        <button type="button" aria-pressed={viewingPeople} onClick={() => changeTab('people')}>
          <Users size={17} aria-hidden="true"/>Участники <span>{publicProfiles.length}</span>
        </button>
      </div>
      {hasEntries && <label className={ui.search}><Search size={18} aria-hidden="true"/>
        <span className={base.srOnly}>{viewingPeople ? 'Поиск участников' : 'Поиск публичных подборок'}</span>
        <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={viewingPeople ? 'Имя или интерес…' : 'Найти подборку…'}/>
      </label>}
    </div>
    {created && <div className={ui.success} role="status"><Check size={17} aria-hidden="true"/>
      <span>{created.public ? 'Подборка опубликована.' : 'Подборка сохранена в «Моих подборках».'}</span>
      <Link href={path('/collections', created.id)}>Открыть подборку</Link>
    </div>}
    <section className={ui.contentSection} aria-label={viewingPeople ? 'Участники' : 'Подборки участников'}>
      <div className={ui.directoryTitle}>
        <div><h2>{viewingPeople?'Найди своих людей':'Находки участников'} <span>{viewingPeople?profiles.length:selections.length}</span></h2><p>{viewingPeople?'Заходи в гости и знакомься через интересы.':'Личные коллекции мебели и деталей для вдохновения.'}</p></div>
        {viewingPeople && <ProfileVisibility model={model} />}
      </div>
      {viewingPeople ? profiles.length > 0 ? <div className={ui.peopleGrid}>
        {profiles.map(profile => <Link href={path('/profiles', profile.id)} key={profile.id} className={ui.personCard}>
          <ProfileAvatar name={profile.name} src={profile.avatar} size={56}/>
          <div><h3>{profile.name}</h3><small>{profile.username?`@${profile.username}`:profile.location||'Участник TinyMe'}</small><p>{profile.bio||'Здесь начинается маленький мир. Загляни в комнату и познакомься поближе.'}</p>
            <span className={ui.personFooter}><span><Layers size={13}/>{publicSelections.filter(selection => selection.userId === profile.id).length} подборок</span><span>В гости <ArrowUpRight size={14}/></span></span>
          </div>
        </Link>)}
      </div> : <EmptyState title={needle ? 'Участники не найдены' : 'Публичных профилей пока нет'}
        text={needle ? 'Попробуй ввести другое имя.' : 'Участники появятся здесь после того, как откроют свои профили.'}>
        {model.actor && !needle && <Link className={base.quiet} href={path('/profiles', model.actor.id)}>Мой профиль</Link>}
      </EmptyState>
      : selections.length > 0 ? <SelectionCards model={model} selections={selections}/>
      : <div className={ui.communityEmpty}>
        <Layers size={22} aria-hidden="true"/>
        <div><h2>{needle ? 'Подборки не найдены' : 'Публичных подборок пока нет'}</h2>
          <p>{needle ? 'Попробуй другое название.' : 'Можно начать с одного из готовых наборов вещей ниже.'}</p></div>
        {needle && <button type="button" className={base.quiet} onClick={() => setQuery('')}>Очистить поиск</button>}
      </div>}
    </section>
    {!viewingPeople && <Templates model={model} onChoose={setSeed}/>}
    {seed && model.actor && <SelectionEditor model={model} seed={seed} onSaved={setCreated} onClose={() => setSeed(null)}/>}
  </div>;
}
export { default as ProfilePage } from './social-profile';
export function SelectionPage({ model, id }: {
    model: CommunityModel;
    id: string;
}) {
    const selection = model.state.selections.find(s => s.id === id && (s.public || s.userId === model.actor?.id));
    const [editing, setEditing] = useState(false), [notice, setNotice] = useState('');
    if (!selection)
        return <EmptyState title="Подборка недоступна" text="Она могла быть удалена или скрыта автором."><Link className={base.primary} href="/community">В сообщество</Link></EmptyState>;
    const own = model.actor?.id === selection.userId;
    const products = selectionProducts(model.state, selection.productIds);
    return <><Link className={base.back} href={own ? path('/profiles', selection.userId) : '/community'}>{own ? 'Мои подборки' : 'Сообщество'}</Link>
    <section className={ui.hero}><div><span className={ui.visibilityBadge}>{selection.public ? <Globe size={14}/> : <LockKeyhole size={14}/>}{selection.public ? 'Публичная подборка' : 'Личная подборка'}</span><h1>{selection.title}</h1><p>{selection.description}</p><span className={ui.collectionTotal}>{products.length} вещей · {products.reduce((sum, p) => sum + p.price, 0)} ◈ <small>по ценам каталога</small></span></div>
      <div className={ui.profileButtons}>{own ? <button className={base.primary} onClick={() => setEditing(true)}><Pencil size={16}/>Редактировать подборку</button> : model.actor && <button className={base.primary} disabled={model.busy} onClick={() => {
                const copy = selectionCopy(selection, model.actor!.id, browserId(), model.state);
                void model.act({ type: 'selection', selection: copy }).then(ok => { if (ok)
                    setNotice(copy.id); });
            }}><Copy size={16}/>Скопировать к себе</button>}
      {selection.public && <button className={base.quiet} onClick={() => { void navigator.clipboard?.writeText(window.location.href).then(() => setNotice('shared')).catch(() => setNotice('clipboard-unavailable')); if (!navigator.clipboard)
        setNotice('clipboard-unavailable'); }}><Copy size={16}/>Скопировать ссылку</button>}</div>
    </section>{notice && <p className={ui.success} role="status">{notice === 'shared' ? <><Check size={16}/>Ссылка скопирована</> : notice === 'clipboard-unavailable' ? 'Скопируй адрес из строки браузера.' : <>Личная копия создана. <Link href={path('/collections', notice)}>Открыть подборку</Link></>}</p>}
    <ProductGrid model={model} ids={products.map(p => p.id)}/>{!products.length && <EmptyState title="Здесь будут твои находки" text="Добавь вещи в редакторе подборки или выбери их в каталоге.">{own && <button className={base.primary} onClick={() => setEditing(true)}>Добавить вещи</button>}</EmptyState>}
    {editing && own && <SelectionEditor model={model} existing={selection} onClose={() => setEditing(false)}/>}
  </>;
}
