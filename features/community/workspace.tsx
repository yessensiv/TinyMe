'use client';
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import Link from 'next/link';
import { Check, Copy, Eye, Globe, Layers, LockKeyhole, MessageCircle, Pencil, Plus, Search, SlidersHorizontal, Star, Trash2, Users } from 'lucide-react';
import FurniturePreview from '@/components/FurniturePreview';
import SignOutButton from '@/components/SignOutButton';
import { browserId } from '@/lib/browser-id';
import { filterProducts, ratingFor, type Review, type Selection } from '@/domain/community';
import { catalogHref, emptyCatalogFilters, productFilters, readCatalogFilters, selectionCopy, selectionProducts, selectionTemplates, type CatalogFilters } from '@/domain/community-discovery';
import { AddToSelection, ProfileEditor, SelectionEditor, type CommunityModel } from './editors';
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
    return <div className={ui.productGrid}>{selectionProducts(model.state, ids).map(p => {
            const rating = ratingFor(model.state, p.id);
            const href = { pathname: path('/catalog', p.id), query: returnTo ? { returnTo } : undefined };
            return <article key={p.id} className={ui.productCard}>
      <Link href={href} className={ui.productArt} style={{ backgroundColor: `${p.color}20` }}><span className={ui.badge}>{p.category}</span><FurniturePreview product={p}/></Link>
      <div className={ui.productCopy}><h2><Link href={href}>{p.name}</Link></h2><p className={ui.productRating}><Star size={14}/>{rating.count ? `${rating.average.toFixed(1)} · отзывов: ${rating.count}` : 'Ещё нет отзывов'}</p>
        <div className={base.between}><small>{p.w} × {p.h} клетки{p.collectionTitle && ` · ${p.collectionTitle}`}</small><strong className={ui.price}>{p.price} ◈</strong></div>
        <AddToSelection model={model} productId={p.id}/>
      </div>
    </article>;
        })}</div>;
}
export function Catalog({ model }: {
    model: CommunityModel;
}) {
    const filters = readCatalogFilters(new URLSearchParams(useQueryString()));
    const [advanced, setAdvanced] = useState(false);
    const products = filterProducts(model.state, productFilters(filters));
    const categories = [...new Set(model.state.products.filter(p => !p.archived).map(p => p.category))];
    const collections = [...new Set(model.state.products.flatMap(p => !p.archived && p.collectionTitle ? [p.collectionTitle] : []))];
    function update(patch: Partial<CatalogFilters>) {
        window.history.replaceState(null, '', catalogHref({ ...filters, ...patch }));
        window.dispatchEvent(new Event(locationEvent));
    }
    const active = Boolean(filters.query || filters.category || filters.collection || filters.max !== '' || filters.minRating || filters.sort !== 'name');
    return <><section className={ui.hero}><div><span className={base.eyebrow}>МАЛЕНЬКИЕ ДЕТАЛИ ТВОЕГО МИРА</span><h1>Каталог вещей<span>.</span></h1><p>Найди свою следующую любимую вещь и сохрани её в подборку.</p></div><span className={ui.heroCount}><Layers size={19}/>{model.state.products.filter(p => !p.archived).length} вещей</span></section>
    <section className={ui.catalogTools} aria-label="Поиск и фильтры каталога"><div className={ui.searchRow}>
      <label className={ui.search}><Search size={20}/><span className={base.srOnly}>Поиск товаров</span><input type="search" placeholder="Название или описание вещи…" value={filters.query} maxLength={200} onChange={e => update({ query: e.target.value })}/></label>
      <button className={base.quiet} type="button" aria-expanded={advanced} aria-controls="catalog-filters" onClick={() => setAdvanced(value => !value)}><SlidersHorizontal size={17}/>Фильтры{(filters.max !== '' || filters.minRating > 0) && <span className={ui.filterDot}/>}</button>
      <label className={ui.sortLabel}><span className={base.srOnly}>Сортировка</span><select value={filters.sort} onChange={e => update({ sort: e.target.value })}><option value="name">По названию</option><option value="price-asc">Сначала дешевле</option><option value="price-desc">Сначала дороже</option><option value="rating">По оценке</option></select></label>
    </div><div className={ui.chips} aria-label="Категории"><button type="button" aria-pressed={!filters.category} onClick={() => update({ category: '' })}>Все вещи</button>{categories.map(c => <button key={c} type="button" aria-pressed={filters.category === c} onClick={() => update({ category: c })}>{c}</button>)}</div>
      {(collections.length > 0 || filters.collection) && <div className={ui.chips} aria-label="Коллекции"><button type="button" aria-pressed={!filters.collection} onClick={() => update({ collection: '' })}>Все коллекции</button>{collections.map(name => <button key={name} type="button" aria-pressed={filters.collection === name} onClick={() => update({ collection: name })}>{name}</button>)}</div>}
      {advanced && <div id="catalog-filters" className={ui.advanced}><label>Цена до, ◈<input type="number" min={0} max={1000000} placeholder="Без лимита" value={filters.max} onChange={e => update({ max: e.target.value })}/></label><label>Оценка<select value={filters.minRating} onChange={e => update({ minRating: Number(e.target.value) })}><option value={0}>Любая оценка</option><option value={4}>От 4 звёзд</option><option value={3}>От 3 звёзд</option></select></label></div>}
    </section><div className={ui.resultBar}><p role="status">Найдено вещей: <strong>{products.length}</strong>{filters.category && ` · ${filters.category}`}</p>{active && <button className={ui.textButton} type="button" onClick={() => update(emptyCatalogFilters)}>Сбросить фильтры</button>}</div>
    <ProductGrid model={model} ids={products.map(p => p.id)} returnTo={catalogHref(filters)}/>
    {!products.length && <EmptyState title="Пока ничего не нашлось" text="Попробуй другое название или убери часть фильтров."><button className={base.primary} onClick={() => update(emptyCatalogFilters)}>Показать все вещи</button></EmptyState>}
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
        <div className={base.between}><small>{products.length} вещей · {products.reduce((sum, p) => sum + p.price, 0)} ◈</small>{author ? <Link className={ui.authorLink} href={path('/profiles', author.id)}>{author.name}</Link> : <small>Пользователь</small>}</div>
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
    return <section className={ui.templateSection}><div className={ui.sectionTitle}><div><span className={base.eyebrow}>ШАБЛОНЫ ОТ TINYME</span><h2>С чего начнём?</h2><p>Готовые идеи можно изменить под себя.</p></div></div><div className={ui.templateGrid}>{selectionTemplates(model.state.products).map(template => <article className={ui.templateCard} key={template.title}><div className={ui.templateArt}>{selectionProducts(model.state, template.productIds).map(p => <FurniturePreview key={p.id} product={p}/>)}</div><h3>{template.title}</h3><p>{template.description}</p>{model.actor ? <button className={base.quiet} type="button" onClick={() => onChoose(template)}><Plus size={15}/>Взять за основу</button> : <Link className={base.quiet} href={{ pathname: '/login', query: { next: '/community' } }}>Войти и создать</Link>}</article>)}</div></section>;
}
export function CommunityPage({ model }: {
    model: CommunityModel;
}) {
    const [tab, setTab] = useState<'selections' | 'people'>('selections'), [query, setQuery] = useState('');
    const [created, setCreated] = useState('');
    const [seed, setSeed] = useState<{
        title?: string;
        description?: string;
        productIds?: string[];
    } | null>(null);
    const needle = query.trim().toLocaleLowerCase('ru');
    const selections = model.state.selections.filter(s => s.public && `${s.title} ${s.description}`.toLocaleLowerCase('ru').includes(needle));
    const profiles = model.state.profiles.filter(p => p.public && `${p.name} ${p.bio}`.toLocaleLowerCase('ru').includes(needle));
    return <><section className={ui.hero}><div><span className={base.eyebrow}>ИДЕИ, КОТОРЫМИ ХОЧЕТСЯ ДЕЛИТЬСЯ</span><h1>Сообщество<span>.</span></h1><p>Собирай маленькие находки и вдохновляйся подборками других.</p></div>{model.actor && <button className={base.primary} onClick={() => setSeed({})}><Plus size={17}/>Создать подборку</button>}</section>
    <div className={ui.communityToolbar}><div className={ui.tabs} aria-label="Раздел сообщества"><button type="button" aria-pressed={tab === 'selections'} onClick={() => setTab('selections')}><Layers size={17}/>Подборки <span>{model.state.selections.filter(s => s.public).length}</span></button><button type="button" aria-pressed={tab === 'people'} onClick={() => setTab('people')}><Users size={17}/>Люди <span>{model.state.profiles.filter(p => p.public).length}</span></button></div><label className={ui.search}><Search size={18}/><span className={base.srOnly}>Поиск в сообществе</span><input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={tab === 'people' ? 'Найти человека…' : 'Найти подборку…'}/></label></div>
    {created && <p role="status" className={ui.success}>Подборка сохранена. <Link href={path('/collections', created)}>Открыть подборку</Link></p>}
    <section className={ui.contentSection} aria-label={tab === 'selections' ? 'Публичные подборки' : 'Люди TinyMe'}>
      {tab === 'selections' ? <><SelectionCards model={model} selections={selections}/>{!selections.length && <EmptyState title={needle ? 'Подборки не найдены' : 'Первая идея может быть твоей'} text={needle ? 'Попробуй изменить поисковый запрос.' : 'Собери любимые вещи и опубликуй подборку. Или начни с готового шаблона ниже.'}>{model.actor && !needle && <button className={base.primary} onClick={() => setSeed({})}><Plus size={16}/>Создать первую подборку</button>}</EmptyState>}</> : <><div className={ui.peopleGrid}>{profiles.map(p => <Link href={path('/profiles', p.id)} key={p.id} className={ui.personCard}><span className={base.bigAvatar}>{p.name.slice(0, 1)}</span><div><h3>{p.name}</h3><p>{p.bio || 'Маленькие детали большого уюта'}</p><small>Публичных подборок: {model.state.selections.filter(s => s.public && s.userId === p.id).length}</small></div></Link>)}</div>{!profiles.length && <EmptyState title={needle ? 'Никого не нашли' : 'Знакомства начинаются с профиля'} text={needle ? 'Попробуй другое имя.' : 'Включи видимость своего профиля, чтобы появиться здесь.'}>{model.actor && <Link className={base.primary} href={path('/profiles', model.actor.id)}>Открыть мой профиль</Link>}</EmptyState>}</>}
    </section><Templates model={model} onChoose={setSeed}/>
    {seed && model.actor && <SelectionEditor model={model} seed={seed} onSaved={selection => setCreated(selection.id)} onClose={() => setSeed(null)}/>}
  </>;
}
export function ProfilePage({ model, id, renderReview }: {
    model: CommunityModel;
    id: string;
    renderReview: (review: Review, readOnly?: boolean) => ReactNode;
}) {
    const own = model.actor?.id === id;
    const profile = model.state.profiles.find(p => p.id === id && (p.public || own));
    const [tab, setTab] = useState<'selections' | 'reviews'>('selections'), [editing, setEditing] = useState(false), [preview, setPreview] = useState(false);
    const [editor, setEditor] = useState<{
        existing?: Selection;
        seed?: {
            title?: string;
            description?: string;
            productIds?: string[];
        };
    } | null>(null);
    if (!profile && !own)
        return <EmptyState title="Профиль недоступен" text="Пользователь ещё не опубликовал свой профиль."><Link className={base.primary} href="/community">В сообщество</Link></EmptyState>;
    const selections = model.state.selections.filter(s => s.userId === id && (s.public || own && !preview));
    const reviews = model.state.reviews.filter(r => r.userId === id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const name = profile?.name ?? model.actor?.name ?? 'Пользователь';
    function remove(selection: Selection) { if (window.confirm(`Удалить подборку «${selection.title}»? Вещи останутся в каталоге.`))
        void model.act({ type: 'deleteSelection', id: selection.id }); }
    return <>{own && preview && <div className={ui.previewBanner}><Eye size={18}/><span>{profile?.public ? 'Так выглядит твой публичный профиль.' : 'Профиль скрыт. Другие пользователи пока не могут его открыть.'}</span><button type="button" className={base.quiet} onClick={() => setPreview(false)}>Вернуться к управлению</button></div>}
    <section className={ui.profileHero}><span className={base.bigAvatar}>{name.slice(0, 1)}</span><div className={ui.profileInfo}><span className={base.eyebrow}>{own && !preview ? 'МОЁ МЕСТО В TINYME' : 'ПРОФИЛЬ TINYME'}</span><h1>{name}</h1><p>{profile?.bio || (own && !preview ? 'Добавь пару слов о себе — пусть профиль станет твоим.' : 'Маленькие детали большого уюта.')}</p><span className={ui.visibilityBadge}>{profile?.public ? <Globe size={14}/> : <LockKeyhole size={14}/>}{profile?.public ? 'Публичный профиль' : 'Профиль скрыт'}</span></div>
      {own && !preview && <div className={ui.profileButtons}><button className={base.primary} onClick={() => setEditing(true)}><Pencil size={16}/>Редактировать</button><button className={base.quiet} onClick={() => setPreview(true)}><Eye size={16}/>Публичный вид</button><SignOutButton className={ui.textButton}/></div>}
    </section>
    {(!preview || profile?.public) && <><div className={ui.communityToolbar}><div className={ui.tabs} aria-label="Содержимое профиля"><button type="button" aria-pressed={tab === 'selections'} onClick={() => setTab('selections')}><Layers size={17}/>Подборки <span>{selections.length}</span></button><button type="button" aria-pressed={tab === 'reviews'} onClick={() => setTab('reviews')}><MessageCircle size={17}/>Отзывы <span>{reviews.length}</span></button></div>{own && !preview && <button className={base.primary} onClick={() => setEditor({})}><Plus size={16}/>Новая подборка</button>}</div>
      <section className={ui.contentSection}>{tab === 'selections' ? <><SelectionCards model={model} selections={selections} onEdit={own && !preview ? existing => setEditor({ existing }) : undefined} onDelete={own && !preview ? remove : undefined}/>{!selections.length && <EmptyState title={own && !preview ? 'Сохрани свою первую идею' : 'Публичных подборок пока нет'} text={own && !preview ? 'Собери вещи для будущей комнаты или начни с готового шаблона.' : 'Здесь появятся подборки, которыми автор захочет поделиться.'}>{own && !preview && <><button className={base.primary} onClick={() => setEditor({})}><Plus size={16}/>Создать подборку</button><Link className={base.quiet} href="/catalog">Выбрать вещи</Link></>}</EmptyState>}</> : <>{reviews.map(r => <div key={r.id}>{renderReview(r, preview)}</div>)}{!reviews.length && <EmptyState title="Отзывов пока нет" text={own && !preview ? 'Расскажи о любимой вещи — твой опыт поможет другим.' : 'Здесь появятся впечатления автора о вещах.'}><Link className={base.primary} href="/catalog">Посмотреть каталог</Link></EmptyState>}</>}</section>
      {own && !preview && tab === 'selections' && !selections.length && <Templates model={model} onChoose={seed => setEditor({ seed })}/>}</>}
    {editing && own && <ProfileEditor model={model} onClose={() => setEditing(false)}/>}
    {editor && own && <SelectionEditor model={model} existing={editor.existing} seed={editor.seed} onClose={() => setEditor(null)}/>}
  </>;
}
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
