import React, { useCallback, useEffect, useState } from "react";
import { MessageCircle, Send } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { C, fmtDateTime, normalizeKenyanPhone } from "../lib/constants";
import { Button, Section, H2, Field, TextInput, TextArea, Select, Spinner, EmptyState } from "./UI";

const AUDIENCE = [["one", "One customer"], ["all", "All customers"], ["number", "A phone number"]];
const link = { fontWeight: 700, fontSize: 12.5, color: C.royal, textDecoration: "none" };

// Messages are recorded here. Nothing is sent until an SMS service is connected.
export function MessagesTab({ profile }) {
  const [contacts, setContacts] = useState([]);
  const [sent, setSent] = useState(null);
  const [audience, setAudience] = useState("one");
  const [contactId, setContactId] = useState("");
  const [number, setNumber] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    const { data } = await supabase.from("messages").select("*").order("created_at", { ascending: false }).limit(200);
    setSent(data || []);
  }, []);
  useEffect(() => {
    load();
    supabase.rpc("message_contacts").then(({ data }) => setContacts(Array.isArray(data) ? data : []));
  }, [load]);

  const typed = normalizeKenyanPhone(number);
  const recipients = audience === "all" ? contacts
    : audience === "one" ? contacts.filter((c) => c.id === contactId)
    : typed.length === 12 ? [{ name: "", phone: number.trim() }] : [];

  async function save(e) {
    e.preventDefault();
    if (!recipients.length || !body.trim()) return;
    setBusy(true);
    const rows = recipients.map((c) => ({
      sender_id: profile.id, sender_name: profile.full_name, recipient_name: c.name || null, phone: c.phone,
      body: body.trim().replaceAll("{name}", c.name || "customer"),
    }));
    const { error } = await supabase.from("messages").insert(rows);
    setBusy(false);
    if (error) { setNote("Couldn't save. Please try again."); return; }
    setNote(`✓ ${rows.length} message${rows.length === 1 ? "" : "s"} saved (not sent).`);
    setBody("");
    load();
  }

  return (
    <Section>
      <H2>Messages</H2>
      <div style={{ background: "#FFF6D8", color: "#8A6D00", borderRadius: 12, padding: 12, fontSize: 13, marginBottom: 14, fontWeight: 600 }}>
        No SMS service is connected yet, so messages are only saved. Use SMS or WhatsApp on a message to send it from your phone.
      </div>
      <form onSubmit={save} style={{ background: "#fff", border: "1px solid #E7ECF6", borderRadius: 16, padding: 16, marginBottom: 18, maxWidth: 520 }}>
        <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
          {AUDIENCE.map(([key, label]) => (
            <Button key={key} variant={audience === key ? "primary" : "subtle"} onClick={() => { setAudience(key); setNote(""); }} style={{ flex: 1, padding: "9px 4px", fontSize: 12.5 }}>{label}</Button>
          ))}
        </div>
        {audience === "one" && (
          <Field label="Customer">
            <Select aria-label="Customer" value={contactId} onChange={(e) => setContactId(e.target.value)}>
              <option value="">Choose…</option>
              {contacts.map((c) => <option key={c.id} value={c.id}>{c.name} — {c.phone}</option>)}
            </Select>
          </Field>
        )}
        {audience === "all" && <div style={{ fontSize: 13, color: "#6B7695", marginBottom: 12 }}>{contacts.length} customers</div>}
        {audience === "number" && <Field label="Phone number"><TextInput aria-label="Phone number" inputMode="tel" value={number} onChange={(e) => setNumber(e.target.value)} placeholder="07XX XXX XXX" /></Field>}
        <Field label="Message" hint="{name} becomes the customer's name">
          <TextArea aria-label="Message" value={body} maxLength={900} onChange={(e) => { setBody(e.target.value); setNote(""); }} />
        </Field>
        {note && <div role="status" style={{ fontSize: 13, marginBottom: 10, color: note.startsWith("✓") ? "#0C7A3D" : "#B23131" }}>{note}</div>}
        <Button type="submit" variant="primary" full disabled={busy || !recipients.length || !body.trim()}><Send size={15} /> {busy ? "Saving…" : "Save message"}</Button>
      </form>
      {sent === null ? <Spinner /> : sent.length === 0 ? <EmptyState title="No messages yet" /> : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {sent.map((m) => (
            <div key={m.id} style={{ background: "#fff", border: "1px solid #E7ECF6", borderRadius: 12, padding: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                <b style={{ color: C.navy, fontSize: 13.5 }}>{m.recipient_name || m.phone}</b>
                <span style={{ fontSize: 11, fontWeight: 800, color: "#8A6D00" }}>Saved, not sent</span>
              </div>
              <div style={{ fontSize: 13.5, color: "#4A5578", margin: "6px 0", overflowWrap: "anywhere" }}>{m.body}</div>
              <div style={{ fontSize: 11.5, color: "#8792A8", marginBottom: 8 }}>{m.phone} · {fmtDateTime(m.created_at)} · by {m.sender_name}</div>
              <div style={{ display: "flex", gap: 16 }}>
                <a style={link} href={`sms:+${normalizeKenyanPhone(m.phone)}?body=${encodeURIComponent(m.body)}`}>Send by SMS</a>
                <a style={link} href={`https://wa.me/${normalizeKenyanPhone(m.phone)}?text=${encodeURIComponent(m.body)}`} target="_blank" rel="noreferrer"><MessageCircle size={12} /> WhatsApp</a>
              </div>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}
