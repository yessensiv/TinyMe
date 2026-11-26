'use client';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Check, Layers, LockKeyhole, Plus, Search, Trash2, X, Globe } from 'lucide-react';
import FurniturePreview from '@/components/FurniturePreview';
import { browserId } from '@/lib/browser-id';
import type { useCommunity } from '@/lib/use-community';
import type { Selection } from '@/domain/community';
import { filterProducts } from '@/domain/community';
import { selectionProducts } from '@/domain/community-discovery';
import base from './community.module.css';
import ui from './workspace.module.css';
export type CommunityModel = ReturnType<typeof useCommunity>;
export function EditorPanel({ title, subtitle, dirty = false, busy, onClose, children }: {
    title: string;
    subtitle?: string;
    dirty?: boolean;
    busy: boolean;
    onClose: () => void;
    children: ReactNode;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    const titleId = useId();
    useEffect(() => {
        const dialog = ref.current!;
        const active = document.activeElement as HTMLElement | null;
        const overflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        dialog.showModal();
        return () => { dialog.close(); document.body.style.overflow = overflow; if (active?.isConnected)
            active.focus(); };
    }, []);
    useEffect(() => {
        if (!dirty)
            return;
        const prevent = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
        window.addEventListener('beforeunload', prevent);
        return () => window.removeEventListener('beforeunload', prevent);
    }, [dirty]);
    function close() { if (!busy && (!dirty || window.confirm('Закрыть без сохранения изменений?')))
        onClose(); }
    return <dialog ref={ref} className={ui.panel} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); close(); }}>
    <header className={ui.panelHeader}><div><h2 id={titleId}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
      <button type="button" className={base.quiet} aria-label="Закрыть редактор" disabled={busy} onClick={close}><X size={20}/></button></header>
    {children}
    <button type="button" className={ui.panelCancel} disabled={busy} onClick={close}>Закрыть{dirty ? ' без сохранения' : ''}</button>
  </dialog>;
}
export function ProfileEditor({ model, onClose }: {
    model: CommunityModel;
    onClose: () => void;
}) {
    const [initial] = useState(() => model.state.profiles.find(p => p.id === model.actor?.id) ?? {
        name: model.actor?.name ?? '', bio: '', public: false,
    });
    const [name, setName] = useState(initial.name), [bio, setBio] = useState(initial.bio), [visible, setVisible] = useState(initial.public);
    const dirty = name !== initial.name || bio !== initial.bio || visible !== initial.public;
    return <EditorPanel title="Редактировать профиль" subtitle="Расскажи немного о себе и выбери, кто увидит профиль." dirty={dirty} busy={model.busy} onClose={onClose}>
    <form className={ui.editorForm} onSubmit={event => { event.preventDefault(); void model.act({ type: 'profile', name, bio, public: visible }).then(ok => { if (ok)
        onClose(); }); }}>
      <fieldset disabled={model.busy}>
        <label>Имя<input required minLength={2} maxLength={50} value={name} onChange={e => setName(e.target.value)} autoComplete="nickname"/></label>
        <label>О себе<textarea maxLength={500} rows={4} placeholder="Что делает твою комнату уютной?" value={bio} onChange={e => setBio(e.target.value)}/><small>{bio.length} / 500</small></label>
        <label className={ui.visibility}><input type="checkbox" checked={visible} onChange={e => setVisible(e.target.checked)}/>
          <span><strong>Показывать в сообществе</strong><small>{visible ? 'Имя, описание, публичные подборки и отзывы доступны другим.' : 'Профиль скрыт. Публичные подборки и отзывы остаются доступными отдельно.'}</small></span></label>
        <p className={ui.hint}><LockKeyhole size={16}/>Email и пароль не публикуются.</p>
        {model.error && <p role="alert" className={base.error}>{model.error}</p>}
        <footer className={ui.formFooter}><span>{dirty ? 'Есть несохранённые изменения' : 'Все изменения сохранены'}</span><button className={base.primary}>{model.busy ? 'Сохраняем…' : 'Сохранить профиль'}</button></footer>
      </fieldset>
    </form>
  </EditorPanel>;
}
export function SelectionEditor({ model, existing, seed, onClose, onSaved }: {
    model: CommunityModel;
    existing?: Selection;
    seed?: {
        title?: string;
        description?: string;
        productIds?: string[];
    };
    onClose: () => void;
    onSaved?: (selection: Selection) => void;
}) {
    const [initial] = useState(() => ({ title: existing?.title ?? seed?.title ?? '', description: existing?.description ?? seed?.description ?? '',
        public: existing?.public ?? false, productIds: existing?.productIds ?? seed?.productIds ?? [] }));
    const [title, setTitle] = useState(initial.title), [description, setDescription] = useState(initial.description);
    const [visible, setVisible] = useState(initial.public), [selected, setSelected] = useState(initial.productIds);
    const [query, setQuery] = useState(''), [category, setCategory] = useState('');
    const products = selectionProducts(model.state, selected);
    const dirty = title !== initial.title || description !== initial.description || visible !== initial.public || JSON.stringify(selected) !== JSON.stringify(initial.productIds);
    const categories = [...new Set(model.state.products.filter(p => !p.archived).map(p => p.category))];
    return <EditorPanel title={existing ? 'Редактировать подборку' : 'Новая подборка'} subtitle="Выбери вещи, дай подборке имя и сохрани свою идею." dirty={dirty} busy={model.busy} onClose={onClose}>
    <form className={ui.editorForm} onSubmit={event => {
            event.preventDefault();
            if (!model.actor)
                return;
            const selection: Selection = { id: existing?.id ?? browserId(), userId: model.actor.id, title, description, public: visible, productIds: products.map(p => p.id) };
            void model.act({ type: 'selection', selection }).then(ok => { if (ok) {
                onSaved?.(selection);
                onClose();
            } });
        }}><fieldset disabled={model.busy}>
      <label>Название<input required maxLength={100} value={title} onChange={e => setTitle(e.target.value)} placeholder="Например, мой рабочий уголок"/></label>
      <label>Описание<textarea rows={2} maxLength={1000} value={description} onChange={e => setDescription(e.target.value)} placeholder="Что объединяет эти вещи?"/><small>{description.length} / 1000</small></label>
      <section className={ui.picked}><div className={base.between}><h3>Выбрано · {products.length} / 100</h3><strong>{products.reduce((sum, p) => sum + p.price, 0)} ◈</strong></div>
        <p className={ui.hint}>Стоимость вещей в каталоге. Сохранение подборки не списывает монеты.</p>
        {products.length ? <div className={ui.pickedList}>{products.map(p => <div key={p.id}><FurniturePreview product={p}/><span>{p.name}</span><button type="button" className={base.quiet} aria-label={`Убрать ${p.name}`} onClick={() => setSelected(ids => ids.filter(id => id !== p.id))}><Trash2 size={15}/></button></div>)}</div> : <p className={ui.hint}>Выбери вещи ниже. Личную подборку можно сохранить пустой.</p>}
      </section>
      <label className={ui.search}><Search size={18}/><span className={base.srOnly}>Поиск вещей для подборки</span><input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Найти вещь…"/></label>
      <label>Категория<select value={category} onChange={e => setCategory(e.target.value)}><option value="">Все категории</option>{categories.map(c => <option key={c}>{c}</option>)}</select></label>
      <div className={ui.picker}>{filterProducts(model.state, { query, category }).map(p => {
            const checked = products.some(product => product.id === p.id);
            return <label key={p.id} className={ui.pickCard} data-selected={checked}><FurniturePreview product={p}/><span>{p.name}<small>{p.price} ◈</small></span>
          <input type="checkbox" aria-label={`Выбрать ${p.name}`} checked={checked} disabled={!checked && products.length >= 100} onChange={e => setSelected(ids => e.target.checked ? [...new Set([...ids, p.id])] : ids.filter(id => id !== p.id))}/></label>;
        })}</div>
      {!filterProducts(model.state, { query, category }).length && <p role="status" className={ui.hint}>Ничего не найдено. Попробуй другое название или категорию.</p>}
      <label className={ui.visibility}><input type="checkbox" checked={visible} onChange={e => setVisible(e.target.checked)}/><span><strong>Опубликовать в сообществе</strong><small>{visible ? 'Подборку увидят другие пользователи.' : 'Только для тебя. Можно опубликовать позже.'}</small></span></label>
      {!model.cloud && visible && <p className={ui.hint}>В локальном режиме публикация доступна аккаунтам этого браузера.</p>}
      {model.error && <p role="alert" className={base.error}>{model.error}</p>}
      <footer className={ui.formFooter}><span>{visible ? <><Globe size={15}/>Публичная подборка</> : <><LockKeyhole size={15}/>Личная подборка</>}</span><button className={base.primary}>{model.busy ? 'Сохраняем…' : 'Сохранить подборку'}</button></footer>
    </fieldset></form>
  </EditorPanel>;
}
export function AddToSelection({ model, productId }: {
    model: CommunityModel;
    productId: string;
}) {
    const [open, setOpen] = useState(false), [create, setCreate] = useState(false), [notice, setNotice] = useState('');
    const lists = model.state.selections.filter(s => s.userId === model.actor?.id);
    if (!model.actor)
        return <Link className={`${base.quiet} ${ui.addButton}`} href={{ pathname: '/login', query: { next: `/catalog/${encodeURIComponent(productId)}` } }}><Plus size={15}/>В подборку</Link>;
    return <><button type="button" className={`${base.quiet} ${ui.addButton}`} onClick={() => { setNotice(''); setOpen(true); }}><Plus size={15}/>В подборку</button>
    {open && !create && <EditorPanel title="Добавить в подборку" subtitle="Сохрани вещь в существующую подборку или создай новую." busy={model.busy} onClose={() => setOpen(false)}>
      <div className={ui.editorForm}><div className={ui.listChoices}>{lists.map(list => {
                const added = list.productIds.includes(productId), full = list.productIds.length >= 100;
                return <button type="button" key={list.id} className={base.quiet} disabled={model.busy || added || full} onClick={() => void model.act({ type: 'selection', selection: { ...list, productIds: [...selectionProducts(model.state, list.productIds).map(p => p.id), productId] } }).then(ok => { if (ok)
                    setNotice(`Добавлено в «${list.title}»`); })}>
          <Layers size={18}/><span>{list.title}<small>{added ? 'Уже добавлено' : full ? 'Достигнут лимит 100 вещей' : `${list.productIds.length} вещей`}</small></span>{added ? <Check size={18}/> : <Plus size={18}/>}</button>;
            })}</div>{!lists.length && <p className={ui.hint}>У тебя пока нет подборок. Создай первую с этой вещью.</p>}
        <button type="button" className={base.primary} disabled={model.busy} onClick={() => setCreate(true)}><Plus size={16}/>Создать подборку</button>
        {notice && <p role="status" className={ui.success}>{notice}</p>}{model.error && <p role="alert" className={base.error}>{model.error}</p>}
      </div>
    </EditorPanel>}
    {open && create && <SelectionEditor model={model} seed={{ productIds: [productId] }} onSaved={selection => setNotice(`Вещь сохранена в «${selection.title}»`)} onClose={() => { setCreate(false); setOpen(false); }}/>}
    {!open && notice && <small role="status" className={ui.hint}>{notice}</small>}</>;
}
