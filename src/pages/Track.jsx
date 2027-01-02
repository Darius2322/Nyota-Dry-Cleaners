import React, { useState, useEffect, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { LogIn, Loader2, CheckCircle2, Circle, MessageCircle, Phone, Copy, Check, Download, History, Settings, LogOut, ChevronRight, ChevronDown, ArrowLeft, Star, Share2 } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { useBusinessSettings } from "../lib/useBusinessSettings";
import { serviceLabel, BRAND, C, STATUS_FLOW, fmtDate, fmtDateTime } from "../lib/constants";
import { Field, TextInput, PasswordInput, Button, Section, Eyebrow, H2, Badge, Avatar, Spinner, EmptyState } from "../components/UI";
import { RequestQR } from "../components/RequestQR";
import { notify } from "../components/controls";
import { downloadTicketPdf, shareTicketPdf } from "../lib/generatePdf";
import { ReturnPreferencePicker, ReviewModal, SomeoneElse } from "../components/TrackExtras";
import { SavedDetailsCard } from "../components/SavedDetailsCard";

const SESSION_KEY = "kings-customer"; // sessionStorage: signed out when the tab closes
const iconButton = { height: 42, width: 42, flexShrink: 0, borderRadius: 12, border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", background: "#EEF4FF" };

// The browser only keeps a sign-in token, never the password.
function readToken() {
  try { return sessionStorage.getItem(SESSION_KEY) || ""; } catch { return ""; }
}
function writeToken(token) {
  try {
    if (token) sessionStorage.setItem(SESSION_KEY, token);
    else sessionStorage.removeItem(SESSION_KEY);
  } catch { /* storage blocked: the sign-in just won't survive a refresh */ }
}

const card = { background: "#fff", border: "1px solid #E7ECF6", borderRadius: 18, padding: 18, marginBottom: 14, boxShadow: "0 6px 20px rgba(16,42,114,0.06)" };
const errorBox = { background: "#FCE8E8", color: "#B23131", padding: 12, borderRadius: 10, fontSize: 13.5, marginBottom: 14 };

export default function TrackPage() {
  const { waHref, telHref } = useBusinessSettings();
  const [params] = useSearchParams();
  const linked = params.get("request"); // from a scanned QR code
  const [identifier, setIdentifier] = useState(linked || "");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState(readToken);
  const [me, setMe] = useState(null);
  const [selected, setSelected] = useState(linked);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [forgot, setForgot] = useState(false);

  const signedOut = useCallback((message = "") => {
    writeToken("");
    setToken("");
    setMe(null);
    setPassword("");
    setError(message);
  }, []);

  const load = useCallback(async (t) => {
    const { data, error: rpcError } = await supabase.rpc("customer_me", { p_token: t });
    if (rpcError) signedOut("Something went wrong. Please sign in again.");
    else if (!data) signedOut("Your sign-in has ended. Please sign in again.");
    else setMe(data);
  }, [signedOut]);

  useEffect(() => { if (token) load(token); }, [token, load]);

  async function submit(e) {
    e.preventDefault();
    if (!identifier.trim() || !password) return;
    setBusy(true);
    setError("");
    const { data, error: rpcError } = await supabase.rpc("customer_sign_in", { p_identifier: identifier.trim(), p_password: password });
    setBusy(false);
    if (rpcError || !data?.token) { setError(data?.error || "Something went wrong. Please try again."); return; }
    writeToken(data.token);
    setToken(data.token);
  }

  function logOut() {
    supabase.rpc("customer_sign_out", { p_token: token }).then(() => {});
    setIdentifier("");
    setSelected(null);
    signedOut();
  }

  if (token && !me) return <Spinner label="Opening your account…" />;

  if (me?.account.must_change) {
    return (
      <Section>
        <div style={{ maxWidth: 420, margin: "0 auto" }}>
          <Eyebrow>Password reset</Eyebrow>
          <H2>Choose a new password</H2>
          <p style={{ color: "#6B7695", fontSize: 14 }}>Your password was reset. Set your own before you continue.</p>
          <PasswordForm token={token} skipCurrent onDone={() => load(token)} />
          <Button variant="subtle" full onClick={logOut} style={{ marginTop: 10 }}>Log out</Button>
        </div>
      </Section>
    );
  }

  if (me) {
    const record = me.requests.find((r) => r.public_request_number === selected) || me.requests[0];
    if (record) {
      return (
        <Portal
          record={record} requests={me.requests} account={me.account} token={token} onSelect={setSelected} onLogOut={logOut}
          onUpdated={() => load(token)} waHref={waHref} telHref={telHref}
        />
      );
    }
    return (
      <Section>
        <EmptyState title="No requests on this account" desc="Book a service and it will show here." />
        <div style={{ textAlign: "center" }}><Button variant="subtle" onClick={logOut}>Log out</Button></div>
      </Section>
    );
  }

  return (
    <Section>
      <div className="track-layout" style={{ maxWidth: 980, margin: "0 auto", display: "grid", gap: 40, alignItems: "center" }}>
        <form onSubmit={submit}>
          <div style={{ textAlign: "center", marginBottom: 26 }}>
            <Eyebrow>Track Your Order</Eyebrow>
            <H2>Track My Request</H2>
            <p style={{ color: "#6B7695", fontSize: 14 }}>Sign in with your username, phone number or request number. Until you change it, your password is the phone number you booked with.</p>
          </div>
          <Field label="Username, phone or request number" required><TextInput value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="Username, 07XX… or KDC-2026-…" autoComplete="username" /></Field>
          <Field label="Password or PIN" required><PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" /></Field>
          {error && <div style={errorBox}>{error}</div>}
          <Button type="submit" variant="primary" full disabled={busy}>
            {busy ? <><Loader2 size={16} className="spin" /> Signing in…</> : <><LogIn size={16} /> Sign In</>}
          </Button>
          <button type="button" onClick={() => setForgot((v) => !v)} style={{ display: "block", margin: "14px auto 0", background: "none", border: "none", color: C.royal, fontWeight: 700, fontSize: 13.5, cursor: "pointer" }}>Forgot password?</button>
          {forgot && (
            <div style={{ ...card, marginTop: 10, textAlign: "center", fontSize: 13.5, color: "#4A5578" }}>
              Contact us and we'll reset it for you.
              <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap", marginTop: 10 }}>
                {waHref() && <Button variant="whatsapp" onClick={() => window.open(waHref(`Hello ${BRAND}, please reset my tracking password.`), "_blank")}><MessageCircle size={16} /> WhatsApp</Button>}
                {telHref && <Button variant="secondary" onClick={() => window.open(telHref)}><Phone size={16} /> Call</Button>}
              </div>
            </div>
          )}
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

function Portal({ record, requests, account, token, onSelect, onLogOut, onUpdated, waHref, telHref }) {
  const [showHistory, setShowHistory] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [editing, setEditing] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [showTracking, setShowTracking] = useState(true);
  const [shareNote, setShareNote] = useState("");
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
    catch { notify("Couldn't generate the PDF. Please try again."); }
    setDownloading(false);
  }

  async function share() {
    setDownloading(true);
    setShareNote("");
    try { setShareNote(await shareTicketPdf(record, paid ? "receipt" : "ticket")); }
    catch { setShareNote("Couldn't prepare the ticket. Please try again."); }
    setDownloading(false);
  }

  const details = [
    ["Customer", record.customer_name],
    ["Service", serviceLabel(record.service_name, record.custom_service)],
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
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button onClick={() => setShowProfile((v) => !v)} aria-expanded={showProfile} style={{ display: "flex", flex: 1, minWidth: 0, alignItems: "center", gap: 10, background: "none", border: "none", padding: 0, cursor: "pointer", textAlign: "left" }}>
              <Avatar name={account.name} size={44} />
              <span style={{ minWidth: 0 }}>
                <span style={{ display: "flex", alignItems: "center", gap: 4, fontWeight: 800, fontSize: 16, color: C.navy }}>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{account.name}</span>
                  <ChevronDown size={15} color="#8792A8" style={{ flexShrink: 0, transform: showProfile ? "rotate(180deg)" : "none", transition: "transform .2s" }} />
                </span>
                <span style={{ display: "block", whiteSpace: "nowrap", fontSize: 11.5, fontWeight: 600, color: "#8792A8" }}>{record.public_request_number}</span>
              </span>
            </button>
            <button onClick={() => setShowHistory(true)} style={{ ...iconButton, width: 52, flexDirection: "column", gap: 1, fontWeight: 700, fontSize: 10.5, color: C.royal }}>
              <History size={17} /> History
            </button>
            <button onClick={() => setEditing((v) => !v)} aria-label="Account settings" style={{ ...iconButton, background: editing ? C.royal : C.paleBlue }}>
              <Settings size={19} color={editing ? "#fff" : C.royal} />
            </button>
          </div>
          {showProfile && (
            <div className="nyota-fade-in" style={{ marginTop: 12, borderTop: "1px solid #EEF2F7", paddingTop: 6 }}>
              {[["Name", account.name], ["Username", account.username], ["Phone number", account.phone], ["Email", account.email || "—"], ["Request number", record.public_request_number], ["Total requests", requests.length], ["Customer since", fmtDate(requests[requests.length - 1].created_at)]].map(([label, value]) => (
                <div key={label} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13, padding: "6px 0" }}>
                  <span style={{ color: "#8792A8", fontWeight: 600 }}>{label}</span><span style={{ color: C.navy, fontWeight: 700, textAlign: "right", overflowWrap: "anywhere" }}>{value}</span>
                </div>
              ))}
              <button onClick={copy} style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 6, background: C.paleBlue, border: "none", borderRadius: 999, padding: "6px 12px", cursor: "pointer", fontWeight: 700, fontSize: 12.5, color: C.royal }}>
                {copied ? <><Check size={13} /> Copied</> : <><Copy size={13} /> Copy request number</>}
              </button>
            </div>
          )}
        </div>

        {editing && (
          <>
            <EditProfile account={account} token={token} onDone={onUpdated} />
            <SavedDetailsCard token={token} account={account} />
            <div style={card}>
              <div style={{ fontWeight: 800, color: C.navy, marginBottom: 10 }}>Change password or PIN</div>
              <PasswordForm token={token} phoneIsPassword={account.phone_is_password} onDone={onUpdated} />
            </div>
          </>
        )}

        <div style={{ ...card, padding: 0, overflow: "hidden" }}>
          <button onClick={() => setShowTracking((v) => !v)} aria-expanded={showTracking} style={{ display: "flex", width: "100%", alignItems: "center", justifyContent: "space-between", gap: 10, padding: 18, background: "none", border: "none", cursor: "pointer" }}>
            <span style={{ fontWeight: 800, fontSize: 16, color: C.navy }}>Tracking</span>
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Badge status={record.status} />
              <ChevronDown size={18} color="#8792A8" style={{ transform: showTracking ? "rotate(180deg)" : "none", transition: "transform .2s" }} />
            </span>
          </button>
          {showTracking && (
            <div className="nyota-fade-in" style={{ padding: "0 18px 18px" }}>
              <div style={{ textAlign: "center", color: "#fff", borderRadius: 14, padding: 16, marginBottom: 16, background: record.status === "cancelled" ? "#B23131" : record.status === "completed" ? "#0C7A3D" : `linear-gradient(135deg, ${C.bright}, ${C.navy})` }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", opacity: 0.8 }}>Current status</div>
                <div style={{ fontSize: 24, fontWeight: 800, marginTop: 4, fontFamily: "'Plus Jakarta Sans', sans-serif" }}>{statusLabel}</div>
              </div>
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
          {!["completed", "cancelled"].includes(record.status) && <SomeoneElse key={record.public_request_number} record={record} phone={account.phone} onSaved={onUpdated} />}
          {record.status === "completed" && <Button variant="primary" full onClick={() => setShowReview(true)} style={{ marginTop: 10 }}><Star size={16} /> Leave a Review</Button>}
            </div>
          )}
        </div>

        {record.pickup_now && !["completed", "cancelled"].includes(record.status) && (
          <div style={{ textAlign: "center", marginBottom: 14, background: "#FCE8E8", color: "#B23131", padding: 12, borderRadius: 12, fontWeight: 700, fontSize: 13.5 }}>
            🔴 Pickup requested now — our team has been notified.
          </div>
        )}
        {record.status === "ready" && (
          <ReturnPreferencePicker key={`${record.public_request_number}-${record.return_method}`} requestNumber={record.public_request_number} phone={account.phone} current={record.return_method} onSet={onUpdated} />
        )}

        <div style={card}>
          <div style={{ fontWeight: 800, color: C.navy, marginBottom: 6 }}>Details</div>
          {details.map(([label, value]) => (
            <div key={label} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13, padding: "8px 0", borderBottom: "1px dashed #E7ECF6" }}>
              <span style={{ color: "#8792A8", fontWeight: 600 }}>{label}</span><span style={{ color: C.navy, fontWeight: 600, textAlign: "right" }}>{value}</span>
            </div>
          ))}
        </div>

        <div style={{ ...card, display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
          <RequestQR requestNumber={record.public_request_number} shareCode={record.share_code} />
          <Button variant="secondary" full disabled={downloading} onClick={share}><Share2 size={16} /> Share {paid ? "Receipt" : "Ticket"}</Button>
          {shareNote && <div role="status" style={{ fontSize: 12.5, color: "#4A5578", textAlign: "center" }}>{shareNote}</div>}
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

function EditProfile({ account, token, onDone }) {
  const [form, setForm] = useState({ username: account.username, name: account.name, phone: account.phone, email: account.email || "", current: "" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const set = (key) => (e) => { setForm((f) => ({ ...f, [key]: e.target.value })); setMessage(""); };

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    const { data, error } = await supabase.rpc("customer_save_profile", {
      p_token: token, p_current: form.current, p_username: form.username, p_name: form.name, p_phone: form.phone, p_email: form.email,
    });
    setBusy(false);
    if (error || data !== "ok") { setMessage(error ? "Couldn't save. Please try again." : data); return; }
    setForm((f) => ({ ...f, current: "" }));
    setMessage("ok");
    onDone();
  }

  return (
    <form onSubmit={save} style={card}>
      <div style={{ fontWeight: 800, color: C.navy, marginBottom: 10 }}>Your details</div>
      <Field label="Username" required hint="Yours alone. You can sign in with it."><TextInput value={form.username} onChange={set("username")} autoComplete="username" /></Field>
      <Field label="Your name" required><TextInput value={form.name} onChange={set("name")} /></Field>
      <Field label="Phone number" required><TextInput value={form.phone} onChange={set("phone")} inputMode="tel" /></Field>
      <Field label="Email" hint="Optional"><TextInput type="email" value={form.email} onChange={set("email")} /></Field>
      <Field label="Current password" required><PasswordInput value={form.current} onChange={set("current")} autoComplete="current-password" /></Field>
      {message && <div role="status" style={{ color: message === "ok" ? "#0C7A3D" : "#B23131", fontSize: 13, marginBottom: 10 }}>{message === "ok" ? "✓ Saved" : message}</div>}
      <Button type="submit" variant="primary" full disabled={busy || !form.current}>{busy ? "Saving…" : "Save details"}</Button>
    </form>
  );
}

function PasswordForm({ token, skipCurrent, phoneIsPassword, onDone }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function save(e) {
    e.preventDefault();
    if (next !== again) { setMessage("The two new passwords don't match."); return; }
    setBusy(true);
    setMessage("");
    const { data, error } = await supabase.rpc("customer_set_password", { p_token: token, p_current: current, p_new: next });
    setBusy(false);
    if (error || data !== "ok") { setMessage(error ? "Couldn't save. Please try again." : data); return; }
    setCurrent(""); setNext(""); setAgain("");
    setMessage("ok");
    onDone();
  }

  return (
    <form onSubmit={save}>
      {!skipCurrent && <Field label="Current password" required hint={phoneIsPassword ? "This is your phone number" : undefined}><PasswordInput value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" /></Field>}
      <Field label="New password or PIN" required hint="At least 4 characters"><PasswordInput value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" /></Field>
      <Field label="Type it again" required><PasswordInput value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" /></Field>
      {message && <div role="status" style={{ color: message === "ok" ? "#0C7A3D" : "#B23131", fontSize: 13, marginBottom: 10 }}>{message === "ok" ? "✓ Password changed" : message}</div>}
      <Button type="submit" variant="primary" full disabled={busy || !next || !again}>{busy ? "Saving…" : "Change password"}</Button>
    </form>
  );
}
