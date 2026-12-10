import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {applyCommunityAction,initialCommunity} from '../domain/community';
import {normalizeProfileDetails,profileCrop,validProfileImage} from '../domain/social-profile';

const alice={id:'alice',name:'Alice',admin:false},bob={id:'bob',name:'Bob',admin:false};
const image='data:image/webp;base64,YQ==';
test('profile media, details and followers persist while visibility changes keep all photos',()=>{
  let state=applyCommunityAction(initialCommunity(),alice,{type:'profile',name:'Alice',bio:'Books',public:true,avatar:image,cover:image,username:'alice',location:'Astana',website:'example.org',status:'Hello'});
  state=applyCommunityAction(state,bob,{type:'follow',userId:alice.id,active:true});
  state=applyCommunityAction(state,bob,{type:'follow',userId:alice.id,active:true});
  assert.equal(state.follows?.length,1);
  state=applyCommunityAction(state,alice,{type:'profileVisibility',public:false});
  state=JSON.parse(JSON.stringify(state));
  assert.equal(state.profiles[0].avatar,image);assert.equal(state.profiles[0].website,'https://example.org/');
  assert.throws(()=>applyCommunityAction(state,alice,{type:'follow',userId:alice.id,active:true}),/себя/);
  assert.throws(()=>applyCommunityAction(state,bob,{type:'profile',name:'Bob',bio:'',public:true,username:'alice'}),/занято/);
  state=applyCommunityAction(state,bob,{type:'follow',userId:alice.id,active:false});assert.equal(state.follows?.length,0);
  state=applyCommunityAction(state,alice,{type:'profile',name:'Alice',bio:'Updated',public:true});assert.equal(state.profiles[0].avatar,image);
  state=applyCommunityAction(state,alice,{type:'profile',name:'Alice',bio:'Updated',public:true,avatar:''});assert.equal(state.profiles[0].avatar,'');
});
test('profile validation rejects unsafe URLs, SVG, oversized photos and normalizes handles',()=>{
  assert.deepEqual(normalizeProfileDetails({username:' Alice_01 '}),{username:'alice_01'});
  for(const website of ['javascript:alert(1)','https://name:password@example.com'])assert.throws(()=>normalizeProfileDetails({website}));
  assert.throws(()=>normalizeProfileDetails({avatar:'data:image/svg+xml;base64,YQ=='}));
  assert.equal(validProfileImage('data:image/webp;base64,'+'a'.repeat(90000),'avatar'),false);
  assert.throws(()=>normalizeProfileDetails({username:'ab'}));
});
test('avatar and cover crops keep the exact aspect ratio and never go outside source pixels',()=>{
  for(const aspect of [1,3])for(const [w,h] of [[2000,1000],[800,1600],[1,1]])for(const zoom of [1,2,3])for(const x of [-1,0,1]){
    const crop=profileCrop(w,h,aspect,zoom,x,-x);
    assert.ok(crop.x>=0&&crop.y>=0&&crop.x+crop.w<=w+.001&&crop.y+crop.h<=h+.001);
    assert.ok(Math.abs(crop.w/crop.h-aspect)<.001);
  }
});
test('profile SQL keeps private photos private and only lets an actor change its own profile and follows',async()=>{
  const db=new PGlite(),a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002';
  try{
    await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;grant usage on schema auth to anon,authenticated;`);
    for(const file of ['migrations/001_core.sql','community.sql','migrations/20261210104033_social_profile_photos_and_follows.sql'])await db.exec(await readFile(new URL('../supabase/'+file,import.meta.url),'utf8'));
    await db.exec(`insert into auth.users values('${a}'),('${b}');insert into community_profiles(user_id,name,is_public,avatar,username)values('${a}','Alice',true,'${image}','alice'),('${b}','Bob',false,'${image}','bob');`);
    const role=async(id?:string)=>{await db.exec(`reset role;set role ${id?'authenticated':'anon'}`);await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id??'']);};
    await role();let result=await db.query<{data:{profiles:{user_id:string;avatar:string}[]}}>('select profile_social_snapshot() as data');assert.equal(result.rows[0].data.profiles.length,1);assert.equal(result.rows[0].data.profiles[0].avatar,image);
    await assert.rejects(db.exec(`insert into profile_follows values('${b}','${a}',now())`));
    await role(b);await db.exec(`insert into profile_follows(follower_id,following_id)values('${b}','${a}')`);
    await assert.rejects(db.exec(`insert into profile_follows(follower_id,following_id)values('${a}','${b}')`));
    await db.exec(`update community_profiles set avatar='' where user_id='${a}'`);
    await assert.rejects(db.exec(`update community_profiles set username='alice' where user_id='${b}'`));
    await role(a);await assert.rejects(db.exec(`insert into profile_follows(follower_id,following_id)values('${a}','${b}')`));
    await db.exec(`delete from profile_follows where follower_id='${b}'`);
    assert.equal((await db.query<{n:number}>('select count(*)::integer as n from profile_follows')).rows[0].n,1);
    assert.equal((await db.query<{avatar:string}>('select avatar from community_profiles')).rows[0].avatar,image);
    await role(b);await db.exec('delete from profile_follows');assert.equal((await db.query<{n:number}>('select count(*)::integer as n from profile_follows')).rows[0].n,0);
  }finally{await db.close();}
});
