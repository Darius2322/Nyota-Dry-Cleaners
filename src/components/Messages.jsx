import React, { useCallback, useEffect, useState } from "react";
import { MessageCircle, Send } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { C, fmtDateTime, normalizeKenyanPhone } from "../lib/constants";
import { Button, Section, H2, Field, TextInput, TextArea, Select, Spinner, EmptyState } from "./UI";
import { Check, notify } from "./controls";

const AUDIENCE = [["one", "One customer"], ["all", "All customers"], ["number", "A phone number"]];
const link = { fontWeight: 700, fontSize: 12.5, color: C.royal, textDecoration: "none" };

// Messages are recorded here. Nothing is sent until an SMS service is connected.
const EVENTS = { booked: "Booking received", confirmed: "Confirmed", picked_up: "Clothes received", processing: "Cleaning started", ready: "Ready for collection", completed: "Completed", paid: "Payment received" };

// Messages written by the app itself when something happens to a request.
function AutomaticMessages() {
  const [rules, setRules] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const { data } = await supabase.from("auto_messages").select("*").order("position");
    setRules(data || []);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function change(event, values) {
    const { error: failed } = await supabase.from("auto_messages").update(values).eq("event", event);
    setError(failed ? "Couldn't save. A message needs some text, up to 600 letters." : "");
    if (!failed) {
      setDrafts((d) => { const next = { ...d }; delete next[event]; return "body" in values ? next : d; });
      if ("body" in values) notify("Message saved");
    }
    load();
  }

  if (!rules) return <Spinner />;
  return (
    <>
      <div style={{ fontSize: 13, color: "#6B7695", marginBottom: 12 }}>
        Switch on the moments that should write a message. Use {"{name}"}, {"{number}"}, {"{amount}"} and {"{link}"} (a short tracking link).
      </div>
      {error && <div role="status" style={{ color: "#B23131", fontSize: 13, marginBottom: 10 }}>{error}</div>}
      <div className="card-grid" style={{ alignItems: "start" }}>
        {rules.map((r) => {
          const text = drafts[r.event] ?? r.body;
          return (
            <div key={r.event} style={{ background: "#fff", border: "1px solid #E7ECF6", borderRadius: 14, padding: 14, marginBottom: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Check aria-label={`Send when: ${EVENTS[r.event] || r.event}`} checked={r.enabled} onChange={() => change(r.event, { enabled: !r.enabled })} />
                <b style={{ color: C.navy, fontSize: 14, flex: 1 }}>{EVENTS[r.event] || r.event}</b>
                <span style={{ fontSize: 11.5, fontWeight: 800, color: r.enabled ? "#0C7A3D" : "#8792A8" }}>{r.enabled ? "On" : "Off"}</span>
              </div>
              <TextArea aria-label={`${EVENTS[r.event]} message`} value={text} maxLength={600} onChange={(e) => setDrafts((d) => ({ ...d, [r.event]: e.target.value }))} style={{ marginTop: 10, minHeight: 80, fontSize: 13.5 }} />
              {text !== r.body && <Button variant="secondary" onClick={() => change(r.event, { body: text.trim() })} style={{ marginTop: 8, padding: "7px 14px", fontSize: 13 }}>Save message</Button>}
            </div>
          );
        })}
      </div>
    </>
  );
}

export function MessagesTab({ profile }) {
  const [view, setView] = useState("write");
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
      <div style={{ display: "flex", gap: 6, marginBottom: 14, maxWidth: 520 }}>
        {[["write", "Write"], ["auto", "Automatic"], ["history", `History${sent?.length ? ` (${sent.length})` : ""}`]].map(([key, label]) => (
          <Button key={key} variant={view === key ? "primary" : "subtle"} onClick={() => { setView(key); if (key === "history") load(); }} style={{ flex: 1, padding: "9px 4px", fontSize: 13 }}>{label}</Button>
        ))}
      </div>
      {view === "auto" && <AutomaticMessages />}
      {view === "write" && <form onSubmit={save} style={{ background: "#fff", border: "1px solid #E7ECF6", borderRadius: 16, padding: 16, marginBottom: 18, maxWidth: 520 }}>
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
      </form>}
      {view !== "history" ? null : sent === null ? <Spinner /> : sent.length === 0 ? <EmptyState title="No messages yet" /> : (
        <div className="row-list">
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
