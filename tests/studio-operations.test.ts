import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('studio lists only published content, records withdrawals and restricts wallet history to full access', async () => {
  const db = new PGlite();
  const owner = '00000000-0000-4000-8000-000000000001';
  const hiddenOwner = '00000000-0000-4000-8000-000000000002';
  const entry = '00000000-0000-4000-8000-000000000003';
  const collection = '00000000-0000-4000-8000-000000000004';
  try {
    await db.exec(`
      create role authenticated; create role anon;
      create schema auth; create schema tinyme_interests; create schema tinyme_studio_private;
      grant usage on schema tinyme_studio_private to authenticated;
      create function auth.uid() returns uuid language sql as $$select '${owner}'::uuid$$;
      create function tinyme_studio_private.current_access() returns jsonb language sql as $$
        select jsonb_build_object('full', current_setting('test.access',true)='full')
      $$;
      create table community_profiles(user_id uuid primary key,name text,is_public boolean);
      create table product_selections(id uuid primary key,user_id uuid,title text,description text,is_public boolean);
      create table tinyme_interests.entries(id uuid primary key,owner uuid,entry jsonb,shared boolean);
      create table wallet_ledger(id uuid primary key,user_id uuid,delta bigint,balance_after bigint,created_at timestamptz);
      create table studio_activity_log(action text);
      insert into community_profiles values ('${owner}','Мира',true),('${hiddenOwner}','Иван',false);
      insert into product_selections values ('${collection}','${owner}','Кино','Фильмы',true);
      insert into tinyme_interests.entries values
        ('${entry}','${owner}','{"title":"Книга","caption":"Заметка","shared":true}',true),
        (gen_random_uuid(),'${owner}','{"title":"Личная запись"}',false),
        (gen_random_uuid(),'${hiddenOwner}','{"title":"Скрытый профиль"}',true);
      insert into wallet_ledger values (gen_random_uuid(),'${owner}',5,5,now()),(gen_random_uuid(),'${owner}',-3,2,now());
    `);
    await db.exec(await readFile(new URL('../supabase/migrations/20261210170000_studio_community_operations.sql',import.meta.url),'utf8'));
    const interests = "select * from studio_publications('interest','',0)";
    const withdraw = `select studio_unpublish('interest','${entry}')`;
    const wallet = "select delta::int, balance_after::int from studio_wallet_activity('мира','debit',0)";
    await db.exec('set role anon');
    await assert.rejects(db.query(interests), /permission denied/);
    await db.exec("reset role; set role authenticated; set test.access='partial'");
    for (const sql of [interests,withdraw,wallet]) await assert.rejects(db.query(sql), /Full studio access required/);
    await db.exec("set test.access='full'");
    assert.deepEqual((await db.query<{id:string}>(interests)).rows.map(r=>r.id),[entry]);
    assert.deepEqual((await db.query(wallet)).rows,[{delta:-3,balance_after:2}]);
    assert.deepEqual((await db.query("select title from studio_publications('selection','мир',0)")).rows,[{title:'Кино'}]);
    await db.query(withdraw);
    await assert.rejects(db.query(withdraw),/no longer public/);
    await db.query(`select studio_unpublish('selection','${collection}')`);
    assert.equal((await db.query(interests)).rows.length,0);
    await db.exec('reset role');
    assert.equal((await db.query("select action from studio_activity_log")).rows.length,2);
    assert.deepEqual((await db.query("select shared,entry->>'caption' as caption from tinyme_interests.entries where id=$1",[entry])).rows,[{shared:false,caption:'Заметка'}]);
    assert.equal((await db.query<{is_public:boolean}>('select is_public from product_selections')).rows[0].is_public,false);
  } finally {
    await db.close();
  }
});
