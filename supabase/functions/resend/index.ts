import "@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@^2";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY")!;
const SB_URL = Deno.env.get("SB_URL")!;
const AUTH_SECRET_KEY = Deno.env.get("AUTH_SECRET_KEY")!;
const FROM_EMAIL = "alex@readlinea.com";

Deno.serve(async (req) => {
  const authHeader = req.headers.get("Authorization") || "";
  const apiKey = authHeader.replace("Bearer ", "") ||
    req.headers.get("apiKey") || "";

  if (apiKey !== AUTH_SECRET_KEY) {
    return new Response(
      JSON.stringify({ error: "unauthorized" }),
      { status: 401, headers: { "Content-Type": "application/json" } },
    );
  }

  const { subject, html, testEmail, confirm } = await req.json();
  if (!subject || !html) {
    return new Response(
      JSON.stringify({ error: "subject and html are required" }),
      { status: 400, headers: { "Content-Type": "application/json" } },
    );
  }

  const supabase = createClient(SB_URL, AUTH_SECRET_KEY);

  let allUsers: any[] = [];
  let page = 1;
  const perPage = 1000;

  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page,
      perPage,
    });
    if (error) throw error;
    allUsers = allUsers.concat(data.users);
    if (data.users.length < perPage) break;
    page++;
  }

  const emails = allUsers.map((u: any) => u.email).filter(Boolean) as string[];
  const targets = testEmail ? [testEmail] : emails;

  if (!testEmail && !confirm) {
    return new Response(
      JSON.stringify({
        total_users: allUsers.length,
        would_email: targets.length,
        warning: "This would send to ALL users. Set confirm: true to proceed.",
      }),
      { headers: { "Content-Type": "application/json" } },
    );
  }

  let succeeded = 0;
  let failed = 0;

  for (const email of targets) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({ from: FROM_EMAIL, to: email, subject, html }),
    });
    if (res.ok) succeeded++;
    else failed++;
  }

  return new Response(
    JSON.stringify({
      total_users: allUsers.length,
      test_mode: !!testEmail,
      emails_sent: succeeded,
      emails_failed: failed,
    }),
    { headers: { "Content-Type": "application/json" } },
  );
});
