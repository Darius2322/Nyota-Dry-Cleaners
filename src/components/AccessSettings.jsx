import React, { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { C } from "../lib/constants";
import { ACCESS } from "../lib/access";
import { Spinner } from "./UI";

// The admin ticks what this person may open. Their own jobs are always theirs.
export function AccessSettings({ id }) {
  const [granted, setGranted] = useState(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const { data, error } = await supabase.from("staff_permissions").select("permission_key").eq("profile_id", id);
    if (error) setMessage("Couldn't load access.");
    setGranted((data || []).map((r) => r.permission_key));
  }
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function toggle(key) {
    setBusy(true);
    const table = supabase.from("staff_permissions");
    // giving out jobs or editing requests is no use without seeing them
    const needsView = ["requests.assign_worker", "requests.update_status"].includes(key) && !granted.includes("requests.view_all");
    const { error } = granted.includes(key)
      ? await table.delete().eq("profile_id", id).eq("permission_key", key)
      : await table.insert([key, ...(needsView ? ["requests.view_all"] : [])].map((permission_key) => ({ profile_id: id, permission_key })));
    setMessage(error ? "Couldn't save. Please try again." : "");
    await load();
    setBusy(false);
  }

  if (!granted) return <Spinner />;
  return (
    <div style={{ background: "#fff", border: "1px solid #E7ECF6", borderRadius: 16, padding: "6px 16px", marginBottom: 12 }}>
      <div style={{ fontSize: 13, color: "#6B7695", padding: "10px 0" }}>Their own jobs are always visible. Tick anything extra.</div>
      {message && <div role="status" style={{ color: "#B23131", fontSize: 13 }}>{message}</div>}
      {ACCESS.map(([key, label, hint]) => (
        <label key={key} style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 0", borderTop: "1px solid #F0F3FA", cursor: "pointer" }}>
          <input type="checkbox" aria-label={label} checked={granted.includes(key)} disabled={busy} onChange={() => toggle(key)} style={{ width: 22, height: 22, flexShrink: 0 }} />
          <span><span style={{ display: "block", fontWeight: 700, fontSize: 14, color: C.navy }}>{label}</span>{hint && <span style={{ fontSize: 12, color: "#8792A8" }}>{hint}</span>}</span>
        </label>
      ))}
    </div>
  );
}
