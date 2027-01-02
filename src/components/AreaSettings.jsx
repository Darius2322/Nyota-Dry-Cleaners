import React, { useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { C } from "../lib/constants";
import { useAreas, isBlocked } from "../lib/areas";
import { Button, Field, Select } from "./UI";

// Close a whole county, or single constituencies, for pickup.
export function AreaSettings() {
  const { areas, blocked, failed, reload } = useAreas();
  const [county, setCounty] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  if (failed) return <div style={{ color: "#B23131", fontSize: 13 }}>Couldn't load the list of areas. Reload the page.</div>;
  if (!areas) return <div style={{ color: "#8792A8", fontSize: 13 }}>Loading areas…</div>;

  async function change(query) {
    setBusy(true);
    const { error } = await query;
    setMessage(error ? "Couldn't save. Please try again." : "");
    await reload();
    setBusy(false);
  }
  const block = (c, constituency = "") => change(supabase.from("blocked_areas").insert({ county: c, constituency }));
  const open = (c, constituency = "") => change(supabase.from("blocked_areas").delete().eq("county", c).eq("constituency", constituency));
  const wholeClosed = county && isBlocked(blocked, county);

  return (
    <div>
      <Field label="County">
        <Select aria-label="County to manage" value={county} onChange={(e) => setCounty(e.target.value)}>
          <option value="">Choose a county…</option>
          {Object.keys(areas).map((c) => <option key={c} value={c}>{c}{blocked.some((b) => b.county === c) ? " •" : ""}</option>)}
        </Select>
      </Field>
      {message && <div role="status" style={{ color: "#B23131", fontSize: 13, marginBottom: 10 }}>{message}</div>}
      {county && (
        <>
          <Button variant={wholeClosed ? "primary" : "danger"} full disabled={busy} onClick={() => (wholeClosed ? open(county) : block(county))} style={{ marginBottom: 12 }}>
            {wholeClosed ? `Open ${county} again` : `Block all of ${county}`}
          </Button>
          {!wholeClosed && Object.keys(areas[county]).map((c) => {
            const closed = isBlocked(blocked, county, c);
            return (
              <div key={c} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, background: "#fff", border: "1px solid #E7ECF6", borderRadius: 12, padding: "9px 12px", marginBottom: 6 }}>
                <span style={{ fontSize: 13.5, fontWeight: 700, color: closed ? "#B23131" : C.navy }}>{c}{closed ? " (blocked)" : ""}</span>
                <Button variant={closed ? "primary" : "subtle"} disabled={busy} onClick={() => (closed ? open(county, c) : block(county, c))} style={{ padding: "6px 12px", fontSize: 12.5 }}>{closed ? "Unblock" : "Block"}</Button>
              </div>
            );
          })}
        </>
      )}
      <div style={{ fontWeight: 800, color: C.navy, margin: "18px 0 8px" }}>Blocked now</div>
      {blocked.length === 0 ? <div style={{ fontSize: 13, color: "#8792A8" }}>Nothing blocked. Pickup is open everywhere.</div> : blocked.map((b) => (
        <button key={`${b.county}/${b.constituency}`} disabled={busy} onClick={() => open(b.county, b.constituency)} style={{ background: "#FCE8E8", color: "#B23131", border: "none", borderRadius: 999, padding: "6px 12px", margin: "0 6px 6px 0", fontWeight: 700, fontSize: 12.5, cursor: "pointer" }}>
          {b.constituency ? `${b.constituency}, ${b.county}` : `All of ${b.county}`} ✕
        </button>
      ))}
    </div>
  );
}
