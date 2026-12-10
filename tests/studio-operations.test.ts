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
    await db.exec(`
      alter table community_profiles add column bio text default '';
      create table catalog_items(id text primary key,name text);
      create table product_reviews(id uuid primary key,user_id uuid,product_id text,rating integer,body text);
      create table review_comments(id uuid primary key,user_id uuid,review_id uuid references product_reviews on delete cascade,body text);
      create table tinyme_interests.responses(id uuid primary key,author uuid,name text,entry uuid,body text,liked boolean);
      insert into catalog_items values ('lamp','Лампа');
      insert into product_reviews values ('${collection}','${owner}','lamp',5,'Свет');
      insert into review_comments values ('${entry}','${hiddenOwner}','${collection}','Привет');
      insert into tinyme_interests.responses values ('${entry}','${owner}','Мира','${entry}','Ответ',false);
    `);
    await db.exec(await readFile(new URL('../supabase/migrations/20261210171000_studio_public_content.sql',import.meta.url),'utf8'));
    await db.exec("set role authenticated; set test.access='partial'");
    const readContent = (type:string) => db.query('select * from studio_public_content($1,\'\',0)',[type]);
    const moderate = (kind:string,id:string) => db.query('select studio_moderate_content($1,$2)',[kind,id]);
    await assert.rejects(readContent('review'),/Full studio access required/);
    await assert.rejects(moderate('profile',owner),/Full studio access required/);
    await db.exec("set test.access='full'");
    for (const kind of ['profile','review','reviewComment']) assert.equal((await readContent(kind)).rows.length,1);
    assert.equal((await readContent('interestComment')).rows.length,0);
    await assert.rejects(moderate('interestComment',entry),/no longer available/);
    await moderate('reviewComment',entry);
    await moderate('review',collection);
    await moderate('profile',owner);
    for (const kind of ['profile','review','reviewComment']) assert.equal((await readContent(kind)).rows.length,0);
  } finally {
    await db.close();
  }
});
