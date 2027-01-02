import React from "react";
import { Field, Select } from "./UI";
import { isBlocked } from "../lib/areas";

// Each list depends on the one above it. Areas closed by the admin can't be picked.
export function AreaPicker({ areas, blocked, failed, county, constituency, ward, onChange }) {
  if (failed) return <div style={{ color: "#B23131", fontSize: 13, marginBottom: 14 }}>Couldn't load the list of areas. Check your connection and reload the page.</div>;
  if (!areas) return <div style={{ color: "#8792A8", fontSize: 13, marginBottom: 14 }}>Loading areas…</div>;
  const constituencies = areas[county] ? Object.keys(areas[county]) : [];
  const wards = areas[county]?.[constituency] || [];
  const countyClosed = (c) => isBlocked(blocked, c);
  return (
    <>
      <Field label="County" required>
        <Select aria-label="County" value={areas[county] ? county : ""} onChange={(e) => onChange({ pickupCounty: e.target.value, pickupConstituency: "", pickupWard: "" })}>
          <option value="">Choose county…</option>
          {Object.keys(areas).map((c) => <option key={c} value={c} disabled={countyClosed(c)}>{c}{countyClosed(c) ? " — we don't pick up here" : ""}</option>)}
        </Select>
      </Field>
      <Field label="Constituency" required>
        <Select aria-label="Constituency" disabled={!constituencies.length} value={wards.length ? constituency : ""} onChange={(e) => onChange({ pickupConstituency: e.target.value, pickupWard: "" })}>
          <option value="">{constituencies.length ? "Choose constituency…" : "Choose a county first"}</option>
          {constituencies.map((c) => <option key={c} value={c} disabled={isBlocked(blocked, county, c)}>{c}{isBlocked(blocked, county, c) ? " — we don't pick up here" : ""}</option>)}
        </Select>
      </Field>
      <Field label="Ward" hint="Optional">
        <Select aria-label="Ward" disabled={!wards.length} value={wards.includes(ward) ? ward : ""} onChange={(e) => onChange({ pickupWard: e.target.value })}>
          <option value="">{wards.length ? "Choose ward…" : "Choose a constituency first"}</option>
          {wards.map((w) => <option key={w} value={w}>{w}</option>)}
        </Select>
      </Field>
    </>
  );
}
