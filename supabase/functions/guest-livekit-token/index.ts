import { createClient } from "npm:@supabase/supabase-js@2";
import { AccessToken } from "npm:livekit-server-sdk@2";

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
  const livekitUrl = Deno.env.get("LIVEKIT_URL");
  const livekitKey = Deno.env.get("LIVEKIT_API_KEY");
  const livekitSecret = Deno.env.get("LIVEKIT_API_SECRET");
  if (!url || !serviceKey || !livekitUrl || !livekitKey || !livekitSecret)
    return reply({ error: "音视频服务尚未配置" }, 503);

  const rawToken = req.headers.get("x-guest-token") ?? "";
  if (!/^[0-9a-f]{64}$/.test(rawToken)) return reply({ error: "访客凭证无效" }, 401);
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data: guest, error } = await admin.from("guest_participants")
    .select("id,meeting_id,display_name,left_at,meetings!inner(status)")
    .eq("token_hash", await sha256(rawToken)).maybeSingle();
  if (error || !guest || guest.left_at || guest.meetings?.status !== "active")
    return reply({ error: "访客身份无效或会议已结束" }, 403);

  const token = new AccessToken(livekitKey, livekitSecret, {
    identity: `guest-${guest.id}`,
    name: guest.display_name,
    ttl: "2h",
  });
  token.addGrant({
    roomJoin: true,
    room: guest.meeting_id,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });
  return reply({ server_url: livekitUrl, token: await token.toJwt(), room_id: guest.meeting_id });
});
