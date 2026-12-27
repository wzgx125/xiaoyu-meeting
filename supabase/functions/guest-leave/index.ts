import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": Deno.env.get("APP_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-guest-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return reply({ error: "会议服务尚未配置" }, 503);

  const token = req.headers.get("x-guest-token") ?? "";
  if (!/^[0-9a-f]{64}$/.test(token)) return reply({ error: "访客凭证无效" }, 401);
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data, error } = await admin.from("guest_participants")
    .update({ left_at: new Date().toISOString() })
    .eq("token_hash", await sha256(token))
    .is("left_at", null)
    .select("id")
    .maybeSingle();
  if (error) return reply({ error: "记录离会失败" }, 500);
  if (!data) return reply({ ok: true, already_left: true });
  return reply({ ok: true });
});
