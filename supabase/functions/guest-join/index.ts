import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": Deno.env.get("APP_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return toHex(new Uint8Array(digest));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return reply({ error: "会议服务尚未配置" }, 503);

  let input: { meeting_code?: string; display_name?: string };
  try { input = await req.json(); } catch { return reply({ error: "请求内容无效" }, 400); }
  const code = String(input.meeting_code ?? "").trim().toUpperCase();
  const name = String(input.display_name ?? "").trim();
  if (!/^[A-Z0-9]{6,16}$/.test(code)) return reply({ error: "请输入正确的会议号" }, 400);
  if (name.length < 1 || name.length > 40) return reply({ error: "姓名需为 1 到 40 个字符" }, 400);

  const raw = new Uint8Array(32);
  crypto.getRandomValues(raw);
  const guestToken = toHex(raw);
  const tokenHash = await sha256(guestToken);
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data, error } = await admin.rpc("join_guest_meeting", {
    p_code: code, p_display_name: name, p_token_hash: tokenHash,
  });
  if (error) return reply({ error: error.message || "加入会议失败" }, 400);
  const result = Array.isArray(data) ? data[0] : data;
  if (!result?.meeting_id || !result?.guest_id) return reply({ error: "无法建立访客会话" }, 500);

  return reply({
    meeting_id: result.meeting_id,
    guest_id: result.guest_id,
    display_name: name,
    guest_token: guestToken,
  }, 201);
});
