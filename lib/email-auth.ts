import type { SupabaseClient } from '@supabase/supabase-js';

export function emailAuth(client: SupabaseClient, email: string, password: string, registration?: {
  name: string; redirectTo: string; color?: string;
}) {
  if (!registration) return client.auth.signInWithPassword({ email, password });
  const { name, redirectTo, color } = registration;
  return client.auth.signUp({
    email, password,
    options: {
      emailRedirectTo: redirectTo,
      data: { name, display_name: name, ...(color && { avatar_color: color }) },
    },
  });
}
