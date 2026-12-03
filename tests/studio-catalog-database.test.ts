import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { migrateStudio, studioProducts, type Studio } from '../domain/studio';

type CatalogPayload = Pick<Studio, 'items' | 'categories' | 'collections' | 'settings'>;

test('the shared catalog publishes group and product edits together and preserves legacy references', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
      create function auth.jwt() returns jsonb language sql stable as $$
        select current_setting('request.jwt.claims', true)::jsonb
      $$;
      grant usage on schema auth to authenticated;
    `);
    for (const file of [
      '001_core.sql',
      '202611300001_studio_collections.sql',
      '202612030001_shared_studio_catalog.sql',
    ]) {
      await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), 'utf8'));
    }

    await db.exec(`set role authenticated;
      select set_config('request.jwt.claims', '{"app_metadata":{"role":"admin"}}', false);`);
    const editor = await db.query<{ revision: number; payload: CatalogPayload }>(
      "select revision, payload from studio_catalog_state where scope = 'editor'",
    );
    const { revision, payload } = editor.rows[0];
    const item = payload.items.find(product => product.id === 'plant-monstera')!;
    const collection = payload.collections.find(group => group.id === 'quiet-evening')!;
    const category = payload.categories.find(group => group.id === item.categoryId)!;
    item.name = 'Монстера из мастерской';
    item.price = 17;
    item.collectionId = collection.id;
    category.name = 'Домашние растения';
    collection.name = 'Вечер дома';
    const draft = payload.items.find(product => product.id === 'workshop:bed')!;
    const save = (expected: number) => db.query<{ revision: number }>(
      'select save_studio_catalog($1, $2) as revision', [expected, JSON.stringify(payload)],
    );
    assert.equal((await save(revision)).rows[0].revision, revision + 1);
    await assert.rejects(save(revision), /Catalog revision changed/);

    await db.exec('reset role; set role anon;');
    const publicRows = await db.query<{ scope: string; revision: number; payload: CatalogPayload }>(
      'select scope, revision, payload from studio_catalog_state',
    );
    assert.equal(publicRows.rows.length, 1);
    const storefront = publicRows.rows[0];
    assert.equal(storefront.scope, 'storefront');
    assert.equal(storefront.revision, revision + 1);
    const products = studioProducts({ ...migrateStudio(null), ...storefront.payload });
    const updated = products.find(product => product.id === item.id)!;
    assert.equal(updated.name, item.name);
    assert.equal(updated.price, 17);
    assert.equal(updated.category, category.name);
    assert.equal(updated.collectionTitle, collection.name);
    assert.ok(!products.some(product => product.id === draft.id));

    await db.exec(`reset role; set role authenticated;
      select set_config('request.jwt.claims', '{"user_metadata":{"role":"admin"}}', false);`);
    await assert.rejects(save(revision + 1), /Administrator access required/);
    await db.exec(`select set_config('request.jwt.claims', '{"app_metadata":{"role":"admin"}}', false);`);
    category.isVisible = false;
    await save(revision + 1);
    const hidden = await db.query<{ archived: boolean }>('select archived from catalog_items where id = $1', [item.id]);
    assert.deepEqual(hidden.rows, [{ archived: true }]);
    const publicHidden = await db.query<{ payload: CatalogPayload }>(
      "select payload from studio_catalog_state where scope = 'storefront'",
    );
    assert.ok(!publicHidden.rows[0].payload.items.some(product => product.id === item.id));
    assert.ok(!publicHidden.rows[0].payload.categories.some(group => group.id === category.id));
  } finally {
    await db.close();
  }
});
