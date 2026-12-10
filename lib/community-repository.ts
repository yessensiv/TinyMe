import { applyCommunityAction, initialCommunity, type Actor, type CommunityAction, type CommunityState } from '@/domain/community';
import { communityClient, communityCloud } from './community-client';
import { loadPublishedProducts, saveActiveStudio } from './studio-catalog';
import { browserId } from './browser-id';
import {groupBase,readStudio,studioProducts,studioKey} from '@/domain/studio';
import { catalog } from '@/domain/model';
import { readWorkshopProducts } from '@/domain/workshop-catalog';
import { normalizeProfileDetails } from '@/domain/social-profile';

export const communityKey='tinyme:community:v1';
export const communityEvent='tinyme:community-change';
export { communityClient, communityCloud };
export function readLocalCommunity(storage: Pick<Storage,'getItem'>): CommunityState {
  const raw=storage.getItem(communityKey);
  const state:CommunityState=raw?JSON.parse(raw):initialCommunity();
  if(state.version!==1||!['products','profiles','reviews','comments','likes','selections','cart','favorites'].every(key=>Array.isArray(state[key as keyof CommunityState])))throw Error('Не удалось прочитать каталог. Сохранённые данные не изменены.');
  if(storage.getItem(studioKey)){
    const studio=readStudio(storage), reserved=new Set([...catalog.map(p=>p.id),...studio.items.map(i=>i.id)]);
    const custom=state.products.filter(p=>!reserved.has(p.id)&&!p.id.startsWith('workshop:'));
    state.products=[...custom,...studioProducts(studio).map(p=>({...p,archived:false}))];
    return state;
  }
  const workshop = readWorkshopProducts(storage);
  state.products = state.products.filter(p => !p.id.startsWith('workshop:'));
  state.products.push(...workshop.map(p => ({ ...p, description: 'Вещь из мастерской TinyMe.', archived: false })));
  return state;
}
export function writeLocalCommunity(storage: Pick<Storage,'getItem'|'setItem'>, actor: Actor|null, action: CommunityAction) {
  const state=applyCommunityAction(readLocalCommunity(storage),actor,action);
  const products = state.products.filter(p => !p.id.startsWith('workshop:'));
  storage.setItem(communityKey,JSON.stringify({ ...state, products }));
  return state;
}
type Row=Record<string,unknown>;
const value=(r:Row,k:string)=>String(r[k]??'');
let cloudCatalog: {
  source: Awaited<ReturnType<typeof loadPublishedProducts>>;
  products: CommunityState['products'];
} | undefined;

export async function loadCloudCatalog() {
  const source = await loadPublishedProducts();
  if (cloudCatalog?.source !== source) {
    cloudCatalog = { source, products: source.map(product => ({ ...product, archived: false })) };
  }
  return cloudCatalog.products;
}
const communityTables = ['community_profiles','product_reviews','review_comments','review_likes','product_selections','selection_products','shopping_cart','product_favorites','review_comment_likes'] as const;

async function loadCommunityRows(owner: string | null): Promise<Row[][]> {
  const client=communityClient;if(!client)throw Error('Для общей базы настройте Supabase URL и публичный ключ.');
  const snapshot = await client.rpc('community_snapshot');
  if (!snapshot.error) {
    const data = snapshot.data as { viewer: string | null } & Record<typeof communityTables[number], Row[]>;
    if (data.viewer !== owner) throw Error('Аккаунт изменился. Обновляем данные сообщества.');
    const rows = communityTables.map(table => data[table]);
    // Use the existing paged read when any table reaches the snapshot limit.
    if (rows.every(entries => entries.length < 1000)) return rows;
  } else if (snapshot.error.code !== 'PGRST202') {
    throw Error(`Не удалось открыть общую базу: ${snapshot.error.message}`);
  }

  return Promise.all(communityTables.map(async table=>{
    const personal = table === 'shopping_cart' || table === 'product_favorites';
    if (personal && !owner) return [];
    const rows:Row[]=[];
    for(let from=0;from<10000;from+=1000){
      const keys=table==='selection_products'?['selection_id','product_id']:table==='review_comment_likes'?['comment_id','user_id']:table==='review_likes'?['review_id','user_id']:personal?['product_id']:table==='community_profiles'?['user_id']:['id'];
      let query=client.from(table).select('*').range(from,from+999);
      if (personal) query = query.eq('user_id', owner!);
      for(const key of keys)query=query.order(key);
      const result=await query;
      if (result.error) throw Error(`Не удалось открыть общую базу: ${result.error.message}`);
      rows.push(...result.data);if(result.data.length<1000)break;
    }
    if (rows.length >= 10000) throw Error('Каталог превышает текущий лимит загрузки. Требуется постраничная загрузка.');
    return rows;
  }));
}

export async function loadCloudCommunity(owner: string | null): Promise<CommunityState> {
  const [products, rows, social] = await Promise.all([loadCloudCatalog(), loadCommunityRows(owner), communityClient!.rpc('profile_social_snapshot')]);
  if(social.error&&social.error.code!=='PGRST202')throw Error(`Не удалось загрузить профили: ${social.error.message}`);
  const [profiles,reviews,comments,likes,selections,entries,cart,favorites,commentLikes] = rows;
  const enriched = social.data as {profiles:Row[];follows:Row[]}|null;
  const likesByComment = new Map<string,string[]>();
  for (const row of commentLikes) {
    const id=value(row,'comment_id');
    if (!likesByComment.has(id)) likesByComment.set(id,[]);
    likesByComment.get(id)!.push(value(row,'user_id'));
  }
  const productsBySelection = new Map<string, string[]>();
  for (const entry of entries) {
    const id = value(entry, 'selection_id');
    const ids = productsBySelection.get(id) ?? [];
    ids.push(value(entry, 'product_id'));
    productsBySelection.set(id, ids);
  }
  return {version:1,
    products,
    profiles:(enriched?.profiles??profiles).map(p=>({id:value(p,'user_id'),name:value(p,'name'),bio:value(p,'bio'),public:!!p.is_public,avatar:value(p,'avatar'),cover:value(p,'cover'),username:value(p,'username'),location:value(p,'location'),website:value(p,'website'),status:value(p,'status')})),
    follows:(enriched?.follows??[]).map(f=>({followerId:value(f,'follower_id'),followingId:value(f,'following_id')})),
    reviews:reviews.map(r=>({id:value(r,'id'),productId:value(r,'product_id'),userId:value(r,'user_id'),name:value(r,'author_name'),rating:Number(r.rating),text:value(r,'body'),createdAt:value(r,'created_at')})),
    comments:comments.map(r=>({id:value(r,'id'),reviewId:value(r,'review_id'),userId:value(r,'user_id'),name:value(r,'author_name'),parentId:value(r,'parent_id')||undefined,likes:likesByComment.get(value(r,'id')),pinned:!!r.pinned,authorHeart:!!r.authorHeart,text:value(r,'body'),createdAt:value(r,'created_at')})),
    likes:likes.map(r=>({reviewId:value(r,'review_id'),userId:value(r,'user_id')})),
    selections:selections.map(r=>({id:value(r,'id'),userId:value(r,'user_id'),title:value(r,'title'),description:value(r,'description'),public:!!r.is_public,productIds:productsBySelection.get(value(r,'id'))??[]})),
    cart:cart.map(r=>({userId:value(r,'user_id'),productId:value(r,'product_id'),quantity:Number(r.quantity)})),
    favorites:favorites.map(r=>({userId:value(r,'user_id'),productId:value(r,'product_id')}))};
}
export async function writeCloudCommunity(state: CommunityState, actor:Actor|null, action:CommunityAction) {
  const client=communityClient;if(!client||!actor)throw Error('Войдите в общий аккаунт.');
  const next = applyCommunityAction(state,actor,action);
  const user_id=actor.id;
  let result;
  switch(action.type){
    case 'product':
    case 'archive':
      await saveActiveStudio(actor.name, 'Обновлена вещь в каталоге', studio => {
        if (action.type === 'archive') {
          const item = studio.items.find(entry => entry.id === action.productId);
          if (!item) throw Error('Вещь больше не доступна.');
          item.isArchived = true;
          return;
        }
        const { category, collection, image, archived, ...product } = action.product;
        let group = studio.categories.find(entry => entry.name === category);
        if (!group) {
          group = { ...groupBase(browserId(), category, studio.categories.length), icon: '◆', color: '#eeb592' };
          studio.categories.push(group);
        }
        const previous = studio.items.find(entry => entry.id === product.id);
        const item = {
          tags: [], isNew: false, limited: false, recommended: false, createdAt: new Date().toISOString(),
          order: studio.items.length, ...previous, ...product, categoryId: group.id,
          collectionId: previous?.collectionId ?? collection ?? null,
          images: image ? [image, ...(previous?.images.slice(1) ?? [])] : [],
          isPublished: previous?.isPublished ?? !archived, isArchived: archived,
        };
        studio.items = previous
          ? studio.items.map(entry => entry.id === item.id ? item : entry)
          : [...studio.items, item];
      });
      return next;
    case 'profile':result=await client.from('community_profiles').upsert({user_id,name:action.name.trim(),bio:action.bio.trim(),is_public:action.public,...normalizeProfileDetails(action)}).select('user_id').single();break;
    case 'follow':result=action.active?await client.from('profile_follows').upsert({follower_id:user_id,following_id:action.userId},{ignoreDuplicates:true}):await client.from('profile_follows').delete().eq('follower_id',user_id).eq('following_id',action.userId);break;
    case 'profileVisibility': {
      const profiles = client.from('community_profiles');
      if (!state.profiles.some(p => p.id === user_id)) {
        const profile = next.profiles.find(p => p.id === user_id)!;
        const inserted = await profiles.insert({ user_id, name: profile.name, bio: '', is_public: action.public });
        if (!inserted.error) return next;
        if (inserted.error.code !== '23505') throw Error(inserted.error.message);
      }
      result = await profiles.update({ is_public: action.public }).eq('user_id', user_id).select('user_id').single();
      break;
    }
    case 'cart':result=action.quantity?await client.from('shopping_cart').upsert({user_id,product_id:action.productId,quantity:action.quantity}).select('product_id').single():await client.from('shopping_cart').delete().eq('user_id',user_id).eq('product_id',action.productId);break;
    case 'favorite':result=action.active?await client.from('product_favorites').upsert({user_id,product_id:action.productId},{ignoreDuplicates:true}):await client.from('product_favorites').delete().eq('user_id',user_id).eq('product_id',action.productId);break;
    case 'review':result=await client.from('product_reviews').upsert({id:action.id,user_id,product_id:action.productId,rating:action.rating,body:action.text.trim()},{onConflict:'user_id,product_id'}).select('id').single();break;
    case 'deleteReview':result=await client.from('product_reviews').delete().eq('id',action.id).eq('user_id',user_id);break;
    case 'comment':result=await client.from('review_comments').insert({id:action.id,user_id,review_id:action.reviewId,parent_id:action.parentId,body:action.text.trim()}).select('id').single();break;
    case 'commentLike':result=action.active?await client.from('review_comment_likes').upsert({user_id,comment_id:action.commentId},{ignoreDuplicates:true}):await client.from('review_comment_likes').delete().eq('comment_id',action.commentId).eq('user_id',user_id);break;
    case 'authorComment':result=await client.rpc('mark_author_comment',{p_source:'review',p_thread:action.reviewId,p_comment:action.commentId,p_mark:action.mark,p_active:action.active});break;
    case 'deleteComment':result=await client.from('review_comments').delete().eq('id',action.id).eq('user_id',user_id);break;
    case 'like':result=action.active?await client.from('review_likes').upsert({user_id,review_id:action.reviewId},{ignoreDuplicates:true}):await client.from('review_likes').delete().eq('review_id',action.reviewId).eq('user_id',user_id);break;
    case 'selection':result=await client.rpc('save_product_selection',{p_id:action.selection.id,p_title:action.selection.title,p_description:action.selection.description,p_public:action.selection.public,p_products:action.selection.productIds});break;
    case 'deleteSelection':result=await client.from('product_selections').delete().eq('id',action.id).eq('user_id',user_id);break;
  }
  if(result?.error){
    if(action.type==='profile'&&result.error.code==='23505')throw Error('Это имя пользователя уже занято. Выбери другое.');
    throw Error(result.error.message);
  }
  return next;
}
