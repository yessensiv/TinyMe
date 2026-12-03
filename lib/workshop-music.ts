import { browserId } from '@/lib/browser-id';
import { openDB } from 'idb';
import type { MusicState, Track } from './music-storage';
import { communityClient, communityCloud } from './community-client';
import type { Studio } from '@/domain/studio';

export type WorkshopTrack = { playlistId?:string|null; isPublished?:boolean; id: string; title: string; artist: string; genre: string; description: string; color: string; duration: string; seconds: number; size: number };
export const workshopMusicEvent = 'tinyme:workshop-music';
const db = () => openDB('tinyme-workshop-music', 1, { upgrade(d) { d.createObjectStore('tracks'); d.createObjectStore('files'); } });
const musicBucket = 'tinyme-studio-audio';
function musicClient() {
  if (!communityClient) throw Error('Supabase недоступен.');
  return communityClient;
}
export async function loadWorkshopTracks(): Promise<WorkshopTrack[]> {
  if (!communityCloud) return (await db()).getAll('tracks');
  const { data, error } = await musicClient().from('studio_audio_tracks').select('metadata');
  if (error) throw error;
  return data.map(row => row.metadata as WorkshopTrack);
}
export async function loadWorkshopPlaylists(): Promise<Studio['playlists']> {
  const { data, error } = await musicClient().from('studio_audio_layout').select('playlists').eq('singleton', true).single();
  if (error) throw error;
  return data.playlists as Studio['playlists'];
}
export async function saveWorkshopPlaylists(playlists: Studio['playlists']) {
  const { error } = await musicClient().from('studio_audio_layout').update({ playlists }).eq('singleton', true).select('singleton').single();
  if (error) throw error;
}
export async function workshopAudio(id: string): Promise<Blob | undefined> {
  if (!communityCloud) return (await db()).get('files', id);
  const client = musicClient();
  const track = await client.from('studio_audio_tracks').select('object_name').eq('id', id).maybeSingle();
  if (track.error) throw track.error;
  if (!track.data) return;
  const audio = await client.storage.from(musicBucket).download(track.data.object_name);
  if (audio.error) throw audio.error;
  return audio.data;
}
export async function assignWorkshopPlaylist(ids:string[],playlistId:string|null){
  if (communityCloud) {
    if (!ids.length) return;
    const client = musicClient();
    const { error } = await client.rpc('assign_studio_audio_playlist', { track_ids: ids, playlist_id: playlistId });
    if (error) throw error;
    notifyWorkshopMusic();
    return;
  }
  const database=await db();
  const tx=database.transaction('tracks','readwrite');
  for(const id of ids){
    const track=await tx.store.get(id);
    if(track)await tx.store.put({...track,playlistId},id);
  }
  await tx.done;
  notifyWorkshopMusic();
}
function notifyWorkshopMusic(){
  window.dispatchEvent(new Event(workshopMusicEvent));
  if (!communityCloud) try { localStorage.setItem(workshopMusicEvent,browserId()); } catch { /* The current tab still receives the event. */ }
}
export async function saveWorkshopTrack(track: WorkshopTrack, file?: Blob) {
  if (communityCloud) {
    const client = musicClient();
    const previous = await client.from('studio_audio_tracks').select('object_name').eq('id', track.id).maybeSingle();
    if (previous.error) throw previous.error;
    const oldName = previous.data?.object_name;
    const objectName = file ? `${track.id}/${browserId()}` : oldName;
    if (!objectName) throw Error('Выбери аудиофайл для трека.');
    const bucket = client.storage.from(musicBucket);
    if (file) {
      const extension = file instanceof File ? file.name.split('.').at(-1)?.toLowerCase() : '';
      const contentType = extension === 'wav' ? 'audio/wav' : extension === 'ogg' ? 'audio/ogg' : 'audio/mpeg';
      const { error } = await bucket.upload(objectName, file, { contentType });
      if (error) throw error;
    }
    const { error } = await client.from('studio_audio_tracks').upsert({
      id: track.id, metadata: track, object_name: objectName, published: track.isPublished !== false,
    });
    if (error) {
      if (file && error.code && error.code !== '57014') await bucket.remove([objectName]);
      throw error;
    }
    if (file && oldName) await bucket.remove([oldName]);
    notifyWorkshopMusic();
    return;
  }
  const database = await db();
  const tx = database.transaction(['tracks', 'files'], 'readwrite');
  if (file) await tx.objectStore('files').put(file, track.id);
  else if (!await tx.objectStore('files').get(track.id)) { tx.abort(); throw Error('Выберите аудиофайл для трека.'); }
  await tx.objectStore('tracks').put(track, track.id);
  await tx.done;
  notifyWorkshopMusic();
}
export function mergeWorkshopMusic(state: MusicState, published: WorkshopTrack[], groups:{id:string;name:string;order:number}[]=[]): MusicState {
  const tracks: Track[] = published.filter(t=>t.isPublished!==false).map(t => ({id:t.id,title:t.title,duration:t.seconds,size:t.size,workshop:true}));
  const ids = new Set(tracks.map(t => t.id));
  const removed = new Set(state.tracks.filter(t => t.workshop && !ids.has(t.id)).map(t => t.id));
  return {...state, tracks:[...state.tracks.filter(t => !t.workshop), ...tracks],
    currentId:removed.has(state.currentId)?'builtin-evening':state.currentId,
    playlists:[...state.playlists.filter(p=>!p.id.startsWith('workshop-playlist:')).map(p => ({...p,trackIds:[...new Set([...p.trackIds.filter(id => !removed.has(id)), ...(p.id==='all'?[...ids]:[])])]})),
      ...[...groups].sort((a,b)=>a.order-b.order).map(p=>({id:'workshop-playlist:'+p.id,name:p.name,trackIds:published.filter(t=>t.isPublished!==false&&t.playlistId===p.id).map(t=>t.id)}))]};
}
export async function inspectWorkshopAudio(file: File): Promise<number> {
  if (!/\.(mp3|wav|ogg)$/i.test(file.name) || !file.size || file.size > 50 * 1024 * 1024) throw Error('Выберите MP3, WAV или OGG размером до 50 МБ.');
  const context = new AudioContext();
  try {
    const audio = await context.decodeAudioData(await file.arrayBuffer());
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) throw Error('EMPTY_AUDIO');
    return audio.duration;
  } catch { throw Error('Не удалось прочитать аудио. Проверьте файл и его формат.'); }
  finally { await context.close(); }
}
