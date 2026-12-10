import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyShelf,
  blankEntry,
  blankShelf,
  listeningMinutes,
  readShelf,
} from '../domain/interests';

test('only the owner can delete a diary page and its discussion', () => {
  const store = blankShelf();
  const page = { ...blankEntry('alice', 'page', 'Дневник'), shared: true };
  const book = { ...blankEntry('alice', 'book'), related: page.id };
  store.entries.push(page, book);
  store.responses.push({ id: 'reply', entry: page.id, author: 'bob', name: 'Bob', body: 'Hi', liked: false });
  const remove = (actor: string, entry: string) =>
    applyShelf(store, actor, actor, { type: 'deleteDiary', entry }, () => true);
  assert.throws(() => remove('bob', page.id));
  assert.throws(() => remove('alice', book.id));
  assert.equal(store.entries.length, 2);
  assert.equal(remove('alice', page.id), 0);
  assert.deepEqual(store.entries, [{ ...book, related: '' }]);
  assert.deepEqual(store.responses, []);
});

test('public shelves retain only visible links, including after revocation', () => {
  const store = blankShelf();
  const page = {
    ...blankEntry('alice', 'diary', 'Дневник'),
    title: 'Личная страница',
  };
  const tape = {
    ...blankEntry('alice', 'film'),
    title: 'Фильм',
    related: page.id,
    shared: true,
  };
  const update = (entry: typeof tape) =>
    applyShelf(store, 'alice', 'Alice', { type: 'save', entry }, () => true);
  assert.equal(update(page), 0);
  assert.equal(update(tape), 5);
  assert.equal(update({ ...tape, watched: true }), 0);
  assert.equal(
    readShelf(store, 'alice', 'alice', false).entries[0].related,
    page.id,
  );
  assert.equal(readShelf(store, 'bob', 'alice', true).entries[0].related, '');
  assert.equal(readShelf(store, 'bob', 'alice', false).entries.length, 0);
  applyShelf(
    store,
    'bob',
    'Bob',
    { type: 'reply', id: 'reply', entry: tape.id, body: 'Привет!' },
    () => true,
  );
  update({ ...tape, shared: false });
  assert.deepEqual(readShelf(store, 'bob', 'alice', true), {
    entries: [],
    responses: [],
  });
});
test('targeted replies and reversible comment likes remain scoped to a visible shelf entry', () => {
  const store = blankShelf();
  store.entries = ['one','two'].map(id => ({...blankEntry('a',id), title:id, shared:true}));
  const root = {type:'reply', id:'first', entry:'one', body:'Привет'} as const;
  applyShelf(store,'b','Борис',root,()=>true);
  const reply = {...root, id:'second', parentId:'first'};
  assert.throws(()=>applyShelf(store,'a','Анна',{...reply,entry:'two'},()=>true));
  applyShelf(store,'a','Анна',reply,()=>true);
  const like = {type:'commentLike',entry:'one',commentId:'first',active:true} as const;
  assert.equal(applyShelf(store,'a','Анна',like,()=>true),0);
  applyShelf(store,'a','Анна',like,()=>true);
  assert.equal(readShelf(store,'b','a',true).responses[0].likeCount,1);
  assert.equal(readShelf(store,'b','a',true).responses[0].likedByMe,false);
  applyShelf(store,'a','Анна',{...like,active:false},()=>true);
  assert.equal(readShelf(store,'a','a',true).responses[0].likeCount,0);
  applyShelf(store,'b','Борис',{type:'removeComment',entry:'one',commentId:'first'},()=>true);
  assert.equal(store.responses.length,1);
  assert.equal(store.responses[0].parentId,undefined);
});
test('only the shelf owner can replace a pin, give a heart and moderate a thread', () => {
  const store = blankShelf();
  store.entries = ['one','two'].map(id => ({...blankEntry('owner',id),title:id,shared:true}));
  for (const [id, entry, parentId] of [['root','one',undefined],['child','one','root'],['other','two',undefined]] as const)
    applyShelf(store,'visitor','Гость',{type:'reply',id,entry,parentId,body:id},()=>true);
  const mark = {type:'authorComment',mark:'pin',active:true,entry:'one',commentId:'root'} as const;
  assert.throws(()=>applyShelf(store,'visitor','Гость',mark,()=>true));
  assert.throws(()=>applyShelf(store,'owner','Автор',{...mark,commentId:'other'},()=>true));
  applyShelf(store,'owner','Автор',mark,()=>true);
  applyShelf(store,'owner','Автор',{...mark,commentId:'child'},()=>true);
  applyShelf(store,'owner','Автор',{...mark,commentId:'child',mark:'heart'},()=>true);
  assert.deepEqual(store.responses.filter(c=>c.pinned).map(c=>c.id),['child']);
  applyShelf(store,'owner','Автор',{...mark,mark:'remove'},()=>true);
  const child = store.responses.find(c=>c.id==='child')!;
  assert.equal(child.authorHeart,true);
  assert.equal(child.parentId,undefined);
  assert.equal(store.responses.some(c=>c.id==='root'),false);
});
test('visits, likes and replies respect daily caps and repeated operations', () => {
  const store = blankShelf(),
    day = '2026-12-09';
  for (let i = 0; i < 5; i++) {
    const owner = 'owner' + i;
    const entry = {
      ...blankEntry(owner, 'tape' + i),
      title: 'Кино',
      shared: true,
    };
    applyShelf(store, owner, owner, { type: 'save', entry }, () => true, day);
    const visit = { type: 'visit' as const, owner };
    assert.equal(
      applyShelf(store, 'guest1', 'Guest', visit, () => true, day, i * 300_000),
      i < 3 ? 1 : 0,
    );
    assert.equal(
      applyShelf(store, 'guest1', 'Guest', visit, () => true, day, i * 300_000 + 299_999),
      0,
    );
    const like = {
      type: 'like' as const,
      entry: entry.id,
      id: 'like' + i,
      body: '',
      active: true,
    };
    assert.equal(
      applyShelf(store, 'guest1', 'Guest', like, () => true, day),
      i < 3 ? 1 : 0,
    );
    for (const active of [false, false, true, true])
      assert.equal(
        applyShelf(
          store,
          'guest1',
          'Guest',
          { ...like, active },
          () => true,
          day,
        ),
        0,
      );
    assert.equal(
      store.responses.filter((r) => r.liked && r.entry === entry.id).length,
      1,
    );
    const reply = {
      type: 'reply' as const,
      entry: entry.id,
      id: 'reply' + i,
      body: 'Очень люблю этот фильм!',
    };
    assert.equal(
      applyShelf(store, 'guest1', 'Guest', reply, () => true, day, i * 300_000),
      i < 2 ? 1 : 0,
    );
    assert.equal(
      applyShelf(store, 'guest1', 'Guest', reply, () => true, day),
      0,
    );
  }
  assert.equal(
    applyShelf(
      store,
      'guest1',
      'Guest',
      { type: 'visit', owner: 'owner0' },
      () => true,
      '2026-12-10',
    ),
    1,
  );
  assert.equal(
    applyShelf(
      store,
      'guest1',
      'Guest',
      { type: 'visit', owner: 'owner4' },
      () => true,
      '2026-12-10',
    ),
    0,
  );
});
test('listening awards use completed minutes in the specified calendar year', () => {
  const stats = [
    { day: '2025-12-31', seconds: 6000000 },
    { day: '2026-12-09', seconds: 5999999 },
  ];
  assert.equal(listeningMinutes(stats, 2026), 99999);
  assert.equal(
    listeningMinutes([...stats, { day: '2026-12-10', seconds: 1 }], 2026),
    100000,
  );
});
