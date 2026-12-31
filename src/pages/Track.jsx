import React, { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { LogIn, Loader2, CheckCircle2, Circle, MessageCircle, Phone, Copy, Check, Download, History, Settings, LogOut, ChevronRight, ChevronDown, ArrowLeft, Star } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { useBusinessSettings } from "../lib/useBusinessSettings";
import { BRAND, C, STATUS_FLOW, fmtDate, fmtDateTime } from "../lib/constants";
import { Field, TextInput, PasswordInput, Button, Section, Eyebrow, H2, Badge, Avatar, Spinner } from "../components/UI";
import { RequestQR } from "../components/RequestQR";
import { downloadTicketPdf } from "../lib/generatePdf";
import { ReturnPreferencePicker, ReviewModal } from "../components/TrackExtras";

const SESSION_KEY = "kings-customer"; // sessionStorage: signed out when the tab closes

// Accepts "kdc2026004821" or an old NYT number; anything else is treated as a name.
function normalizeIdentifier(raw) {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const m = cleaned.match(/^(?:KDC|NYT)(\d{4})(\d+)$/);
  return m ? `KDC-${m[1]}-${m[2]}` : raw.trim();
}

function readSession() {
  try { return JSON.parse(sessionStorage.getItem(SESSION_KEY)); } catch { return null; }
}
function writeSession(value) {
  try {
    if (value) sessionStorage.setItem(SESSION_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch { /* storage blocked: the sign-in just won't survive a refresh */ }
}

const card = { background: "#fff", border: "1px solid #E7ECF6", borderRadius: 18, padding: 18, marginBottom: 14, boxShadow: "0 6px 20px rgba(16,42,114,0.06)" };

export default function TrackPage() {
  const { waHref, telHref } = useBusinessSettings();
  const [params] = useSearchParams();
  const linked = params.get("request"); // from a scanned QR code
  const [identifier, setIdentifier] = useState(linked || "");
  const [phone, setPhone] = useState("");
  const [creds, setCreds] = useState(null);
  const [requests, setRequests] = useState([]);
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(() => !!readSession());
  const [error, setError] = useState("");

  async function signIn(id, pass, wanted) {
    setBusy(true);
    setError("");
    const { data, error: rpcError } = await supabase.rpc("customer_portal", { p_identifier: id, p_phone: pass });
    setBusy(false);
    if (rpcError) { setError("Something went wrong. Please try again."); return; }
    if (!data?.length) {
      writeSession(null);
      setCreds(null);
      setError("We couldn't find that. Check your request number or name, and your phone number.");
      return;
    }
    const find = (n) => data.find((r) => r.public_request_number.toLowerCase() === (n || "").toLowerCase());
    setRequests(data);
    setSelected((find(wanted) || find(id) || data[0]).public_request_number);
    setCreds({ id, phone: pass });
    writeSession({ id, phone: pass });
  }

  useEffect(() => {
    const saved = readSession();
    if (saved) signIn(saved.id, saved.phone, linked);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function submit(e) {
    e.preventDefault();
    if (identifier.trim() && phone.trim()) signIn(normalizeIdentifier(identifier), phone.trim());
  }

  function logOut() {
    writeSession(null);
    setCreds(null);
    setRequests([]);
    setIdentifier("");
    setPhone("");
  }

  const record = requests.find((r) => r.public_request_number === selected);

  if (creds && record) {
    return (
      <Portal
        record={record} requests={requests} creds={creds} onSelect={setSelected} onLogOut={logOut}
        onUpdated={(name, newPhone) => signIn(name, newPhone, record.public_request_number)}
        waHref={waHref} telHref={telHref}
      />
    );
  }
  if (busy && readSession()) return <Spinner label="Opening your account…" />;

  return (
    <Section>
      <div className="track-layout" style={{ maxWidth: 980, margin: "0 auto", display: "grid", gap: 40, alignItems: "center" }}>
        <form onSubmit={submit}>
          <div style={{ textAlign: "center", marginBottom: 26 }}>
            <Eyebrow>Track Your Order</Eyebrow>
            <H2>Track My Request</H2>
            <p style={{ color: "#6B7695", fontSize: 14 }}>Sign in with your request number or your name. Your password is the phone number you booked with.</p>
          </div>
          <Field label="Request number or name" required><TextInput value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="KDC-2026-004821 or your name" autoComplete="username" /></Field>
          <Field label="Password (your phone number)" required><PasswordInput value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="07XX XXX XXX" inputMode="tel" autoComplete="current-password" /></Field>
          {error && <div style={{ background: "#FCE8E8", color: "#B23131", padding: 12, borderRadius: 10, fontSize: 13.5, marginBottom: 14 }}>{error}</div>}
          <Button type="submit" variant="primary" full disabled={busy}>
            {busy ? <><Loader2 size={16} className="spin" /> Signing in…</> : <><LogIn size={16} /> Sign In</>}
          </Button>
        </form>
        <div className="nyota-fade-in track-hero-img" style={{ borderRadius: 20, overflow: "hidden" }}>
          <img src="/images/folding-on-bed.jpg" alt="Freshly cleaned laundry, folded and ready" style={{ width: "100%", height: "100%", minHeight: 280, objectFit: "cover", display: "block" }} />
        </div>
      </div>
      <style>{`
        .track-layout { grid-template-columns: 1fr 1fr; }
        @media (max-width: 760px) {
          .track-layout { grid-template-columns: 1fr; }
          .track-hero-img { order: -1; max-height: 220px; }
        }
      `}</style>
    </Section>
  );
}

function Portal({ record, requests, creds, onSelect, onLogOut, onUpdated, waHref, telHref }) {
  const [showHistory, setShowHistory] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [editing, setEditing] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const paid = record.payment_status === "paid";
  const currentIdx = STATUS_FLOW.findIndex((s) => s.key === record.status);
  const statusLabel = record.status === "cancelled" ? "Cancelled" : STATUS_FLOW[currentIdx]?.label;

  async function copy() {
    try { await navigator.clipboard.writeText(record.public_request_number); } catch { return; }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function download(kind) {
    setDownloading(true);
    try { await downloadTicketPdf(record, kind); }
    catch { alert("Couldn't generate the PDF. Please try again."); }
    setDownloading(false);
  }

  const details = [
    ["Customer", record.customer_name],
    ["Service", record.custom_service ? `Other — ${record.custom_service}` : record.service_name],
    ["Quantity", record.quantity_approx || "—"],
    ["Pickup / Drop-off", record.fulfillment_type === "pickup" ? `Pickup — ${record.pickup_area || ""}` : "Drop-off at shop"],
    ["Date", fmtDate(record.created_at)],
    ["Status", STATUS_FLOW[currentIdx]?.label || "Cancelled"],
    ["Amount", record.amount ? `KES ${record.amount}` : "To Be Confirmed"],
    ["Payment", paid ? "Paid" : "Unpaid"],
  ];

  if (showHistory) {
    return (
      <HistoryView
        requests={requests}
        onBack={() => setShowHistory(false)}
        onOpen={(n) => { onSelect(n); setShowHistory(false); window.scrollTo(0, 0); }}
      />
    );
  }

  return (
    <Section style={{ padding: "24px 16px 56px", background: C.paleBlue }}>
      <div className="nyota-fade-in" style={{ maxWidth: 520, margin: "0 auto" }}>
        <div style={{ ...card, padding: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button onClick={() => setShowProfile((v) => !v)} aria-expanded={showProfile} style={{ display: "flex", flex: 1, minWidth: 0, alignItems: "center", gap: 12, background: "none", border: "none", padding: 0, cursor: "pointer", textAlign: "left" }}>
              <Avatar name={record.customer_name} size={52} />
              <span style={{ minWidth: 0 }}>
                <span style={{ display: "flex", alignItems: "center", gap: 4, fontWeight: 800, fontSize: 17, color: C.navy }}>
                  {record.customer_name}
                  <ChevronDown size={16} color="#8792A8" style={{ transform: showProfile ? "rotate(180deg)" : "none", transition: "transform .2s" }} />
                </span>
                <span style={{ display: "block", fontSize: 12.5, fontWeight: 600, color: "#8792A8" }}>{record.public_request_number}</span>
              </span>
            </button>
            <button onClick={() => setEditing((v) => !v)} aria-label="Change name or number" style={{ width: 42, height: 42, flexShrink: 0, borderRadius: 12, border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", background: editing ? C.royal : C.paleBlue }}>
              <Settings size={20} color={editing ? "#fff" : C.royal} />
            </button>
          </div>
          {showProfile && (
            <div className="nyota-fade-in" style={{ marginTop: 12, borderTop: "1px solid #EEF2F7", paddingTop: 6 }}>
              {[["Name", record.customer_name], ["Phone number", creds.phone], ["Request number", record.public_request_number], ["Total requests", requests.length], ["Customer since", fmtDate(requests[requests.length - 1].created_at)]].map(([label, value]) => (
                <div key={label} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13, padding: "6px 0" }}>
                  <span style={{ color: "#8792A8", fontWeight: 600 }}>{label}</span><span style={{ color: C.navy, fontWeight: 700, textAlign: "right" }}>{value}</span>
                </div>
              ))}
              <button onClick={copy} style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 6, background: C.paleBlue, border: "none", borderRadius: 999, padding: "6px 12px", cursor: "pointer", fontWeight: 700, fontSize: 12.5, color: C.royal }}>
                {copied ? <><Check size={13} /> Copied</> : <><Copy size={13} /> Copy request number</>}
              </button>
            </div>
          )}
        </div>

        <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}>
          <Button variant="secondary" onClick={() => setShowHistory(true)} style={{ padding: "9px 22px", fontSize: 13.5 }}><History size={16} /> View history</Button>
        </div>

        {editing && <EditProfile record={record} creds={creds} onDone={(n, p) => { setEditing(false); onUpdated(n, p); }} onCancel={() => setEditing(false)} />}

        {record.pickup_now && !["completed", "cancelled"].includes(record.status) && (
          <div style={{ textAlign: "center", marginBottom: 14, background: "#FCE8E8", color: "#B23131", padding: 12, borderRadius: 12, fontWeight: 700, fontSize: 13.5 }}>
            🔴 Pickup requested now — our team has been notified.
          </div>
        )}
        {record.status === "ready" && (
          <ReturnPreferencePicker key={record.public_request_number} requestNumber={record.public_request_number} phone={creds.phone} current={record.return_method} />
        )}

        <div style={{ ...card, textAlign: "center", border: "none", color: "#fff", background: record.status === "cancelled" ? "#B23131" : record.status === "completed" ? "#0C7A3D" : `linear-gradient(135deg, ${C.bright}, ${C.navy})` }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", opacity: 0.8 }}>Current status</div>
          <div style={{ fontSize: 24, fontWeight: 800, marginTop: 4, fontFamily: "'Plus Jakarta Sans', sans-serif" }}>{statusLabel}</div>
        </div>

        <div style={card}>
          <div style={{ fontWeight: 800, color: C.navy, marginBottom: 12 }}>Progress</div>
          {record.status === "cancelled" ? <div style={{ color: "#B23131", fontWeight: 700, fontSize: 13.5 }}>This request was cancelled.</div> : STATUS_FLOW.map((s, i) => {
            const at = record.timeline?.find((h) => h.status === s.key)?.created_at;
            return (
              <div key={s.key} style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 6 }}>
                {i < currentIdx || record.status === "completed" ? <CheckCircle2 size={18} color="#0C7A3D" /> : i === currentIdx ? <div style={{ width: 18, height: 18, borderRadius: "50%", background: C.bright }} /> : <Circle size={18} color="#D8DEEC" />}
                <div style={{ fontSize: 13.5, fontWeight: i <= currentIdx ? 700 : 500, color: i <= currentIdx ? C.navy : "#A6AFC6" }}>{s.label}</div>
                {at && i <= currentIdx && <div style={{ fontSize: 11, color: "#A6AFC6", marginLeft: "auto" }}>{fmtDateTime(at)}</div>}
              </div>
            );
          })}
          {record.status === "completed" && <Button variant="primary" full onClick={() => setShowReview(true)} style={{ marginTop: 10 }}><Star size={16} /> Leave a Review</Button>}
        </div>

        <div style={card}>
          <div style={{ fontWeight: 800, color: C.navy, marginBottom: 6 }}>Details</div>
          {details.map(([label, value]) => (
            <div key={label} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13, padding: "8px 0", borderBottom: "1px dashed #E7ECF6" }}>
              <span style={{ color: "#8792A8", fontWeight: 600 }}>{label}</span><span style={{ color: C.navy, fontWeight: 600, textAlign: "right" }}>{value}</span>
            </div>
          ))}
        </div>

        <div style={{ ...card, display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
          <RequestQR requestNumber={record.public_request_number} />
          <Button variant="primary" full disabled={!paid || downloading} onClick={() => download("receipt")}><Download size={16} /> Download Receipt</Button>
          {!paid && (
            <>
              <div style={{ fontSize: 12.5, color: "#8792A8", textAlign: "center" }}>The receipt unlocks once payment is confirmed.</div>
              <Button variant="secondary" full disabled={downloading} onClick={() => download("ticket")}><Download size={16} /> Download Ticket</Button>
            </>
          )}
        </div>

        <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
          {waHref() && <Button variant="whatsapp" onClick={() => window.open(waHref(`Hello ${BRAND}, I am asking about request ${record.public_request_number}.`), "_blank")}><MessageCircle size={16} /> WhatsApp Us</Button>}
          {telHref && <Button variant="secondary" onClick={() => window.open(telHref)}><Phone size={16} /> Call Us</Button>}
          <Button variant="danger" onClick={onLogOut}><LogOut size={16} /> Log Out</Button>
        </div>
      </div>
      {showReview && <ReviewModal requestNumber={record.public_request_number} serviceName={record.custom_service || record.service_name} onClose={() => setShowReview(false)} />}
    </Section>
  );
}

function HistoryView({ requests, onBack, onOpen }) {
  return (
    <Section style={{ padding: "20px 16px 56px", background: C.paleBlue, minHeight: "70vh" }}>
      <div className="nyota-fade-in" style={{ maxWidth: 520, margin: "0 auto" }}>
        <Button variant="subtle" onClick={onBack} style={{ padding: "8px 13px", fontSize: 13, marginBottom: 14, background: "#fff" }}><ArrowLeft size={15} /> Back</Button>
        <H2>Your history</H2>
        {requests.map((r) => (
          <div key={r.public_request_number} style={card}>
            <button onClick={() => onOpen(r.public_request_number)} style={{ display: "flex", width: "100%", justifyContent: "space-between", alignItems: "center", gap: 10, background: "none", border: "none", padding: 0, cursor: "pointer", textAlign: "left" }}>
              <span>
                <span style={{ display: "block", fontWeight: 800, fontSize: 14, color: C.navy }}>{r.public_request_number}</span>
                <span style={{ fontSize: 12, color: "#8792A8" }}>{r.service_name || r.custom_service}</span>
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: 6 }}><Badge status={r.status} /><ChevronRight size={16} color="#8792A8" /></span>
            </button>
            <div style={{ marginTop: 10, borderTop: "1px solid #EEF2F7", paddingTop: 8 }}>
              {[...(r.timeline || [])].reverse().map((h, i) => (
                <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 12.5, padding: "4px 0" }}>
                  <span style={{ color: C.navy, fontWeight: 600 }}>{STATUS_FLOW.find((x) => x.key === h.status)?.label || "Cancelled"}</span>
                  <span style={{ color: "#8792A8" }}>{fmtDateTime(h.created_at)}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}

function EditProfile({ record, creds, onDone, onCancel }) {
  const [name, setName] = useState(record.customer_name);
  const [phone, setPhone] = useState(creds.phone);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { data, error: rpcError } = await supabase.rpc("customer_update_profile", {
      p_identifier: creds.id, p_phone: creds.phone, p_new_name: name, p_new_phone: phone,
    });
    setBusy(false);
    if (rpcError || data !== "ok") { setError(rpcError ? "Couldn't save. Please try again." : data); return; }
    onDone(name.trim(), phone.trim());
  }

  return (
    <form onSubmit={save} style={card}>
      <Field label="Your name" required><TextInput value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Phone number" required hint="This also becomes your new password"><TextInput value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" /></Field>
      {error && <div style={{ color: "#B23131", fontSize: 13, marginBottom: 10 }}>{error}</div>}
      <div style={{ display: "flex", gap: 8 }}>
        <Button type="submit" variant="primary" disabled={busy} style={{ flex: 1 }}>{busy ? "Saving…" : "Save"}</Button>
        <Button variant="subtle" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}
