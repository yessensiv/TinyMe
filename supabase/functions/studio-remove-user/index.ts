import { createClient } from "npm:@supabase/supabase-js@2.95.3";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
const reply = (status: number) =>
  new Response(JSON.stringify({ ok: status === 200 }), { status, headers });
const url = Deno.env.get("SUPABASE_URL")!;
const service = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return reply(405);
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return reply(401);

  try {
    const { target } = await request.json() ?? {};
    if (typeof target !== "string" || !uuid.test(target)) return reply(400);

    const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const args = { target_user: target };
    const files = await caller.rpc("studio_user_removal_files", args);
    if (files.error) return reply(files.error.code === "42501" ? 403 : 400);
    if (files.data.length) {
      const result = await service.storage.from("myroom-music").remove(files.data);
      if (result.error) return reply(502);
    }

    const { error } = await caller.rpc("remove_studio_user", args);
    if (error) return reply(error.code === "42501" ? 403 : error.code === "55000" ? 409 : 500);
    return reply(200);
  } catch {
    return reply(500);
  }
});
