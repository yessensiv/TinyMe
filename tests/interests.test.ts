import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applyShelf,
  blankEntry,
  blankShelf,
  listeningMinutes,
  readShelf,
} from '../domain/interests';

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
