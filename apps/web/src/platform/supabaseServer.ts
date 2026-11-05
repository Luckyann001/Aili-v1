import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "./supabase";
import type { JoinDeps } from "./join";

// The server's Supabase access with the service-role key (V1 part 5): server only, never sent to the
// page (only the /api/join route imports this file), never printed or logged. Used for the join step
// alone; everything else runs as the learner.

export function serviceDeps(): JoinDeps | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SUPABASE_URL || !key) return null;
  const db = createClient(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return {
    async codeUsable(code) {
      const { data, error } = await db.from("invite_codes").select("uses_left").eq("code", code).maybeSingle();
      return !error && !!data && data.uses_left > 0;
    },
    async createUser(email, password) {
      const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
      return error || !data.user ? null : { id: data.user.id };
    },
    async joinWithInvite(userId, code) {
      const { data, error } = await db.rpc("join_with_invite", { p_user: userId, p_code: code });
      return !error && data === true;
    },
    async deleteUser(userId) {
      await db.auth.admin.deleteUser(userId);
    },
  };
}
