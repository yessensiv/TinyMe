import {
  applyShelf,
  blankShelf,
  readShelf,
  type ShelfStore,
  type ShelfAction,
  type ShelfData,
} from '@/domain/interests';
import { communityClient, communityCloud } from './community-client';
import { communityKey } from './community-repository';
import { currentLocalAccount } from './local-auth';

export const shelfKey = 'tinyme:interest-shelves:v1';
export const shelfChanged = 'tinyme:interest-shelves';
export function localShelves(): ShelfStore {
  const raw = localStorage.getItem(shelfKey);
  return raw ? (JSON.parse(raw) as ShelfStore) : blankShelf();
}
function publicLocal(id: string) {
  const raw = localStorage.getItem(communityKey);
  return (
    !!raw &&
    JSON.parse(raw).profiles?.some(
      (p: { id: string; public: boolean }) => p.id === id && p.public,
    )
  );
}
async function cloud<T>(
  procedure: string,
  args: Record<string, unknown>,
): Promise<T> {
  if (!communityClient) throw Error('Соединение с аккаунтом недоступно.');
  const { data, error } = await communityClient.rpc(procedure, args);
  if (error) throw Error(error.message);
  return data as T;
}
export async function loadShelf(owner: string): Promise<ShelfData> {
  if (communityCloud) return cloud('interest_shelf', { p_owner: owner });
  const actor =
    currentLocalAccount(localStorage, sessionStorage)?.id ?? 'guest';
  const data = readShelf(localShelves(), actor, owner, publicLocal(owner));
  const ids = new Set(data.entries.filter((e) => e.shared).map((e) => e.shelf));
  if (ids.size) {
    const raw = localStorage.getItem('myroom:account:' + owner);
    const items: import('@/domain/model').Item[] = raw
      ? JSON.parse(raw).items
      : [];
    data.furniture = items.filter(
      (i) =>
        ids.has(i.id) && i.x !== null && (!i.parentId || ids.has(i.parentId)),
    );
  }
  return data;
}
export async function discoverInterests(): Promise<
  { owner: string; label: string }[]
> {
  if (communityCloud) return cloud('interest_directory', {});
  return localShelves()
    .entries.filter((e) => e.shared && publicLocal(e.owner))
    .map((e) => ({
      owner: e.owner,
      label: [e.category, e.medium, e.title, e.tags].join(' '),
    }));
}
export async function changeShelf(action: ShelfAction): Promise<number> {
  let amount: number;
  if (communityCloud)
    amount = await cloud('interest_change', { p_action: action });
  else {
    const commit = () => {
      const store = localShelves();
      const account = currentLocalAccount(localStorage, sessionStorage);
      if (!account && action.type !== 'save')
        throw Error('Войди, чтобы общаться с другими.');
      const reward = applyShelf(
        store,
        account?.id ?? 'guest',
        account?.name ?? 'Гость',
        action,
        publicLocal,
      );
      localStorage.setItem(shelfKey, JSON.stringify(store));
      return reward;
    };
    amount = navigator.locks
      ? await navigator.locks.request(shelfKey, commit)
      : commit();
  }
  window.dispatchEvent(new Event(shelfChanged));
  return amount;
}
