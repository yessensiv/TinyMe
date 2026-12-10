import { readStudio } from '@/domain/studio';
import { readSavedRoom } from '@/domain/model';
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
  const data = readShelf(localShelves(), actor, owner, publicLocal(owner), publicLocal);
  if (actor === owner || publicLocal(owner)) {
    const room = readSavedRoom(localStorage.getItem('myroom:account:' + owner));
    data.furniture = room.items.filter(item => item.x !== null && item.y !== null);
    data.appearance = room.appearance;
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
  if (communityCloud && action.type === 'deleteDiary')
    amount = await cloud('delete_diary_entry', { p_entry: action.entry });
  else if (communityCloud)
    amount = action.type === 'authorComment'
      ? await cloud('mark_author_comment', {p_source:'shelf', p_thread:action.entry, p_comment:action.commentId, p_mark:action.mark, p_active:action.active})
      : await cloud('interest_change', { p_action: action });
  else {
    const commit = () => {
      const store = localShelves();
      const account = currentLocalAccount(localStorage, sessionStorage);
      if (!account && action.type !== 'save' && action.type !== 'deleteDiary')
        throw Error('Войди, чтобы общаться с другими.');
      const reward = applyShelf(
        store,
        account?.id ?? 'guest',
        account?.name ?? 'Гость',
        action,
        publicLocal,
        undefined, undefined, readStudio(localStorage).settings.socialRewards,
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
