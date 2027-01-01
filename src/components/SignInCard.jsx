import React, { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { C } from "../lib/constants";
import { CUSTOMER_SESSION } from "../lib/savedDetails";
import { Button, PasswordInput } from "./UI";

// Shown right after booking, so a new customer knows how to sign in to track.
export function SignInCard({ requestNumber, phone }) {
  const [info, setInfo] = useState(null);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    supabase.rpc("booking_sign_in_info", { p_request_number: requestNumber, p_phone: phone }).then(({ data }) => setInfo(data));
  }, [requestNumber, phone]);
  if (!info) return null;

  async function createPin(e) {
    e.preventDefault();
    if (pin.length < 4) { setMessage("Use at least 4 characters."); return; }
    setBusy(true);
    setMessage("");
    const { data: signIn } = await supabase.rpc("customer_sign_in", { p_identifier: requestNumber, p_password: phone });
    let result = signIn?.error || "Couldn't save. You can do this later under Track.";
    if (signIn?.token) {
      const { data, error } = await supabase.rpc("customer_set_password", { p_token: signIn.token, p_current: phone, p_new: pin });
      if (!error) result = data;
      if (result === "ok") {
        try { sessionStorage.setItem(CUSTOMER_SESSION, signIn.token); } catch { /* they can sign in by hand */ }
        setDone(true);
      }
    }
    setBusy(false);
    if (result !== "ok") setMessage(result);
  }

  const row = (label, value) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "7px 0", fontSize: 13.5 }}>
      <span style={{ color: "#6B7695", fontWeight: 600 }}>{label}</span>
      <span style={{ color: C.navy, fontWeight: 800, textAlign: "right", overflowWrap: "anywhere" }}>{value}</span>
    </div>
  );

  return (
    <div className="no-print" style={{ maxWidth: 420, margin: "0 auto 20px", background: C.paleBlue, borderRadius: 16, padding: 18 }}>
      <div style={{ fontWeight: 800, color: C.navy, marginBottom: 6 }}>How to track your order</div>
      {row("Username", info.username)}
      {row("Password", done ? "The PIN you just made" : info.phone_is_password ? `Your phone number (${phone})` : "The password you set before")}
      <div style={{ fontSize: 12, color: "#8792A8" }}>Your phone number or request number also works instead of the username.</div>
      {info.phone_is_password && !done && (
        <form onSubmit={createPin} style={{ marginTop: 12 }}>
          <div style={{ fontSize: 13, color: C.navy, fontWeight: 700, marginBottom: 6 }}>Safer: make your own PIN now (optional)</div>
          <div style={{ display: "flex", gap: 8 }}>
            <PasswordInput value={pin} onChange={(e) => { setPin(e.target.value); setMessage(""); }} placeholder="4+ characters" autoComplete="new-password" />
            <Button type="submit" variant="primary" disabled={busy || !pin}>{busy ? "Saving…" : "Save"}</Button>
          </div>
          {message && <div role="status" style={{ fontSize: 13, color: "#B23131", marginTop: 6 }}>{message}</div>}
        </form>
      )}
      {done && <div role="status" style={{ fontSize: 13, color: "#0C7A3D", fontWeight: 700, marginTop: 8 }}>✓ PIN saved</div>}
    </div>
  );
}
