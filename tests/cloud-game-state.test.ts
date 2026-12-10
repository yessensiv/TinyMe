import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { catalog, type RoomData } from '../domain/model';
import { initialProgress, parseProgress, progressCommand, skillTemplates } from '../domain/progress';

test('cloud game state belongs to each account and purchases use the published price', async () => {
  const db = new PGlite();
  const owner = randomUUID();
  const other = randomUUID();
  const session = randomUUID();
  const otherSession = randomUUID();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create schema auth;
      create table auth.users (id uuid primary key, email text, created_at timestamptz, updated_at timestamptz,
        banned_until timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb);
      create table auth.sessions (id uuid primary key, user_id uuid references auth.users on delete cascade, not_after timestamptz);
      create function auth.jwt() returns jsonb language sql stable as $$ select current_setting('request.jwt.claims',true)::jsonb $$;
      create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt()->>'sub')::uuid $$;
      grant usage on schema auth to authenticated;
      create schema storage;
      create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
      create table storage.objects (bucket_id text, name text);
      alter table storage.objects enable row level security;
      grant usage on schema storage to authenticated;
      grant select,insert on storage.objects to authenticated;
    `);
    for (const file of [
      '001_core.sql', '002_wallet_ordering.sql', '20261023194515_furnished_studio.sql',
      '20261024064821_room_appearance.sql', '20261024065247_furniture_color.sql', '20261024081200_quiet_evening_collection.sql',
      '20261024082200_tabletop_placement.sql', '20261024084930_shelf_surfaces.sql', '20261024085957_gaming_collection.sql',
      '20261024095742_background_sessions.sql', '202611300001_studio_collections.sql', '202612030001_shared_studio_catalog.sql',
      '20261203045250_studio_access_roles.sql', '20261203052118_cloud_game_state.sql',
      '20261203053815_player_preferences.sql', '20261203060000_studio_permissions_and_user_removal.sql',
      '20261203111012_protect_studio_owner.sql',
    ]) {
      await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), 'utf8'));
    }
    await db.query("insert into auth.users(id,raw_app_meta_data) values ($1,'{\"role\":\"admin\"}'),($2,'{}')", [owner, other]);
    await db.query('insert into tinyme_studio_private.owner (user_id) values ($1)', [owner]);
    await db.query('insert into auth.sessions(id,user_id) values ($1,$2),($3,$4)', [session, owner, otherSession, other]);
    await db.exec(`
      update studio_catalog_state set payload=jsonb_set(jsonb_set(payload,'{settings,startingCoins}','100'),'{settings,reward}','3');
      update studio_catalog_state set payload=jsonb_set(payload,'{settings,discounts}',
        '[{"target":"item:plant-monstera","percent":20,"startsAt":"","endsAt":""}]');
    `);
    const login = async (id: string) => {
      await db.exec('reset role; set role authenticated');
      await db.query("select set_config('request.jwt.claims',$1,false)", [
        JSON.stringify({ sub:id, session_id: id === owner ? session : otherSession, user_metadata:{name:'Тест'} }),
      ]);
    };
    const bootstrap = async () => (await db.query<{ data: RoomData }>('select bootstrap() as data')).rows[0].data;
    const command = async (kind: string, payload: object, operation = randomUUID()) =>
      (await db.query<{ data: RoomData }>('select room_command($1,$2,$3) as data', [operation,kind,JSON.stringify(payload)])).rows[0].data;
    const preferencePatch = (id: string, changes: object) =>
      db.query('select patch_player_preferences($1,$2)', [id, JSON.stringify(changes)]);

    await login(owner);
    const starter = await bootstrap();
    assert.equal(starter.items.length, 10);
    assert.equal(starter.balance, 100);
    const catalogPrice = Number((await db.query<{ price: number }>(`
      select (item->>'price')::integer as price from studio_catalog_state,
        jsonb_array_elements(payload->'items') item where scope='storefront' and item->>'id'='plant-monstera'
    `)).rows[0].price);
    const price = Math.max(1, Math.round(catalogPrice * .8));
    const purchase = { productId: 'plant-monstera', price };
    const operation = randomUUID();
    await assert.rejects(command('purchase', { ...purchase, price: 0 }), /PRICE_CHANGED/);
    const purchased = await command('purchase', purchase, operation);
    assert.equal(purchased.balance, 100 - price);
    assert.equal(purchased.items.length, 11);
    assert.deepEqual(await command('purchase', purchase, operation), purchased);
    const item = purchased.items.find(value => value.x === null)!;
    const placed = await command('place', { id: item.id, revision: purchased.revision, x: 5, y: 8, rotation: 0 });
    assert.equal(placed.items.find(value => value.id === item.id)?.x, 5);
    await assert.rejects(command('remove', { id: item.id, revision: purchased.revision }), /ROOM_VERSION_CONFLICT/);
    assert.deepEqual(await bootstrap(), placed);

    const at = '2026-12-09T10:00:00Z';
    const profile = progressCommand(initialProgress(), { kind: 'addSkill', id: 'learn', draft: skillTemplates[0] });
    const planned = progressCommand(profile, { kind: 'addTask', id: 'step', at, draft: {
      title: 'Разобрать цикл', skillId: 'learn', difficulty: 'easy', dueDate: '', description: '', criterion: 'Приведу пример', reviewMode: 'ai_text',
    } });
    await db.query("select save_player_state('progress',0,$1)", [JSON.stringify(planned)]);
    const confirmed = progressCommand(planned, { kind: 'completeTask', id: 'step', minutes: null, at, reviewSummary: 'Ты привёл пример цикла.' });
    await db.query("select save_player_state('progress',1,$1)", [JSON.stringify(confirmed)]);
    const persisted = (await db.query<{ value: unknown }>("select value from player_saves where section='progress'")).rows[0].value;
    assert.deepEqual(parseProgress(JSON.stringify(persisted)), confirmed);
    await db.query("select save_player_state('music',0,$1)", [JSON.stringify({ volume: .55 })]);
    assert.equal((await db.query("select value from player_saves where section='preferences'")).rows.length, 0);
    await preferencePatch(owner, { theme: 'light', lighting: 'night' });
    await preferencePatch(owner, { rain: { enabled: true, sound: true }, residentLook: { hair: 'bob' } });
    await assert.rejects(preferencePatch(owner, { balance: 20 }), /Invalid preferences/);
    await assert.rejects(db.query("select save_player_state('progress',0,'{}')"), /PLAYER_SAVE_CONFLICT/);
    await db.exec("insert into studio_activity_log(action) values ('Проверка')");
    assert.deepEqual((await db.query('select actor,action from studio_activity_log order by id')).rows, [{ actor:'Тест', action:'Проверка' }]);
    await db.exec("insert into studio_audio_tracks values ('workshop-track:visible','{\"id\":\"workshop-track:visible\"}','visible',true), ('workshop-track:draft','{\"id\":\"workshop-track:draft\"}','draft',false)");
    await db.exec("insert into storage.objects values ('tinyme-studio-audio','visible'),('tinyme-studio-audio','draft')");

    await login(other);
    assert.equal((await db.query('select value from player_saves')).rows.length, 0);
    await assert.rejects(preferencePatch(owner, { theme: 'dark' }), /Invalid account/);
    await preferencePatch(other, { theme: 'dark', season: 'winter' });
    assert.equal((await db.query('select action from studio_activity_log')).rows.length, 0);
    assert.deepEqual((await db.query('select name from storage.objects')).rows, [{ name:'visible' }]);
    const otherStarter = await bootstrap();
    assert.equal(otherStarter.items.length, 10);
    assert.equal(otherStarter.balance, 100);
    await assert.rejects(command('remove', { id: item.id, revision: otherStarter.revision }), /NOT_FOUND/);
    await login(owner);
    assert.equal((await db.query('select value from player_saves')).rows.length, 3);
    assert.deepEqual((await db.query("select value from player_saves where section='preferences'")).rows, [{
      value: { theme: 'light', lighting: 'night', rain: { enabled: true, sound: true }, residentLook: { hair: 'bob' } },
    }]);
    assert.equal((await bootstrap()).balance, 100 - price);
    const remove = (id: string) => db.query('select remove_studio_user($1)', [id]);
    await assert.rejects(remove(owner), /Cannot delete your own account/);
    const ordinaryUser = randomUUID();
    await db.exec('reset role');
    await db.query("insert into auth.users(id, raw_app_meta_data) values ($1, '{}')", [ordinaryUser]);
    await assert.rejects(db.query('delete from auth.users where id=$1', [owner]), /owner_user_id_fkey/);
    await login(owner);
    await db.query("select set_studio_user_access($1,true,'{}')", [other]);
    await login(other);
    const protectedOwner = await db.query('select id, full_access, is_owner from studio_users() where is_owner');
    assert.deepEqual(protectedOwner.rows, [{ id: owner, full_access: true, is_owner: true }]);
    await assert.rejects(db.query("select set_studio_user_access($1,false,'{}')", [owner]), /Workshop owner access is protected/);
    await assert.rejects(db.query('select studio_user_removal_files($1)', [owner]), /Workshop owner account is protected/);
    await assert.rejects(remove(owner), /Workshop owner account is protected/);
    await remove(ordinaryUser);
    assert.equal((await db.query('select * from studio_users() where id=$1', [ordinaryUser])).rows.length, 0);
    await login(owner);
    await db.query("select set_studio_user_access($1,false,array['music','settings'])", [other]);
    await login(other);
    await db.exec("select assign_studio_audio_playlist(array['workshop-track:draft'],'test')");
    const track = await db.query("select metadata->>'playlistId' as playlist from studio_audio_tracks where id='workshop-track:draft'");
    assert.deepEqual(track.rows, [{ playlist: 'test' }]);
    const latest = await db.query<{ revision: number; payload: Record<string, unknown> }>(
      "select revision,payload from studio_catalog_state where scope='editor'",
    );
    const { revision, payload } = latest.rows[0];
    const settings = { ...payload.settings as Record<string, unknown>, startingCoins: 75, socialRewards: {visit: 7, reply: 0} };
    await db.query('select save_studio_catalog($1,$2)', [revision, JSON.stringify({ ...payload, settings })]);
    await assert.rejects(db.query('select save_studio_catalog($1,$2)', [
      revision + 1, JSON.stringify({ ...payload, settings, categories: [] }),
    ]), /Catalog section is read-only/);
    await assert.rejects(remove(owner), /Full studio access required/);
    await db.exec('reset role');
    await db.exec(await readFile(new URL('../supabase/community.sql',import.meta.url),'utf8'));
    await db.exec(await readFile(new URL('../supabase/migrations/20261209172208_interest_shelves.sql',import.meta.url),'utf8'));
    for (const file of ['202612100001_social_rewards.sql','20261210120000_public_room_layout.sql','20261210130000_action_rewards.sql']) {
      await db.exec(await readFile(new URL('../supabase/migrations/' + file, import.meta.url), 'utf8'));
    }
    await db.query("insert into community_profiles(user_id,name,is_public) values ($1,'Alice',true)",[owner]);
    await login(owner);
    await db.exec('reset role');
    const activitySession = randomUUID();
    await db.query("update accounts set session_id=$1,last_at=clock_timestamp()-interval '61 seconds' where user_id=$2", [activitySession,owner]);
    await login(owner);
    const reward = await db.query<{ result: {balance:number} }>("select activity($1,$2,'beat',1) as result", [randomUUID(),activitySession]);
    assert.equal(reward.rows[0].result.balance, 100 - price);

    const entryId=randomUUID();
    const change=async(action:object)=>(await db.query<{coins:number}>('select interest_change($1) as coins',[JSON.stringify(action)])).rows[0].coins;
    const entry={id:entryId,category:'Кино и ТВ',medium:'Фильм',title:'Кино',caption:'Вместе',shared:true};
    assert.equal(await change({type:'save',entry}),5);
    assert.equal(await change({type:'save',entry}),0);
    const tape=await command('purchase',{productId:'vhs-shelf',price:5});
    assert.ok(tape.items.some(i=>i.productId==='vhs-shelf'));
    await assert.rejects(db.query("select interest_music_prize('record-gold')"),/Недостаточно/);
    await db.query("update player_saves set value=jsonb_build_object('stats',jsonb_build_array(jsonb_build_object('day',current_date,'seconds',6000000))) where section='music'");
    await db.query("select interest_music_prize('record-gold')");
    await db.query("select interest_music_prize('record-gold')");
    assert.equal((await bootstrap()).items.filter(i=>i.productId==='record-gold').length,1);
    await login(other);
    assert.equal(await change({type:'visit',owner}),7);
    assert.equal(await change({type:'visit',owner}),0);
    assert.equal(await change({type:'reply',id:randomUUID(),entry:entryId,body:'Отличный фильм'}),0);
    await assert.rejects(change({type:'save',entry}),/Чужая запись/);
    await login(owner);
    await change({type:'save',entry:{...entry,shared:false}});
    await login(other);
    const hidden=(await db.query<{data:{entries:unknown[];responses:unknown[]}}>('select interest_shelf($1) as data',[owner])).rows[0].data;
    assert.equal(hidden.entries.length,0);
    assert.equal(hidden.responses.length,0);
    await db.exec('reset role');
    const privateFile = other + '/test-audio';
    const repairModels = await readFile(new URL('../supabase/migrations/20261210130500_repair_catalog_models.sql', import.meta.url), 'utf8');
    await db.exec(repairModels);
    const modelRevision = (await db.query("select revision from studio_catalog_state where scope='editor'")).rows;
    await db.exec(repairModels);
    assert.deepEqual((await db.query("select revision from studio_catalog_state where scope='editor'")).rows, modelRevision);
    for (const scope of ['editor', 'storefront']) {
      const shapes = await db.query<{id:string; kind:string}>(
        "select i->>'id' as id, i->>'kind' as kind from studio_catalog_state,jsonb_array_elements(payload->'items') i where scope=$1",
        [scope],
      );
      const kinds = new Map(shapes.rows.map(i => [i.id, i.kind]));
      assert.equal(kinds.get('plant-monstera'), 'plant');
      assert.equal(kinds.get('piano-nocturne'), 'piano');
      assert.equal(kinds.get('aquarium-lagoon'), 'aquarium');
      assert.equal(kinds.get('clock-pendulum'), 'pendulum-clock');
    }
    await login(other);
    const withClock = await command('purchase', {productId:'clock-pendulum', price:32});
    const clock = withClock.items.find(i => i.productId === 'clock-pendulum')!;
    assert.equal(clock.workshopProduct?.kind, 'pendulum-clock');
    await command('place', {id:clock.id, revision:withClock.revision, x:5, y:8, rotation:90});
    assert.equal((await bootstrap()).items.find(i => i.id === clock.id)?.rotation, 90);
    await db.exec('reset role');
    await db.exec(await readFile(new URL('../supabase/migrations/20261210130600_add_room_furniture_and_decor.sql', import.meta.url), 'utf8'));
    await db.query('update accounts set balance=150 where user_id=$1', [other]);
    await login(other);
    for (const productId of ['bench-willow','cabinet-glass','globe-meridian','easel-plein-air']) {
      const model = catalog.find(p => p.id === productId)!;
      const before = await bootstrap();
      const bought = await command('purchase', {productId, price:model.price});
      assert.equal(bought.balance, before.balance-model.price);
      const item = bought.items.find(i => i.productId === productId)!;
      assert.equal(item.workshopProduct?.kind, model.kind);
      await command('place', {id:item.id, revision:bought.revision, x:9, y:10, rotation:90});
      const reloaded = await bootstrap();
      const placedItem = reloaded.items.find(i => i.id === item.id)!;
      assert.deepEqual([placedItem.x, placedItem.y, placedItem.rotation], [9,10,90]);
      await command('remove', {id:item.id, revision:reloaded.revision});
    }
    await db.exec('reset role');
    await db.query("insert into storage.objects values ('myroom-music',$1)", [privateFile]);
    await login(owner);
    const files = await db.query('select studio_user_removal_files($1) as names', [other]);
    assert.deepEqual(files.rows, [{ names: [privateFile] }]);
    await assert.rejects(remove(other), /Private audio still exists/);
    await db.exec('reset role');
    await db.query("delete from storage.objects where bucket_id='myroom-music' and name=$1", [privateFile]);
    await login(owner);
    await remove(other);
    assert.equal((await db.query('select * from studio_users()')).rows.length, 1);
    await login(other);
    assert.deepEqual((await db.query('select value from player_saves')).rows, []);
    await assert.rejects(db.query('select * from studio_users()'), /Full studio access required/);
  } finally {
    await db.close();
  }
});
