import { moderateComments, type AuthorAction, type AuthorMarks } from './comment-moderation';

export const interestTypes: Record<string, string[]> = {
  'Кино и ТВ': ['Фильм', 'Мультфильм', 'Аниме', 'Сериал', 'Телепередача'],
  Спорт: ['Футбол', 'Баскетбол', 'Хоккей', 'Теннис', 'Скейтбординг'],
  Творчество: ['Рисунок', 'Скульптура', 'Брелок', 'Одежда'],
  Музыка: ['Трек', 'Альбом', 'Концерт', 'Инструмент'],
  'Игры и книги': ['Видеоигра', 'Настолка', 'Книга', 'Комикс', 'Манга'],
  Дневник: ['Страница'],
};
export const cassetteMoods = ['До мурашек','Уютное','Взорвало мозг','До слёз','Пересмотрю','На один вечер'] as const;
export type Mood = typeof cassetteMoods[number];
export type Interest = {
  artifact?: { date?:string; score?:string; home?:string; away?:string; photo?:string; character?:string; quote?:string };
  mood?: Mood;
  id: string;
  owner: string;
  category: string;
  medium: string;
  title: string;
  caption: string;
  watched: boolean;
  shared: boolean;
  created: string;
  shelf: string;
  shelfName: string;
  related: string;
  tags: string;
  track: string;
  trackId?: string;
};
export type ResponseNote = AuthorMarks & {
  created?: string;
  parentId?: string | null;
  authorPublic?: boolean;
  likeCount?: number;
  likedByMe?: boolean;
  localLikes?: string[];
  id: string;
  entry: string;
  author: string;
  name: string;
  body: string;
  liked: boolean;
};
export type ShelfData = {
  appearance?: import('./appearance').Appearance;
  furniture?: import('./model').Item[];
  entries: Interest[];
  responses: ResponseNote[];
};
export type ShelfAction =
  | (AuthorAction & { entry: string })
  | { type: 'save'; entry: Interest }
  | { type: 'deleteDiary'; entry: string }
  | { type: 'visit'; owner: string }
  | { type: 'visibility'; category: string; shared: boolean }
  | { type: 'commentLike'; entry: string; commentId: string; active: boolean }
  | { type: 'removeComment'; entry: string; commentId: string }
  | {
      type: 'reply' | 'like';
      id: string;
      entry: string;
      body: string;
      active?: boolean;
      parentId?: string;
    };
export type Credit = {
  owner: string;
  kind: string;
  target: string;
  date: string;
  amount: number;
  awardedAt?: number;
};
export type ShelfStore = ShelfData & { credits: Credit[] };
export const blankShelf = (): ShelfStore => ({
  entries: [],
  responses: [],
  credits: [],
});
export function blankEntry(
  owner: string,
  id: string,
  category = 'Кино и ТВ',
): Interest {
  return {
    id,
    owner,
    category,
    medium: interestTypes[category][0],
    title: '',
    caption: '',
    watched: false,
    shared: false,
    created: new Date().toISOString(),
    shelf: '',
    shelfName: '',
    related: '',
    tags: '',
    track: '',
  };
}
export function readShelf(
  store: ShelfStore,
  actor: string,
  owner: string,
  published: boolean,
  authorIsPublic: (id: string) => boolean = () => false,
): ShelfData {
  const entries = store.entries.filter(
    (e) => e.owner === owner && (actor === owner || (published && e.shared)),
  );
  const ids = new Set(entries.map((e) => e.id));
  return {
    entries: entries.map((e) => ({
      ...e,
      related: ids.has(e.related) ? e.related : '',
      ...(actor === owner ? {} : { trackId: undefined }),
    })),
    responses: store.responses.filter((r) => ids.has(r.entry)).map(({localLikes = [], ...r}) =>
      ({ ...r, authorPublic: authorIsPublic(r.author), likeCount: localLikes.length, likedByMe: localLikes.includes(actor) })),
  };
}
export const defaultRewards = { visit: 1, like: 1, reply: 1, save: 5 };
export type SocialRewards = Partial<typeof defaultRewards>;
const dailyLimits = { visit: 3, like: 3, reply: 2, save: 1 };
export function applyShelf(
  store: ShelfStore,
  actor: string,
  name: string,
  action: ShelfAction,
  published: (id: string) => boolean,
  day = new Date().toISOString().slice(0, 10),
  now = Date.now(),
  rewards: SocialRewards = {},
) {
  if (!actor) throw Error('Войди, чтобы сохранить изменения.');
  let target: string;
  if (action.type === 'deleteDiary') {
    const page = store.entries.find(e => e.id === action.entry && e.owner === actor && e.category === 'Дневник');
    if (!page) throw Error('Страница недоступна.');
    store.entries = store.entries.filter(e => e.id !== page.id).map(e =>
      e.owner === actor && e.related === page.id ? { ...e, related: '' } : e);
    store.responses = store.responses.filter(r => r.entry !== page.id);
    return 0;
  }
  if (action.type === 'visibility') {
    if (
      !Object.hasOwn(interestTypes, action.category) ||
      action.category === 'Дневник'
    )
      throw Error('Выбери коллекцию.');
    store.entries = store.entries.map((e) =>
      e.owner === actor && e.category === action.category
        ? { ...e, shared: action.shared }
        : e,
    );
    return 0;
  }
  if (action.type === 'save') {
    const e = action.entry;
    const old = store.entries.find((row) => row.id === e.id);
    if (old && old.owner !== actor) throw Error('Чужая запись.');
    if (
      !Object.hasOwn(interestTypes,e.category) || typeof e.medium!=='string' || !e.medium.trim() || e.medium.length>60 ||
      !e.title.trim() ||
      e.title.length > 120 ||
      e.caption.length > 2000
    )
      throw Error('Проверь название и подпись.');
    if (
      e.related &&
      !store.entries.some(
        (row) => row.owner === actor && row.id === e.related && row.id !== e.id,
      )
    )
      throw Error('Связанная запись недоступна.');
    const next = {
      ...e,
      owner: actor,
      title: e.title.trim(),
      created: old?.created ?? new Date().toISOString(),
    };
    store.entries = [next, ...store.entries.filter((row) => row.id !== e.id)];
    if (old || e.category === 'Дневник') return 0;
    target = day;
  } else if (action.type === 'visit') {
    if (actor === action.owner || !published(action.owner)) return 0;
    target = action.owner;
  } else {
    const e = store.entries.find((row) => row.id === action.entry);
    if (!e || (actor !== e.owner && !(e.shared && published(e.owner))))
      throw Error('Запись больше недоступна.');
    if (action.type === 'authorComment') {
      if (e.owner !== actor) throw Error('Только автор записи может управлять комментариями.');
      moderateComments(store.responses, c => c.entry === e.id && !c.liked, action);
      return 0;
    }
    const comment = (id: string) => store.responses.find(r => r.entry === e.id && !r.liked && r.id === id);
    if (action.type === 'removeComment' || action.type === 'commentLike') {
      const target = comment(action.commentId);
      if (!target) throw Error('Комментарий недоступен.');
      if (action.type === 'removeComment') {
        if (target.author !== actor) throw Error('Можно удалить только свой комментарий.');
        store.responses = store.responses.filter(r => r !== target);
        for (const r of store.responses) if (r.parentId === target.id) delete r.parentId;
      } else {
        target.localLikes = (target.localLikes ?? []).filter(id => id !== actor);
        if (action.active) target.localLikes.push(actor);
      }
      return 0;
    }
    if (action.type === 'reply' && action.parentId && !comment(action.parentId)) throw Error('Исходный комментарий недоступен.');
    const like = action.type === 'like';
    if (like && action.active === false) {
      store.responses = store.responses.filter(
        (r) => !(r.entry === e.id && r.author === actor && r.liked),
      );
      return 0;
    }
    if (
      store.responses.some(
        (row) =>
          row.id === action.id ||
          (like && row.liked && row.author === actor && row.entry === e.id),
      )
    )
      return 0;
    if (!like && (!action.body.trim() || action.body.length > 1000))
      throw Error('Напиши до 1000 символов.');
    store.responses.push({
      created: new Date(now).toISOString(),
      id: action.id,
      author: actor,
      name,
      entry: e.id,
      body: like ? '' : action.body.trim(),
      liked: like,
      ...(action.type === 'reply' && action.parentId ? {parentId: action.parentId} : {}),
    });
    if (actor === e.owner) return 0;
    target = e.id;
  }
  const amount = rewards[action.type] ?? defaultRewards[action.type];
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 1000000) return 0;
  const limit = dailyLimits[action.type];
  const previous = store.credits.filter(
    (c) => c.owner === actor && c.kind === action.type,
  );
  const social = action.type === 'visit' || action.type === 'reply';
  if (
    (social
      ? previous.some(c => c.awardedAt !== undefined && now - c.awardedAt < 300_000)
      : previous.some(c => c.target === target)) ||
    previous.filter((c) => c.date === day).length >= limit
  )
    return 0;
  store.credits.push({
    owner: actor,
    kind: action.type,
    target,
    date: day,
    ...(social ? { awardedAt: now } : {}),
    amount,
  });
  return amount;
}
export const listeningPrizes = [
  {
    minutes: 600,
    id: 'record-copper',
    name: 'Медный проигрыватель',
    color: '#ba7853',
  },
  {
    minutes: 100000,
    id: 'record-gold',
    name: 'Золотой проигрыватель',
    color: '#e4bb55',
  },
];
export function listeningMinutes(
  stats: { day: string; seconds: number }[],
  year: number,
) {
  return Math.floor(
    stats.reduce(
      (sum, s) =>
        s.day.startsWith(String(year) + '-')
          ? sum + Math.max(0, s.seconds)
          : sum,
      0,
    ) / 60,
  );
}
