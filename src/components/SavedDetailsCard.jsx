import React, { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { C } from "../lib/constants";
import { writeSaved, DETAIL_FIELDS } from "../lib/savedDetails";
import { Button, Field, TextInput, TextArea } from "./UI";
import { useAreas } from "../lib/areas";
import { AreaPicker } from "./AreaPicker";

// The pickup address a signed-in customer asked us to remember.
export function SavedDetailsCard({ token, account }) {
  const [details, setDetails] = useState(undefined); // undefined while loading
  const [message, setMessage] = useState("");
  const { areas, blocked, failed } = useAreas();

  useEffect(() => {
    supabase.rpc("customer_saved_details", { p_token: token }).then(({ data }) => setDetails(data || null));
  }, [token]);
  if (details === undefined) return null;

  const set = (key) => (e) => { setDetails((d) => ({ ...d, [key]: e.target.value })); setMessage(""); };

  async function store(next) {
    const { data, error } = await supabase.rpc("customer_save_details", { p_token: token, p_details: next });
    if (error || data !== "ok") { setMessage("Couldn't save. Please try again."); return; }
    writeSaved(next);
    setDetails(next);
    setMessage(next ? "✓ Saved" : "✓ Removed");
  }

  function start() {
    const blank = Object.fromEntries(DETAIL_FIELDS.map((k) => [k, ""]));
    setDetails({ ...blank, name: account.name, phone: account.phone, email: account.email || "", fulfillment: "pickup" });
  }

  return (
    <div style={{ background: "#fff", border: "1px solid #E7ECF6", borderRadius: 18, padding: 18, marginBottom: 14 }}>
      <div style={{ fontWeight: 800, color: C.navy, marginBottom: 10 }}>Saved pickup address</div>
      {details ? (
        <>
          <AreaPicker areas={areas} blocked={blocked} failed={failed} county={details.pickupCounty} constituency={details.pickupConstituency} ward={details.pickupWard} onChange={(patch) => { setDetails((d) => ({ ...d, ...patch })); setMessage(""); }} />
          <Field label="Area / estate"><TextInput value={details.pickupArea || ""} onChange={set("pickupArea")} /></Field>
          <Field label="Specific location"><TextInput value={details.pickupLocation || ""} onChange={set("pickupLocation")} /></Field>
          <Field label="Directions" hint="Optional"><TextArea value={details.pickupDirections || ""} onChange={set("pickupDirections")} /></Field>
          <div style={{ display: "flex", gap: 8 }}>
            <Button variant="primary" onClick={() => store({ ...details, fulfillment: "pickup" })} style={{ flex: 1 }}>Save address</Button>
            <Button variant="danger" onClick={() => store(null)}>Remove</Button>
          </div>
        </>
      ) : (
        <>
          <p style={{ fontSize: 13, color: "#6B7695", margin: "0 0 10px" }}>Nothing saved. Save an address to have it filled in when you book.</p>
          <Button variant="secondary" full onClick={start}>Add my address</Button>
        </>
      )}
      {message && <div role="status" style={{ fontSize: 13, color: message.startsWith("✓") ? "#0C7A3D" : "#B23131", marginTop: 8 }}>{message}</div>}
    </div>
  );
}
