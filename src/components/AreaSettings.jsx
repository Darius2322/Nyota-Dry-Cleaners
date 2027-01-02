import React, { useState } from "react";
import { ChevronDown } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { C } from "../lib/constants";
import { useAreas, isBlocked } from "../lib/areas";
import { TextInput } from "./UI";

function Tick({ checked, partly = false, label, disabled, onChange }) {
  return (
    <input type="checkbox" aria-label={label} checked={checked} disabled={disabled} onChange={onChange}
      ref={(el) => { if (el) el.indeterminate = partly; }}
      style={{ width: 22, height: 22, flexShrink: 0, accentColor: "#B23131", cursor: "pointer" }} />
  );
}

// Tick a county, or single sub-counties inside it, to stop pickups there.
export function AreaSettings() {
  const { areas, blocked, failed, reload } = useAreas();
  const [search, setSearch] = useState("");
  const [openCounty, setOpenCounty] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  if (failed) return <div style={{ color: "#B23131", fontSize: 13 }}>Couldn't load the list of areas. Reload the page.</div>;
  if (!areas) return <div style={{ color: "#8792A8", fontSize: 13 }}>Loading areas…</div>;

  async function save(...steps) {
    setBusy(true);
    let failedSave = false;
    for (const step of steps) {
      const { error } = await step();
      if (error) { failedSave = true; break; }
    }
    setMessage(failedSave ? "Couldn't save. Please try again." : "");
    await reload();
    setBusy(false);
  }
  const table = () => supabase.from("blocked_areas");
  const add = (rows) => () => table().insert(rows);
  const clear = (county) => () => table().delete().eq("county", county);
  const remove = (county, constituency) => () => table().delete().eq("county", county).eq("constituency", constituency);

  function toggleCounty(county) {
    if (isBlocked(blocked, county)) save(clear(county));
    else save(clear(county), add({ county, constituency: "" }));
  }

  function toggleSub(county, constituency) {
    const all = Object.keys(areas[county]);
    if (isBlocked(blocked, county)) {
      // the whole county was closed: keep the rest of it closed
      save(clear(county), add(all.filter((c) => c !== constituency).map((c) => ({ county, constituency: c }))));
    } else if (isBlocked(blocked, county, constituency)) {
      save(remove(county, constituency));
    } else if (all.every((c) => c === constituency || isBlocked(blocked, county, c))) {
      save(clear(county), add({ county, constituency: "" })); // last one: close the county
    } else {
      save(add({ county, constituency }));
    }
  }

  const term = search.trim().toLowerCase();
  const counties = Object.keys(areas).filter((c) => !term || c.toLowerCase().includes(term) || Object.keys(areas[c]).some((s) => s.toLowerCase().includes(term)));

  return (
    <div>
      <div style={{ fontSize: 13, color: "#6B7695", marginBottom: 10 }}>Ticked means no pickup there.</div>
      <TextInput aria-label="Search areas" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search county or sub-county" />
      {message && <div role="status" style={{ color: "#B23131", fontSize: 13, marginTop: 8 }}>{message}</div>}
      <div style={{ marginTop: 10 }}>
        {counties.map((county) => {
          const subs = Object.keys(areas[county]);
          const whole = isBlocked(blocked, county);
          const count = whole ? subs.length : subs.filter((s) => isBlocked(blocked, county, s)).length;
          const expanded = openCounty === county;
          return (
            <div key={county} style={{ background: "#fff", border: "1px solid #E7ECF6", borderRadius: 12, marginBottom: 6 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 12px" }}>
                <Tick label={`Block ${county}`} checked={whole} partly={!whole && count > 0} disabled={busy} onChange={() => toggleCounty(county)} />
                <button type="button" aria-expanded={expanded} onClick={() => setOpenCounty(expanded ? "" : county)} style={{ flex: 1, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, background: "none", border: "none", padding: "4px 0", cursor: "pointer", textAlign: "left", fontWeight: 700, fontSize: 14, color: count ? "#B23131" : C.navy }}>
                  <span>{county}{count ? ` · ${whole ? "all" : count} blocked` : ""}</span>
                  <ChevronDown size={17} color="#8792A8" style={{ transform: expanded ? "rotate(180deg)" : "none" }} />
                </button>
              </div>
              {expanded && (
                <div style={{ borderTop: "1px solid #EEF2F7", padding: "4px 12px 8px 46px" }}>
                  {subs.map((sub) => (
                    <label key={sub} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", fontSize: 13.5, color: C.navy, cursor: "pointer" }}>
                      <Tick label={`Block ${sub}`} checked={isBlocked(blocked, county, sub)} disabled={busy} onChange={() => toggleSub(county, sub)} />{sub}
                    </label>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
