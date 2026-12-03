import { communityClient } from './community-client';

type Section = 'progress' | 'music' | 'preferences';
export type PlayerSave<T> = { revision: number; value: T };

export async function loadPlayerSave<T>(owner: string, section: Section) {
  if (!communityClient) throw Error('Supabase недоступен.');
  const { data, error } = await communityClient.from('player_saves').select('revision,value')
    .eq('user_id', owner).eq('section', section).maybeSingle();
  if (error) throw error;
  return data as PlayerSave<T> | null;
}

export async function savePlayerState<T>(section: Exclude<Section, 'preferences'>, revision: number, value: T) {
  if (!communityClient) throw Error('Supabase недоступен.');
  const { data, error } = await communityClient.rpc('save_player_state', {
    save_section: section, expected_revision: revision, next_value: value,
  });
  if (error?.code === '40001') throw Error('PLAYER_SAVE_CONFLICT');
  if (error) throw error;
  return Number(data);
}
