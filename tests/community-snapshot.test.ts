import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('community snapshot keeps private profiles, collections, carts and favorites scoped to their owner', async () => {
  const db = new PGlite();
  const alice = '00000000-0000-4000-8000-000000000001';
  const bob = '00000000-0000-4000-8000-000000000002';
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
      grant usage on schema auth to anon, authenticated;
    `);
    for (const filename of [
      'migrations/001_core.sql',
      'community.sql',
      'migrations/20261203110326_community_snapshot.sql',
    ]) {
      await db.exec(await readFile(new URL(`../supabase/${filename}`, import.meta.url), 'utf8'));
    }
    await db.exec(`
      insert into auth.users values ('${alice}'), ('${bob}');
      insert into community_profiles (user_id, name, is_public)
        values ('${alice}', 'Alice', true), ('${bob}', 'Bob', false);
      insert into product_selections (user_id, title, is_public)
        values ('${alice}', 'Public', true), ('${alice}', 'Alice only', false), ('${bob}', 'Bob only', false);
      insert into selection_products (selection_id, product_id)
        select id, (select id from catalog_items order by id limit 1) from product_selections;
      insert into shopping_cart (user_id, product_id, quantity)
        select id, (select id from catalog_items order by id limit 1), 1 from auth.users;
      insert into product_favorites (user_id, product_id)
        select id, (select id from catalog_items order by id limit 1) from auth.users;
    `);
    const read = async (owner?: string) => {
      await db.exec(owner ? 'reset role; set role authenticated' : 'reset role; set role anon');
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [owner ?? '']);
      type Snapshot = {
        viewer: string | null;
        community_profiles: { user_id: string }[];
        product_selections: { id: string; title: string }[];
        selection_products: { selection_id: string }[];
        shopping_cart: { user_id: string }[];
        product_favorites: { user_id: string }[];
      };
      const result = await db.query<{ snapshot: Snapshot }>('select community_snapshot() as snapshot');
      return result.rows[0].snapshot;
    };
    for (const [owner, titles, profiles] of [
      [undefined, ['Public'], [alice]],
      [alice, ['Alice only', 'Public'], [alice]],
      [bob, ['Bob only', 'Public'], [alice, bob]],
    ] as const) {
      const data = await read(owner);
      assert.equal(data.viewer, owner ?? null);
      assert.deepEqual(data.community_profiles.map(row => row.user_id), [...profiles]);
      assert.deepEqual(data.product_selections.map(row => row.title).sort(), [...titles]);
      assert.deepEqual(data.selection_products.map(row => row.selection_id).sort(), data.product_selections.map(row => row.id).sort());
      assert.deepEqual(data.shopping_cart.map(row => row.user_id), owner ? [owner] : []);
      assert.deepEqual(data.product_favorites.map(row => row.user_id), owner ? [owner] : []);
    }
  } finally {
    await db.close();
  }
});
