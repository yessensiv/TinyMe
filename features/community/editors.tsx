'use client';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Check, Layers, LockKeyhole, Plus, Search, X, Globe } from 'lucide-react';
import FurniturePreview from '@/components/FurniturePreview';
import { browserId } from '@/lib/browser-id';
import type { useCommunity } from '@/lib/use-community';
import type { Selection } from '@/domain/community';
import { filterProducts } from '@/domain/community';
import { selectionProducts } from '@/domain/community-discovery';
import base from './community.module.css';
import ui from './workspace.module.css';
export type CommunityModel = ReturnType<typeof useCommunity>;
export function EditorPanel({ title, subtitle, dirty = false, busy, flow = false, onClose, children }: {
    title: string;
    subtitle?: string;
    dirty?: boolean;
    busy: boolean;
    flow?: boolean;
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
    return <dialog ref={ref} className={ui.panel} data-flow={flow || undefined} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); close(); }}>
    <header className={ui.panelHeader}><div><h2 id={titleId}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
      <button type="button" className={base.quiet} aria-label="Закрыть редактор" disabled={busy} onClick={close}><X size={20}/></button></header>
    {children}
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
  const [initial] = useState(() => ({
    title: existing?.title ?? seed?.title ?? '',
    description: existing?.description ?? seed?.description ?? '',
    public: existing?.public ?? false,
    productIds: existing?.productIds ?? seed?.productIds ?? [],
  }));
  const [step, setStep] = useState<'items' | 'details'>(existing ? 'details' : 'items');
  const [title, setTitle] = useState(initial.title);
  const [description, setDescription] = useState(initial.description);
  const [visible, setVisible] = useState(initial.public);
  const [selected, setSelected] = useState(initial.productIds);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [selectedOnly, setSelectedOnly] = useState(false);
  const stepTitle = useRef<HTMLHeadingElement>(null);
  const scrollArea = useRef<HTMLDivElement>(null);
  const formId = useId();
  const products = selectionProducts(model.state, selected);
  const productIds = new Set(products.map(product => product.id));
  const limitReached = products.length >= 100;
  const choices = selectedOnly ? products : filterProducts(model.state, { query, category });
  const categories = [...new Set(model.state.products.filter(product => !product.archived).map(product => product.category))];
  const dirty = title !== initial.title || description !== initial.description || visible !== initial.public || selected !== initial.productIds;

  useEffect(() => {
    scrollArea.current?.scrollTo(0, 0);
    stepTitle.current?.focus({ preventScroll: true });
  }, [step]);

  return <EditorPanel title={existing ? 'Редактировать подборку' : 'Новая подборка'} dirty={dirty} busy={model.busy} flow onClose={onClose}>
    <nav className={ui.editorSteps} aria-label="Шаги создания подборки">
      <button type="button" aria-current={step === 'items' ? 'step' : undefined} disabled={model.busy} onClick={() => setStep('items')}>
        <span aria-hidden="true">1</span> Вещи
      </button>
      <button type="button" aria-current={step === 'details' ? 'step' : undefined} disabled={model.busy} onClick={() => setStep('details')}>
        <span aria-hidden="true">2</span> Название и доступ
      </button>
    </nav>
    <div className={`${ui.editorForm} ${ui.flowBody}`} ref={scrollArea}>
      {step === 'items' ? <>
        <h3 ref={stepTitle} tabIndex={-1}>Выбери вещи</h3>
        <p className={ui.stepIntro}>Нажми на вещь, чтобы добавить её в подборку. Личную подборку можно заполнить позже.</p>
        <div className={ui.pickerTools}>
          {!selectedOnly && <>
            <label className={ui.search}><Search size={18} aria-hidden="true"/><span className={base.srOnly}>Поиск вещей для подборки</span>
              <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Найти вещь…"/>
            </label>
            <select aria-label="Категория вещей для подборки" value={category} onChange={event => setCategory(event.target.value)}>
              <option value="">Все категории</option>{categories.map(value => <option key={value}>{value}</option>)}
            </select>
          </>}
          <button type="button" className={base.quiet} aria-pressed={selectedOnly} onClick={() => setSelectedOnly(value => !value)}>
            Только выбранные
          </button>
        </div>
        {choices.length > 0 ? <div className={ui.picker}>
          {choices.map(product => {
            const checked = productIds.has(product.id);
            return <button type="button" key={product.id} className={ui.pickCard} aria-pressed={checked}
              aria-label={product.name} disabled={!checked && limitReached} onClick={() => setSelected(ids => checked
                ? ids.filter(id => id !== product.id) : [...ids, product.id])}>
              <span className={ui.pickMark} aria-hidden="true">{checked ? <Check size={15}/> : <Plus size={15}/>}</span>
              <FurniturePreview product={product}/><span>{product.name}</span>
            </button>;
          })}
        </div> : <div className={ui.pickerEmpty}>
          <p>{selectedOnly ? 'Пока ничего не выбрано.' : 'Таких вещей не нашлось.'}</p>
          <button type="button" className={base.quiet} onClick={() => {
            if (selectedOnly) setSelectedOnly(false);
            else { setQuery(''); setCategory(''); }
          }}>{selectedOnly ? 'Показать все вещи' : 'Очистить поиск и категорию'}</button>
        </div>}
      </> : <form id={formId} onSubmit={async event => {
        event.preventDefault();
        if (!model.actor || !title.trim()) return;
        const selection: Selection = {
          id: existing?.id ?? browserId(), userId: model.actor.id,
          title: title.trim(), description, public: visible, productIds: [...productIds],
        };
        if (await model.act({ type: 'selection', selection })) {
          onSaved?.(selection);
          onClose();
        }
      }}>
        <h3 ref={stepTitle} tabIndex={-1}>Название и доступ</h3>
        <fieldset className={ui.detailFields} disabled={model.busy}>
          <label>Название<input required maxLength={100} value={title} onChange={event => setTitle(event.target.value)} placeholder="Например, рабочий уголок"/></label>
          <label><span>Описание <small>· необязательно</small></span>
            <textarea rows={3} maxLength={1000} value={description} onChange={event => setDescription(event.target.value)} placeholder="Что объединяет эти вещи?"/>
          </label>
          <fieldset className={ui.visibilityOptions}>
            <legend>Кто увидит подборку</legend>
            <label className={ui.visibilityOption}><input type="radio" name="selection-visibility" checked={!visible} onChange={() => setVisible(false)}/>
              <LockKeyhole size={18} aria-hidden="true"/><span><strong>Только я</strong><small>Подборка появится в разделе «Мои подборки».</small></span>
            </label>
            <label className={ui.visibilityOption}><input type="radio" name="selection-visibility" checked={visible} onChange={() => setVisible(true)}/>
              <Globe size={18} aria-hidden="true"/><span><strong>Все</strong><small>{model.cloud ? 'Подборка появится в сообществе.' : 'Подборку увидят пользователи этого браузера.'}</small></span>
            </label>
          </fieldset>
          {model.error && <p role="alert" className={base.error}>{model.error}</p>}
        </fieldset>
      </form>}
    </div>
    <footer className={ui.flowFooter}>
      <div role="status" className={ui.flowSummary}>
        <strong>Выбрано вещей: {products.length}</strong>
        {limitReached && <small>Достигнут лимит в 100 вещей</small>}
        {step === 'details' && products.length > 0 && <small>В магазине: {products.reduce((sum, product) => sum + product.price, 0)} монет</small>}
      </div>
      <div className={ui.flowActions}>
        {step === 'items' ? <button type="button" className={base.primary} onClick={() => setStep('details')}>
          Далее <ArrowRight size={16} aria-hidden="true"/>
        </button> : <>
          <button type="button" className={base.quiet} disabled={model.busy} onClick={() => setStep('items')}><ArrowLeft size={16} aria-hidden="true"/>Назад</button>
          <button type="submit" form={formId} className={base.primary} disabled={model.busy || !title.trim()}>
            {model.busy ? 'Сохраняем…' : visible && !existing?.public ? 'Опубликовать' : 'Сохранить'}
          </button>
        </>}
      </div>
    </footer>
  </EditorPanel>;
}
export function AddToSelection({ model, productId }: {
    model: CommunityModel;
    productId: string;
}) {
    const [open, setOpen] = useState(false), [create, setCreate] = useState(false), [notice, setNotice] = useState('');
    const lists = model.state.selections.filter(s => s.userId === model.actor?.id);
    const productName = model.state.products.find(product => product.id === productId)?.name;
    if (!model.actor)
        return <Link className={`${base.quiet} ${ui.addButton}`} href={{ pathname: '/login', query: { next: `/catalog/${encodeURIComponent(productId)}` } }}><Plus size={15}/>В подборку</Link>;
    return <><button type="button" className={`${base.quiet} ${ui.addButton}`} onClick={() => {
      setNotice(''); setCreate(lists.length === 0); setOpen(true);
    }}><Plus size={15}/>В подборку</button>
    {open && !create && <EditorPanel title="Выбери подборку" subtitle={productName} busy={model.busy} onClose={() => setOpen(false)}>
      <div className={ui.editorForm}><div className={ui.listChoices}>{lists.map(list => {
                const added = list.productIds.includes(productId), full = list.productIds.length >= 100;
                return <button type="button" key={list.id} className={base.quiet} disabled={model.busy || added || full} onClick={() => void model.act({ type: 'selection', selection: { ...list, productIds: [...selectionProducts(model.state, list.productIds).map(p => p.id), productId] } }).then(ok => { if (ok)
                    setNotice(`Добавлено в «${list.title}»`); })}>
          <Layers size={18}/><span>{list.title}<small>{added ? 'Уже добавлено' : full ? 'Достигнут лимит 100 вещей' : `${list.productIds.length} вещей`}</small></span>{added ? <Check size={18}/> : <Plus size={18}/>}</button>;
            })}</div>
        <button type="button" className={base.quiet} disabled={model.busy} onClick={() => setCreate(true)}><Plus size={16}/>Создать новую подборку</button>
        {notice && <p role="status" className={ui.success}>{notice}</p>}{model.error && <p role="alert" className={base.error}>{model.error}</p>}
      </div>
    </EditorPanel>}
    {open && create && <SelectionEditor model={model} seed={{ productIds: [productId] }} onSaved={selection => setNotice(`Вещь сохранена в «${selection.title}»`)} onClose={() => { setCreate(false); setOpen(false); }}/>}
    {!open && notice && <small role="status" className={ui.hint}>{notice}</small>}</>;
}
