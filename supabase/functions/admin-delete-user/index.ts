import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Unauthorized" }, 401);

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // Verify the caller is an admin using their JWT
    const callerClient = createClient(SUPABASE_URL, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user: caller } } = await callerClient.auth.getUser();
    if (!caller) return json({ error: "Unauthorized" }, 401);

    // Check admin role in profiles
    const adminClient = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);
    const { data: profile } = await adminClient
      .from("profiles")
      .select("role")
      .eq("id", caller.id)
      .maybeSingle();

    if (profile?.role !== "admin") return json({ error: "Admin access required" }, 403);

    // Get userId from request body
    const { userId } = await req.json() as { userId: string };
    if (!userId) return json({ error: "userId required" }, 400);

    // Prevent self-deletion
    if (userId === caller.id) return json({ error: "Cannot delete your own account" }, 400);

    // Delete from auth.users — this cascades to profiles via FK or trigger
    const { error } = await adminClient.auth.admin.deleteUser(userId);
    if (error) throw error;

    // Also delete profile explicitly in case there's no cascade
    await adminClient.from("profiles").delete().eq("id", userId);

    return json({ success: true });
  } catch (err) {
    console.error("[admin-delete-user]", err);
    return json({ error: err instanceof Error ? err.message : "Unknown error" }, 500);
  }
});
