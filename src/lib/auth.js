import { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";

// Returns { loading, session, profile } where profile is the row from
// public.profiles for the signed-in user (contains their staff_role).
// Any component that needs to know "am I admin/manager/worker, and is my
// account active" should use this rather than re-implementing the query.
export function useStaffSession() {
  const [state, setState] = useState({ loading: true, session: null, profile: null });

  useEffect(() => {
    let mounted = true;

    async function loadProfile(session) {
      if (!session) {
        if (mounted) setState({ loading: false, session: null, profile: null });
        return;
      }
      const { data: profile } = await supabase.from("profiles").select("*").eq("id", session.user.id).single();
      if (profile) {
        const { data: rows } = await supabase.from("staff_permissions").select("permission_key").eq("profile_id", profile.id);
        profile.permissions = (rows || []).map((r) => r.permission_key);
      }
      if (mounted) setState({ loading: false, session, profile });
    }

    supabase.auth.getSession().then(({ data: { session } }) => loadProfile(session));

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      loadProfile(session);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  // "Last seen" on the admin's worker profiles.
  const userId = state.session?.user?.id;
  useEffect(() => {
    if (!userId) return;
    const ping = () => { if (document.visibilityState === "visible") supabase.rpc("staff_seen").then(() => {}, () => {}); };
    ping();
    const timer = setInterval(ping, 120000);
    document.addEventListener("visibilitychange", ping);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", ping); };
  }, [userId]);

  return state;
}

export async function signOut() {
  try { await supabase.rpc("staff_sign_out"); } catch { /* the sign out itself must still happen */ }
  await supabase.auth.signOut();
}
