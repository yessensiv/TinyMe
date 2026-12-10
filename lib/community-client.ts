import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const communityCloud = process.env.NEXT_PUBLIC_COMMUNITY_MODE === 'cloud';
// Supabase scopes its default session storage key to the project URL.
export const communityClient = communityCloud && url && key
  ? createClient(url, key)
  : null;
