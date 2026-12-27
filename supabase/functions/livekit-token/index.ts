import { createClient } from "npm:@supabase/supabase-js@2";
import { AccessToken } from "npm:livekit-server-sdk@2";

const cors = {
  "Access-Control-Allow-Origin": Deno.env.get("APP_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const livekitUrl = Deno.env.get("LIVEKIT_URL");
  const livekitKey = Deno.env.get("LIVEKIT_API_KEY");
  const livekitSecret = Deno.env.get("LIVEKIT_API_SECRET");
  if (!url || !anon || !serviceKey || !livekitUrl || !livekitKey || !livekitSecret)
    return reply({ error: "会议服务尚未配置" }, 503);

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return reply({ error: "请先登录" }, 401);
  const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
  const { data: { user }, error: userError } = await userClient.auth.getUser();
  if (userError || !user) return reply({ error: "登录已失效" }, 401);

  let code = "";
  try { code = String((await req.json()).meeting_code ?? "").trim().toUpperCase(); }
  catch { return reply({ error: "请求内容无效" }, 400); }
  if (!code || code.length > 16) return reply({ error: "会议号无效" }, 400);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data: meeting } = await admin.from("meetings")
    .select("id,code,status").eq("code", code).maybeSingle();
  if (!meeting || meeting.status !== "active") return reply({ error: "会议不存在或已结束" }, 404);
  const { data: participant } = await admin.from("meeting_participants")
    .select("user_id").eq("meeting_id", meeting.id).eq("user_id", user.id)
    .is("left_at", null).maybeSingle();
  if (!participant) return reply({ error: "请先成功加入会议" }, 403);

  const { data: profile } = await admin.from("profiles").select("display_name")
    .eq("id", user.id).maybeSingle();
  const token = new AccessToken(livekitKey, livekitSecret, {
    identity: user.id,
    name: profile?.display_name || user.email || "参会者",
    ttl: "2h",
  });
  token.addGrant({
    roomJoin: true, room: meeting.id,
    canPublish: true, canSubscribe: true, canPublishData: true,
  });
  return reply({ server_url: livekitUrl, token: await token.toJwt(), room_id: meeting.id });
});
