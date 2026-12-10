'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowDownLeft, ArrowUpRight, EyeOff, Search } from 'lucide-react';
import { communityClient } from '@/lib/community-client';
import { Drawer } from './studio-ui';
import css from './studio-operations.module.css';

const pageSize = 25;
const filters = {
  publications: [['interest','Увлечения на полках'],['selection','Подборки участников']],
  profiles: [['profile','Открытые профили']],
  reviews: [['review','Отзывы о товарах']],
  comments: [['interestComment','На полках участников'],['reviewComment','Под отзывами']],
  wallet: [['all','Все операции'],['credit','Начисления'],['debit','Списания']],
} as const;
type Section = keyof typeof filters;
type Publication = { id: string; owner_id: string; author: string; title: string; excerpt: string | null; product?: string; entry_id?: string };
type Operation = { id: string; owner_id: string; author: string; delta: number; balance_after: number; created_at: string };
type Result = { items: (Publication | Operation)[]; next: boolean };
const moment = new Intl.DateTimeFormat('ru', { dateStyle: 'short', timeStyle: 'short' });

export function StudioOperations({ section }: { section: Section }) {
  const publications = section !== 'wallet';
  const [filter, setFilter] = useState<string>(filters[section][0][0]);
  const remove = section === 'reviews' || section === 'comments';
  const action = remove ? 'Удалить' : section === 'profiles' ? 'Скрыть профиль' : 'Снять с показа';
  const [input, setInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [revision, refresh] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; result?: Result; error?: string }>();
  const [selected, setSelected] = useState<Publication>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const key = JSON.stringify([section,filter,search,page,revision]);
  const current = loaded?.key === key ? loaded : undefined;
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function load() {
      try {
        if (!communityClient) throw Error();
        const args = { p_search: search, p_offset: page * pageSize };
        const request = publications
          ? communityClient.rpc(section === 'publications' ? 'studio_publications' : 'studio_public_content', { ...args, p_kind: filter })
          : communityClient.rpc('studio_wallet_activity', { ...args, p_direction: filter });
        const { data, error } = await request.abortSignal(controller.signal);
        if (error) throw error;
        const rows: (Publication | Operation)[] = data ?? [];
        if (active) setLoaded({ key, result: { items: rows.slice(0,pageSize), next: rows.length > pageSize } });
      } catch {
        if (active) setLoaded({ key, error: 'Не удалось загрузить данные. Проверь подключение и доступ к разделу.' });
      }
    }
    void load();
    return () => { active = false; controller.abort(); };
  }, [key, filter, publications, search, page, section]);

  function find(event: FormEvent) {
    event.preventDefault();
    setSearch(input.trim());
    setPage(0);
  }
  async function unpublish() {
    if (!communityClient || !selected || busy) return;
    setBusy(true);
    setActionError('');
    try {
      const { error } = await communityClient.rpc(section === 'publications' ? 'studio_unpublish' : 'studio_moderate_content', { p_kind: filter, p_id: selected.id });
      if (error && error.code !== 'P0002') throw error;
      setNotice(error ? 'Материал уже недоступен.' : remove ? 'Удалено. Действие записано в журнал.' : 'Материал снят с публичного показа.');
      setSelected(undefined);
      if (page && current?.result?.items.length === 1) setPage(page - 1);
      refresh(n => n + 1);
    } catch {
      setActionError('Не удалось сохранить изменение. Повтори попытку.');
    } finally {
      setBusy(false);
    }
  }

  return <section className={css.panel} aria-label={publications ? 'Публичные материалы' : 'История кошельков'}>
    <form className={css.tools} onSubmit={find}>
      {filters[section].length > 1 && <label>{publications ? 'Материалы' : 'Операции'}
        <select value={filter} onChange={e => { setFilter(e.target.value); setPage(0); setNotice(''); }}>
          {filters[section].map(([value,label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>}
      <label>{publications ? 'Название или автор' : 'Имя или ID участника'}
        <input type="search" maxLength={120} value={input} onChange={e => setInput(e.target.value)}/>
      </label>
      <button type="submit"><Search size={16}/> Найти</button>
    </form>
    {notice && <p role="status">{notice}</p>}
    {!current && <p role="status">Загружаем…</p>}
    {current?.error && <div role="alert"><p>{current.error}</p><button onClick={() => refresh(n => n+1)}>Повторить</button></div>}
    {current?.result && <>
      {!current.result.items.length && <p>{publications ? 'Публичных материалов по этому запросу нет.' : 'Операций по этому запросу нет.'}</p>}
      <ul className={css.list}>{current.result.items.map(row => <li key={row.id}>
        {'title' in row ? <>
          <div className={css.detail}><strong>{row.title}</strong><small>{row.author}</small>{row.excerpt && <p>{row.excerpt}</p>}</div>
          <div className={css.actions}><Link href={row.product ? '/catalog/'+encodeURIComponent(row.product)+(filter === 'reviewComment' ? '?comment='+row.id : '') : filter === 'selection' ? '/collections/'+row.id : '/profiles/'+row.owner_id+(row.entry_id ? '?entry='+row.entry_id+'&comment='+row.id : '')}>Открыть <ArrowUpRight size={15}/></Link>
          <button onClick={() => {setSelected(row); setActionError('');}}><EyeOff size={16}/>{action}</button></div>
        </> : <>
          <div className={css.detail}><strong>{row.author}</strong><small>{row.owner_id}</small></div>
          <div className={css.amount} data-credit={row.delta>0}>{row.delta>0 ? <ArrowDownLeft size={18}/> : <ArrowUpRight size={18}/>}
            <b>{row.delta>0 ? '+' : ''}{row.delta} мон.</b></div>
          <div className={css.detail}><span>Остаток {row.balance_after} мон.</span><small>{moment.format(new Date(row.created_at))}</small></div>
        </>}
      </li>)}</ul>
      {(page > 0 || current.result.next) && <nav className={css.pager} aria-label="Страницы результатов">
        <button disabled={!page} onClick={() => setPage(page-1)}>Назад</button><span>Страница {page+1}</span>
        <button disabled={!current.result.next} onClick={() => setPage(page+1)}>Дальше</button>
      </nav>}
    </>}
    {selected && <Drawer modal title={action+'?'} close={() => {if (!busy) setSelected(undefined);}}>
      <div className={css.confirm}><p>{section === 'reviews' ? 'Отзыв о «'+selected.title+'», его оценки полезности и все комментарии будут удалены безвозвратно.' :
        section === 'comments' ? 'Комментарий «'+selected.excerpt+'» будет удалён безвозвратно. Ответы других участников сохранятся.' :
        '«'+selected.title+'» исчезнет из публичного просмотра. Автор сможет открыть материал у себя и опубликовать его снова.'}</p>
      {actionError && <p role="alert">{actionError}</p>}
      <div className={css.actions}><button disabled={busy} onClick={() => setSelected(undefined)}>Отмена</button>
      <button disabled={busy} onClick={() => void unpublish()}>{busy ? 'Сохраняем…' : action}</button></div></div>
    </Drawer>}
  </section>;
}
