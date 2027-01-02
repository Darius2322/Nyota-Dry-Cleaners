import { supabase } from "./supabaseClient";

// Anonymous visit counting: a random ID kept in this browser, and the page opened.
export function logVisit(path) {
  try {
    let id = localStorage.getItem("kings-visitor");
    if (!id) { id = crypto.randomUUID(); localStorage.setItem("kings-visitor", id); }
    supabase.rpc("log_visit", { p_visitor: id, p_path: path }).then(() => {}, () => {});
  } catch { /* storage blocked: this visit isn't counted */ }
}
