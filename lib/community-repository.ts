import { applyCommunityAction, initialCommunity, type Actor, type CommunityAction, type CommunityState } from '@/domain/community';
import { communityClient, communityCloud } from './community-client';
import { loadPublishedProducts, saveActiveStudio } from './studio-catalog';
import { browserId } from './browser-id';
import {groupBase,readStudio,studioProducts,studioKey} from '@/domain/studio';
import { catalog } from '@/domain/model';
import { readWorkshopProducts } from '@/domain/workshop-catalog';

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
export async function loadCloudCatalog() {
  return (await loadPublishedProducts()).map(product => ({ ...product, archived: false }));
}
export async function loadCloudCommunity(includeAccountData: boolean):Promise<CommunityState> {
  const client=communityClient;if(!client)throw Error('Для общей базы настройте Supabase URL и публичный ключ.');
  const tables=['community_profiles','product_reviews','review_comments','review_likes','product_selections','selection_products','shopping_cart','product_favorites'];
  const [products,result] = await Promise.all([loadCloudCatalog(), Promise.all(tables.map(async table=>{
    if (!includeAccountData && (table === 'shopping_cart' || table === 'product_favorites')) {
      return { data: [], error: null };
    }
    const rows:Row[]=[];
    for(let from=0;from<10000;from+=1000){
      const keys=table==='selection_products'?['selection_id','product_id']:table==='review_likes'?['review_id','user_id']:['shopping_cart','product_favorites'].includes(table)?['user_id','product_id']:table==='community_profiles'?['user_id']:['id'];
      let query=client.from(table).select('*').range(from,from+999);
      for(const key of keys)query=query.order(key);
      const result=await query;if(result.error)return {data:rows,error:result.error};
      rows.push(...result.data);if(result.data.length<1000)break;
    }
    return {data:rows,error:null};
  }))]);
  const failure=result.find(r=>r.error)?.error;if(failure)throw Error(`Не удалось открыть общую базу: ${failure.message}`);
  if(result.some(r=>(r.data?.length??0)>=10000))throw Error('Каталог превышает текущий лимит загрузки. Требуется постраничная загрузка.');
  const [profiles,reviews,comments,likes,selections,entries,cart,favorites]=result.map(r=>(r.data??[]) as Row[]);
  return {version:1,
    products,
    profiles:profiles.map(p=>({id:value(p,'user_id'),name:value(p,'name'),bio:value(p,'bio'),public:!!p.is_public})),
    reviews:reviews.map(r=>({id:value(r,'id'),productId:value(r,'product_id'),userId:value(r,'user_id'),rating:Number(r.rating),text:value(r,'body'),createdAt:value(r,'created_at')})),
    comments:comments.map(r=>({id:value(r,'id'),reviewId:value(r,'review_id'),userId:value(r,'user_id'),text:value(r,'body'),createdAt:value(r,'created_at')})),
    likes:likes.map(r=>({reviewId:value(r,'review_id'),userId:value(r,'user_id')})),
    selections:selections.map(r=>({id:value(r,'id'),userId:value(r,'user_id'),title:value(r,'title'),description:value(r,'description'),public:!!r.is_public,productIds:entries.filter(e=>e.selection_id===r.id).map(e=>value(e,'product_id'))})),
    cart:cart.map(r=>({userId:value(r,'user_id'),productId:value(r,'product_id'),quantity:Number(r.quantity)})),
    favorites:favorites.map(r=>({userId:value(r,'user_id'),productId:value(r,'product_id')}))};
}
export async function writeCloudCommunity(state: CommunityState, actor:Actor|null, action:CommunityAction) {
  const client=communityClient;if(!client||!actor)throw Error('Войдите в общий аккаунт.');
  applyCommunityAction(state,actor,action);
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
      return;
    case 'profile':result=await client.from('community_profiles').upsert({user_id,name:action.name.trim(),bio:action.bio.trim(),is_public:action.public}).select('user_id').single();break;
    case 'cart':result=action.quantity?await client.from('shopping_cart').upsert({user_id,product_id:action.productId,quantity:action.quantity}).select('product_id').single():await client.from('shopping_cart').delete().eq('user_id',user_id).eq('product_id',action.productId);break;
    case 'favorite':result=action.active?await client.from('product_favorites').upsert({user_id,product_id:action.productId},{ignoreDuplicates:true}):await client.from('product_favorites').delete().eq('user_id',user_id).eq('product_id',action.productId);break;
    case 'review':result=await client.from('product_reviews').upsert({id:action.id,user_id,product_id:action.productId,rating:action.rating,body:action.text.trim()},{onConflict:'user_id,product_id'}).select('id').single();break;
    case 'deleteReview':result=await client.from('product_reviews').delete().eq('id',action.id).eq('user_id',user_id);break;
    case 'comment':result=await client.from('review_comments').insert({id:action.id,user_id,review_id:action.reviewId,body:action.text.trim()}).select('id').single();break;
    case 'deleteComment':result=await client.from('review_comments').delete().eq('id',action.id).eq('user_id',user_id);break;
    case 'like':result=action.active?await client.from('review_likes').upsert({user_id,review_id:action.reviewId},{ignoreDuplicates:true}):await client.from('review_likes').delete().eq('review_id',action.reviewId).eq('user_id',user_id);break;
    case 'selection':result=await client.rpc('save_product_selection',{p_id:action.selection.id,p_title:action.selection.title,p_description:action.selection.description,p_public:action.selection.public,p_products:action.selection.productIds});break;
    case 'deleteSelection':result=await client.from('product_selections').delete().eq('id',action.id).eq('user_id',user_id);break;
  }
  if(result?.error)throw Error(result.error.message);
}
