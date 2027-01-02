import React, { useState } from "react";
import { UserCheck } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { C } from "../lib/constants";
import { CUSTOMER_SESSION } from "../lib/savedDetails";
import { Button, Field, TextInput, PasswordInput } from "./UI";

// "Remember me": sign in before booking and skip the details already on file.
export function ReturningCustomer({ onSignedIn }) {
  const [open, setOpen] = useState(false);
  const [who, setWho] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function signIn(e) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    const { data, error } = await supabase.rpc("customer_sign_in", { p_identifier: who.trim(), p_password: password });
    if (error || !data?.token) {
      setBusy(false);
      setMessage(data?.error || "Couldn't sign in. Please try again.");
      return;
    }
    const [me, saved] = await Promise.all([
      supabase.rpc("customer_me", { p_token: data.token }),
      supabase.rpc("customer_saved_details", { p_token: data.token }),
    ]);
    setBusy(false);
    const account = me.data?.account;
    if (!account) { setMessage("Couldn't load your details. Please try again."); return; }
    if (account.must_change) { setMessage("Your password was reset. Open Track, choose a new password, then book."); return; }
    try { sessionStorage.setItem(CUSTOMER_SESSION, data.token); } catch { /* signed in for this page only */ }
    onSignedIn(account, saved.data);
  }

  const box = { background: C.paleBlue, borderRadius: 14, padding: 14, marginBottom: 18 };
  if (!open) {
    return (
      <div style={box}>
        <div style={{ fontWeight: 800, color: C.navy, fontSize: 14 }}>Booked with us before?</div>
        <div style={{ fontSize: 12.5, color: "#6B7695", margin: "2px 0 10px" }}>Sign in and we'll fill in your name, number and location.</div>
        <Button variant="secondary" full onClick={() => setOpen(true)}><UserCheck size={16} /> Remember me</Button>
      </div>
    );
  }
  return (
    <form onSubmit={signIn} className="nyota-fade-in" style={box}>
      <Field label="Phone number or username" required><TextInput value={who} onChange={(e) => setWho(e.target.value)} autoComplete="username" placeholder="07…" /></Field>
      <Field label="Password or PIN" required hint="If you never made one, it's your phone number."><PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></Field>
      {message && <div role="status" style={{ fontSize: 13, color: "#B23131", marginBottom: 10 }}>{message}</div>}
      <div style={{ display: "flex", gap: 8 }}>
        <Button type="submit" variant="primary" disabled={busy || !who.trim() || !password} style={{ flex: 1 }}>{busy ? "Checking…" : "Fill my details"}</Button>
        <Button variant="subtle" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}
