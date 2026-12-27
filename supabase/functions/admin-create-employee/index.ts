import { createClient } from "npm:@supabase/supabase-js@2";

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
  if (!url || !anon || !serviceKey) return reply({ error: "Server is not configured" }, 500);

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return reply({ error: "请先登录" }, 401);

  const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
  const { data: { user }, error: userError } = await userClient.auth.getUser();
  if (userError || !user) return reply({ error: "登录已失效" }, 401);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data: profile } = await admin.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (profile?.role !== "admin") return reply({ error: "只有管理员可以创建员工账号" }, 403);

  let input: { email?: string; password?: string; display_name?: string };
  try { input = await req.json(); } catch { return reply({ error: "请求内容无效" }, 400); }
  const email = input.email?.trim().toLowerCase();
  const password = input.password ?? "";
  const displayName = input.display_name?.trim() ?? "";
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply({ error: "请输入有效邮箱" }, 400);
  if (password.length < 10) return reply({ error: "初始密码至少 10 位" }, 400);
  if (displayName.length > 80) return reply({ error: "姓名过长" }, 400);

  const { data, error } = await admin.auth.admin.createUser({
    email, password, email_confirm: true,
    user_metadata: { display_name: displayName },
  });
  if (error) return reply({ error: error.message }, 400);

  const { error: profileError } = await admin.from("profiles")
    .upsert({ id: data.user.id, display_name: displayName, role: "employee" });
  if (profileError) {
    await admin.auth.admin.deleteUser(data.user.id);
    return reply({ error: "员工资料创建失败，请重试" }, 500);
  }
  return reply({ user_id: data.user.id, email, role: "employee" }, 201);
});
