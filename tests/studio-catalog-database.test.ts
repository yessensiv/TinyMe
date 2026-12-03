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

test('studio roles apply to existing sessions and permit only the granted catalog fields', async () => {
  const db = new PGlite();
  const admin = '00000000-0000-4000-8000-000000000001';
  const editor = '00000000-0000-4000-8000-000000000002';
  const adminSession = '00000000-0000-4000-8000-000000000011';
  const editorSession = '00000000-0000-4000-8000-000000000012';
  async function login(user: string, session: string) {
    await db.exec('reset role; set role authenticated;');
    await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: user, session_id: session, app_metadata: { role: 'admin' } })]);
  }
  async function grant(user: string, full: boolean, sections: string[]) {
    return db.query('select set_studio_user_access($1,$2,$3)', [user, full, sections]);
  }
  const state = () => db.query<{ revision: number; payload: CatalogPayload }>("select revision,payload from studio_catalog_state where scope = 'editor'");
  const save = (revision: number, payload: CatalogPayload) => db.query('select save_studio_catalog($1,$2)', [revision, JSON.stringify(payload)]);
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create schema auth;
      create table auth.users (id uuid primary key, email text, created_at timestamptz default now(),
        updated_at timestamptz default now(), banned_until timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb);
      create table auth.sessions (id uuid primary key, user_id uuid references auth.users(id), not_after timestamptz);
      create function auth.jwt() returns jsonb language sql stable as $$ select current_setting('request.jwt.claims', true)::jsonb $$;
      create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
      grant usage on schema auth to authenticated;
      insert into auth.users(id,email,raw_app_meta_data,raw_user_meta_data) values
        ('${admin}','admin@example.invalid','{"role":"admin"}','{"name":"Admin"}'),
        ('${editor}','editor@example.invalid','{}','{"name":"Editor","role":"admin"}');
      insert into auth.sessions(id,user_id) values ('${adminSession}','${admin}'),('${editorSession}','${editor}');
    `);
    for (const file of [
      '001_core.sql',
      '202611300001_studio_collections.sql',
      '202612030001_shared_studio_catalog.sql',
      '20261203045250_studio_access_roles.sql',
    ]) {
      await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), 'utf8'));
    }

    await login(admin, adminSession);
    assert.equal((await db.query('select * from studio_users()')).rows.length, 2);
    await assert.rejects(grant(admin, false, []), /Cannot change your own studio access/);
    const original = (await state()).rows[0];
    await login(editor, editorSession);
    assert.equal((await state()).rows.length, 0);
    await assert.rejects(db.query('select * from studio_users()'), /Full studio access required/);
    await assert.rejects(grant(editor, true, []), /Full studio access required/);
    await assert.rejects(save(original.revision, original.payload), /Studio access required/);

    await login(admin, adminSession);
    await grant(editor, false, ['items']);
    await login(editor, editorSession);
    assert.equal((await state()).rows.length, 1);
    const itemOnly = structuredClone(original.payload);
    itemOnly.items[0].price += 1;
    await save(original.revision, itemOnly);
    itemOnly.categories[0].name = 'Изменение без разрешения';
    await assert.rejects(save(original.revision + 1, itemOnly), /Catalog section is read-only/);
    await assert.rejects(db.query("update studio_catalog_state set revision = 999 where scope = 'editor'"), /permission denied/);
    await assert.rejects(db.query('update catalog_items set price = 0'), /permission denied/);
    await assert.rejects(db.query('select tinyme_studio_private.persist_catalog(1, $1)', [JSON.stringify(original.payload)]), /permission denied/);

    await login(admin, adminSession);
    await grant(editor, false, ['collections']);
    await login(editor, editorSession);
    const latest = (await state()).rows[0];
    latest.payload.collections[0].name = 'Новая коллекция';
    latest.payload.items[0].collectionId = latest.payload.collections[0].id;
    latest.payload.items[0].collectionOrder = 0;
    await save(latest.revision, latest.payload);
    latest.payload.items[0].price += 1;
    await assert.rejects(save(latest.revision + 1, latest.payload), /Item fields are read-only/);

    await login(admin, adminSession);
    await grant(editor, true, []);
    await login(editor, editorSession);
    assert.equal((await db.query("select * from studio_users('Admin',0)")).rows.length, 1);
    await login(admin, adminSession);
    await grant(editor, false, []);
    await login(editor, editorSession);
    assert.equal((await state()).rows.length, 0);
    await assert.rejects(db.query('select * from studio_users()'), /Full studio access required/);
    await login(admin, '00000000-0000-4000-8000-000000000099');
    await assert.rejects(db.query('select * from studio_users()'), /Full studio access required/);
  } finally {
    await db.close();
  }
});
