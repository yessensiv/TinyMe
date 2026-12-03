'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Check, Layers3, ListChecks, Music2, Package, Settings2, Shapes, ShieldCheck } from 'lucide-react';
import { communityClient } from '@/lib/community-client';
import { catalogSections, studioSections, type StudioSection } from '@/lib/use-studio-access';
import { Button } from './studio-controls';
import { ConfirmDialog, Drawer } from './studio-ui';
import css from './studio.module.css';

const pageSize = 50;
const labels: Record<StudioSection, string> = {
  items: 'Товары', categories: 'Категории', collections: 'Коллекции',
  music: 'Музыка', settings: 'Настройки магазина',
};
const sectionIcons = { items: Package, categories: Shapes, collections: Layers3, music: Music2, settings: Settings2 };
const sectionGroups = [
  { title: 'Магазин', sections: catalogSections },
  { title: 'Управление', sections: ['music', 'settings'] as const },
];
type User = { id: string; email: string | null; name: string; created_at: string; full_access: boolean; sections: StudioSection[]; is_owner: boolean };
type UserAccess = Pick<User, 'full_access' | 'sections'>;

function RoleEditor({ user, close, saved }: { user: User; close: () => void; saved: (access: UserAccess) => void }) {
  const [sections, selectSections] = useState(user.sections);
  const [full, setFull] = useState(user.full_access);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const selected = full ? [] : sections;
  const shopSelected = catalogSections.every(section => sections.includes(section));
  const changed = full !== user.full_access || selected.length !== user.sections.length || selected.some(section => !user.sections.includes(section));

  function toggleShop() {
    selectSections(current => {
      const other = current.filter(section => !catalogSections.some(shop => shop === section));
      return shopSelected ? other : [...catalogSections, ...other];
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!communityClient || busy || !changed) return;
    setBusy(true);
    setError('');
    try {
      const { error: failure } = await communityClient.rpc('set_studio_user_access', {
        target_user: user.id,
        full_access: full,
        sections: selected,
      });
      if (failure) throw failure;
      saved({ full_access: full, sections: selected });
    } catch {
      setError('Не удалось изменить права. Проверь доступ и попробуй ещё раз.');
      setBusy(false);
    }
  }

  return (
    <Drawer modal className={css.permissionsDialog} title="Права пользователя" close={() => { if (!busy) close(); }}>
      <form onSubmit={submit}>
        <fieldset className={css.permissionsBody} disabled={busy}>
          <div className={css.permissionsAccount}>
            <span aria-hidden="true">{user.name.slice(0, 1).toUpperCase() || 'П'}</span>
            <div><strong>{user.name}</strong>{user.email && <small>{user.email}</small>}</div>
          </div>

          <fieldset className={css.permissionMode}>
            <legend className={css.permissionsLabel}>Тип доступа</legend>
            <label>
              <input type="radio" name="studio-access-mode" checked={!full} onChange={() => setFull(false)} />
              <ListChecks size={18} aria-hidden="true" />
              <strong>По разделам</strong>
              <span className={css.permissionMark} aria-hidden="true"><Check size={13} /></span>
            </label>
            <label>
              <input type="radio" name="studio-access-mode" checked={full} onChange={() => setFull(true)} />
              <ShieldCheck size={18} aria-hidden="true" />
              <strong>Полный доступ</strong>
              <span className={css.permissionMark} aria-hidden="true"><Check size={13} /></span>
            </label>
          </fieldset>

          {full ? <div className={css.permissionsFull}>
            <ShieldCheck size={23} aria-hidden="true" />
            <p>Редактирование всех разделов и управление пользователями. Аккаунт владельца защищён.</p>
          </div> : <div className={css.permissionGroups}>
            {sectionGroups.map(({ title, sections: group }) => (
              <fieldset key={title}>
                <legend className={css.permissionsLabel}>{title}</legend>
                <div className={css.permissionRows}>
                  {group.map(section => {
                    const Icon = sectionIcons[section];
                    return <label key={section}>
                      <input type="checkbox" checked={sections.includes(section)} onChange={event => selectSections(current =>
                        event.target.checked ? [...current, section] : current.filter(value => value !== section))} />
                      <Icon size={17} aria-hidden="true" />
                      <span>{labels[section]}</span>
                      <span className={css.permissionMark} aria-hidden="true"><Check size={13} /></span>
                    </label>;
                  })}
                </div>
              </fieldset>
            ))}
            <div className={css.permissionsShortcuts}>
              <Button type="button" variant="secondary" aria-pressed={shopSelected} onClick={toggleShop}>Весь магазин</Button>
              <Button type="button" variant="ghost" disabled={!sections.length} onClick={() => selectSections([])}>Снять всё</Button>
            </div>
          </div>}
          {error && <p role="alert">{error}</p>}
        </fieldset>
        <footer>
          <p role="status">{full ? 'Все разделы и пользователи'
            : sections.length ? `Выбрано ${sections.length} из ${studioSections.length}` : 'Доступ к мастерской закрыт'}</p>
          <div>
            <Button type="button" variant="ghost" onClick={close} disabled={busy}>Отмена</Button>
            <Button type="submit" variant="primary" disabled={!changed} loading={busy}>Сохранить права</Button>
          </div>
        </footer>
      </form>
    </Drawer>
  );
}

function UserRemoval({ user, close, removed }: { user: User; close: () => void; removed: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function confirm() {
    if (!communityClient || busy) return;
    setBusy(true);
    setError(false);
    try {
      const { data, error: failure } = await communityClient.functions.invoke('studio-remove-user', {
        body: { target: user.id },
      });
      if (failure || !data?.ok) throw Error('Account deletion failed');
      removed();
    } catch {
      setError(true);
      setBusy(false);
    }
  }

  return <ConfirmDialog title="Удалить аккаунт?" close={() => { if (!busy) close(); }}
    disabled={busy} action={busy ? 'Удаляем…' : 'Удалить аккаунт'} confirm={() => void confirm()}>
    <p>Аккаунт «{user.name}»{user.email ? ' (' + user.email + ')' : ''} и его личные данные будут удалены навсегда.</p>
    {error && <p role="alert">Не удалось удалить аккаунт. Проверь права и попробуй ещё раз.</p>}
  </ConfirmDialog>;
}

export function StudioUsers({ self }: { self: string }) {
  const [search, setSearch] = useState('');
  const [offset, setOffset] = useState(0);
  const [users, setUsers] = useState<User[]>([]);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [removing, setRemoving] = useState<User | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        if (!communityClient) throw Error();
        const { data, error: failure } = await communityClient.rpc('studio_users', { search_text: search, page_offset: offset });
        if (failure) throw failure;
        if (active) { setUsers(data as User[]); setError(''); }
      } catch {
        if (active) setError('Список пользователей недоступен. Попробуй загрузить его снова.');
      } finally {
        if (active) setReady(true);
      }
    }, search ? 220 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [search, offset, refresh]);

  function move(next: number) { setReady(false); setOffset(next); }

  return <section aria-label="Пользователи Мастерской">
    <div className={css.toolbar}>
      <input type="search" aria-label="Найти пользователя по имени или email" placeholder="Имя или email" value={search} maxLength={254}
        onChange={event => { setSearch(event.target.value); move(0); }} />
    </div>
    {notice && <p role="status">{notice}</p>}
    {error ? <p role="alert">{error} <Button variant="secondary" onClick={() => { setError(''); setReady(false); setRefresh(value => value + 1); }}>Повторить</Button></p>
      : !ready ? <p role="status">Загружаем пользователей…</p>
      : !users.length ? <p>Пользователи не найдены.</p>
      : <>
        <div className={css.table} role="region" aria-label="Список пользователей" tabIndex={0}>
          <table>
            <thead><tr><th scope="col">Пользователь</th><th scope="col">Доступ</th><th scope="col">Регистрация</th><th scope="col">Действия</th></tr></thead>
            <tbody>{users.slice(0, pageSize).map(user => (
              <tr key={user.id}>
                <th scope="row"><strong>{user.name}</strong>{user.id === self && <small> · Ты</small>}{user.email && <div>{user.email}</div>}</th>
                <td>{user.is_owner ? <span className={css.badge}>Владелец</span>
                  : user.full_access ? <span className={css.badge}>Полный доступ</span>
                  : user.sections.length ? user.sections.map(section => labels[section]).join(', ') : 'Без доступа'}</td>
                <td><time dateTime={user.created_at}>{new Date(user.created_at).toLocaleDateString('ru-RU')}</time></td>
                <td>{user.is_owner ? <small>Аккаунт защищён</small> : user.id !== self && <div className={css.toolbar}>
                  <Button variant="secondary" aria-label={`Изменить права: ${user.name}`} onClick={() => { setNotice(''); setEditing(user); }}>Изменить права</Button>
                  <Button variant="danger" aria-label={`Удалить пользователя: ${user.name}`} onClick={() => { setNotice(''); setRemoving(user); }}>Удалить</Button>
                </div>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        {(offset > 0 || users.length > pageSize) && <div className={css.toolbar}>
          <Button variant="secondary" disabled={offset === 0} onClick={() => move(offset - pageSize)}>Назад</Button>
          <Button variant="secondary" disabled={users.length <= pageSize} onClick={() => move(offset + pageSize)}>Далее</Button>
        </div>}
      </>}
    {editing && <RoleEditor user={editing} close={() => setEditing(null)} saved={access => {
      setUsers(current => current.map(user => user.id === editing.id ? { ...user, ...access } : user));
      setNotice(`Права сохранены: ${editing.name}`);
      setEditing(null);
      setRefresh(value => value + 1);
    }} />}
    {removing && <UserRemoval user={removing} close={() => setRemoving(null)} removed={() => {
      setNotice(`Аккаунт удалён: ${removing.name}`);
      setRemoving(null);
      if (users.length === 1 && offset > 0) move(offset - pageSize);
      else setUsers(current => current.filter(user => user.id !== removing.id));
      setRefresh(value => value + 1);
    }} />}
  </section>;
}
