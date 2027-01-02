import React, { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { C } from "../lib/constants";

export function AutoAssign() {
  const [on, setOn] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => { supabase.rpc("get_auto_assign").then(({ data }) => setOn(data === true)); }, []);

  async function toggle() {
    setBusy(true);
    const { data, error } = await supabase.rpc("set_auto_assign", { p_on: !on });
    setBusy(false);
    if (error) { setNote("Couldn't save. Please try again."); return; }
    setNote(!on ? `${data || 0} waiting job${data === 1 ? "" : "s"} handed out.` : "");
    setOn(!on);
  }

  if (on === null) return null;
  return (
    <label style={{ display: "flex", gap: 12, alignItems: "center", background: C.paleBlue, borderRadius: 14, padding: 14, marginBottom: 14, cursor: "pointer" }}>
      <input type="checkbox" aria-label="Assign jobs automatically" checked={on} disabled={busy} onChange={toggle} style={{ width: 22, height: 22, flexShrink: 0 }} />
      <span>
        <span style={{ display: "block", fontWeight: 800, fontSize: 14, color: C.navy }}>Assign jobs automatically</span>
        <span style={{ fontSize: 12.5, color: "#6B7695" }}>{note || (on ? "New requests go to the worker with the fewest open jobs." : "Off: you or a manager assign each job.")}</span>
      </span>
    </label>
  );
}
