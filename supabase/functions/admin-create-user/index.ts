// কৃষি সেবা — Admin সদস্যের পাসওয়ার্ড বসানোর Edge Function
// service_role key শুধু Supabase-এর ভেতরে থাকে, browser-এ কখনো যায় না।
// Deploy: supabase functions deploy admin-create-user
// (SUPABASE_URL ও SUPABASE_SERVICE_ROLE_KEY Supabase নিজে বসিয়ে দেয়)
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, "Content-Type": "application/json" },
    });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const authHeader = req.headers.get("Authorization") || "";

    // ডাকদাতা নিজে Admin কিনা যাচাই (তাঁর নিজের JWT দিয়ে my_role RPC)
    const caller = createClient(url, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: me, error: meErr } = await caller.rpc("my_role");
    if (meErr || !me || me.role !== "Admin") {
      return json({ message: "শুধু Admin সদস্যের পাসওয়ার্ড বসাতে পারবেন" }, 403);
    }

    const { email, password } = await req.json().catch(() => ({}));
    const cleanEmail = String(email || "").trim().toLowerCase();
    if (!cleanEmail || !password) {
      return json({ message: "ইমেইল ও পাসওয়ার্ড লাগবে" }, 400);
    }

    const admin = createClient(url, serviceKey);
    // বিদ্যমান Auth user আছে কিনা খুঁজুন
    const { data: list } = await admin.auth.admin.listUsers({ perPage: 1000 });
    const existing = list?.users?.find(
      (u) => (u.email || "").toLowerCase() === cleanEmail,
    );
    if (existing) {
      const { error } = await admin.auth.admin.updateUserById(existing.id, {
        password: String(password),
      });
      if (error) return json({ message: error.message }, 400);
      return json({ ok: true, updated: true });
    }
    const { error } = await admin.auth.admin.createUser({
      email: cleanEmail,
      password: String(password),
      email_confirm: true,
    });
    if (error) return json({ message: error.message }, 400);
    return json({ ok: true, created: true });
  } catch (e) {
    return json({ message: String(e) }, 500);
  }
});
