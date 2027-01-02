import React, { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Phone, MessageCircle, KeyRound, ChevronRight, Ban } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { C, fmtDate, normalizeKenyanPhone } from "../lib/constants";
import { Button, Section, H2, Badge, Field, TextInput, Select, Spinner, EmptyState, Avatar } from "./UI";
import { confirmDialog } from "./controls";

const card = { background: "#fff", border: "1px solid #E7ECF6", borderRadius: 16, padding: 16, marginBottom: 12 };

// Change a customer's username, name, phone or email, and reset their password.
export function CustomerSettings({ accountId, onChanged }) {
  const [account, setAccount] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("admin_customer", { p_account: accountId });
    if (error || !data) { setMessage("Couldn't load this customer."); return; }
    setAccount(data);
    setForm({ username: data.username, name: data.name, phone: data.phone, email: data.email || "" });
  }, [accountId]);
  useEffect(() => { load(); }, [load]);

  if (!form) return <div style={card}>{message || "Loading…"}</div>;
  const set = (key) => (e) => { setForm((f) => ({ ...f, [key]: e.target.value })); setMessage(""); };

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    const { data, error } = await supabase.rpc("admin_update_account", {
      p_account: accountId, p_username: form.username, p_name: form.name, p_phone: form.phone, p_email: form.email,
    });
    setBusy(false);
    setMessage(error ? error.message : data === "ok" ? "✓ Saved" : data);
    if (!error && data === "ok") { load(); onChanged?.(); }
  }

  async function reset() {
    if (!(await confirmDialog({ title: "Reset password?", body: `${account.username} will get the default password.`, confirm: "Reset" }))) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("admin_reset_account", { p_account: accountId });
    const { data: setting } = await supabase.from("app_settings").select("value").eq("key", "customer_default_password").single();
    setBusy(false);
    setMessage(error ? error.message : data === "ok" ? `✓ Password is now ${setting?.value || "the default"}. They must change it when they sign in.` : data);
    load();
  }

  return (
    <form onSubmit={save} className="nyota-fade-in" style={card}>
      <Field label="Username" required><TextInput value={form.username} onChange={set("username")} /></Field>
      <Field label="Name" required><TextInput value={form.name} onChange={set("name")} /></Field>
      <Field label="Phone number" required><TextInput value={form.phone} onChange={set("phone")} inputMode="tel" /></Field>
      <Field label="Email" hint="Optional"><TextInput type="email" value={form.email} onChange={set("email")} /></Field>
      <div style={{ fontSize: 12.5, color: "#8792A8", marginBottom: 12 }}>
        {account.must_change ? "Password was reset, waiting for them to choose a new one." : account.phone_is_password ? "Password: their phone number." : "They set their own password."}
      </div>
      {message && <div role="status" style={{ fontSize: 13, color: message.startsWith("✓") ? "#0C7A3D" : "#B23131", marginBottom: 10 }}>{message}</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <Button type="submit" variant="primary" disabled={busy} style={{ flex: 1 }}>Save changes</Button>
        <Button variant="secondary" disabled={busy} onClick={reset} style={{ flex: 1 }}><KeyRound size={16} /> Reset password</Button>
      </div>
    </form>
  );
}

const SORTS = {
  recent: ["Latest order", (a, b) => String(b.last_order || "").localeCompare(String(a.last_order || ""))],
  name: ["Name A–Z", (a, b) => a.name.localeCompare(b.name)],
  orders: ["Most orders", (a, b) => b.orders - a.orders],
  paid: ["Paid the most", (a, b) => b.paid - a.paid],
  owed: ["Owes the most", (a, b) => b.owed - a.owed],
  newest: ["Newest customer", (a, b) => String(b.created_at).localeCompare(String(a.created_at))],
};

function BlockCard({ customer, onChanged }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function change(blocked) {
    const yes = await confirmDialog(blocked
      ? { title: `Block ${customer.name}?`, body: "They are signed out and can't sign in or book with this number.", confirm: "Block", danger: true }
      : { title: `Unblock ${customer.name}?`, body: "They can sign in and book again.", confirm: "Unblock" });
    if (!yes) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("set_customer_blocked", { p_account: customer.id, p_blocked: blocked, p_reason: reason });
    setBusy(false);
    setMessage(error ? error.message : data === "ok" ? "" : data);
    if (!error && data === "ok") { setReason(""); onChanged(); }
  }

  return (
    <div style={{ ...card, borderColor: customer.blocked ? "#F0B4B4" : "#E7ECF6" }}>
      {customer.blocked ? (
        <>
          <div style={{ fontWeight: 800, color: "#B23131", marginBottom: 4 }}>Blocked</div>
          {customer.blocked_reason && <div style={{ fontSize: 13, color: "#6B7695", marginBottom: 10 }}>{customer.blocked_reason}</div>}
          <Button variant="secondary" full disabled={busy} onClick={() => change(false)}>Unblock</Button>
        </>
      ) : (
        <>
          <TextInput aria-label="Reason for blocking" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="Reason (optional)" style={{ marginBottom: 10 }} />
          <Button variant="danger" full disabled={busy} onClick={() => change(true)}><Ban size={15} /> Block customer</Button>
        </>
      )}
      {message && <div role="status" style={{ color: "#B23131", fontSize: 13, marginTop: 8 }}>{message}</div>}
    </div>
  );
}

export function CustomersTab({ onOpen }) {
  const [view, setView] = useState("all");
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("recent");
  const [error, setError] = useState("");

  useEffect(() => {
    supabase.rpc("admin_customers").then(({ data, error: e }) => { setRows(data || []); setError(e?.message || ""); });
  }, []);
  if (!rows) return <Spinner />;

  const blockedCount = rows.filter((c) => c.blocked).length;
  const shown = rows.filter((c) => (view === "all" || c.blocked) && `${c.name} ${c.username} ${c.phone}`.toLowerCase().includes(q.trim().toLowerCase())).sort(SORTS[sort][1]);

  return (
    <Section>
      <H2>Customers</H2>
      <div style={{ display: "flex", gap: 8, marginBottom: 12, maxWidth: 360 }}>
        {[["all", "All"], ["blocked", `Blocked (${blockedCount})`]].map(([key, label]) => (
          <Button key={key} variant={view === key ? "primary" : "subtle"} onClick={() => setView(key)} style={{ flex: 1, padding: "9px 6px", fontSize: 13 }}>{label}</Button>
        ))}
      </div>
      <div style={{ display: "flex", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
        <TextInput placeholder="Search name, username, phone…" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 300 }} />
        <Select aria-label="Sort customers" value={sort} onChange={(e) => setSort(e.target.value)} style={{ maxWidth: 200 }}>
          {Object.entries(SORTS).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
        </Select>
      </div>
      <div style={{ fontSize: 12.5, color: "#8792A8", marginBottom: 10 }}>{shown.length} customer{shown.length === 1 ? "" : "s"}</div>
      {error && <div style={{ color: "#B23131", fontSize: 13 }}>{error}</div>}
      {shown.length === 0 && <EmptyState title={view === "blocked" ? "Nobody is blocked" : "No customers found"} />}
      <div className="card-grid">
      {shown.map((c) => (
        <button key={c.id} onClick={() => onOpen(c.id)} style={{ ...card, width: "100%", display: "flex", alignItems: "center", gap: 12, cursor: "pointer", textAlign: "left" }}>
          <Avatar name={c.name} size={42} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", fontWeight: 700, fontSize: 14, color: C.navy }}>{c.name}{c.blocked && <span style={{ color: "#B23131", fontSize: 11 }}> · Blocked</span>}</span>
            <span style={{ display: "block", fontSize: 12, color: "#8792A8" }}>@{c.username} · {c.phone}</span>
          </span>
          <span style={{ textAlign: "right", fontSize: 12, color: "#4A5578", fontWeight: 700 }}>{c.orders} order{c.orders === 1 ? "" : "s"}</span>
          <ChevronRight size={17} color="#8792A8" />
        </button>
      ))}
      </div>
    </Section>
  );
}

export function CustomerProfile({ id, onBack, onOpenRequest }) {
  const [c, setC] = useState(null);
  const [tab, setTab] = useState("orders");
  const [missing, setMissing] = useState(false);
  const load = useCallback(async () => {
    const { data } = await supabase.rpc("admin_customer", { p_account: id });
    setC(data); setMissing(!data);
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const back = <Button variant="subtle" onClick={onBack} style={{ padding: "8px 13px", fontSize: 13, marginBottom: 14 }}><ArrowLeft size={15} /> Back</Button>;
  if (missing) return <Section style={{ padding: 16 }}>{back}<EmptyState title="Customer not found" /></Section>;
  if (!c) return <Spinner />;

  const wa = normalizeKenyanPhone(c.phone);
  const paid = c.requests.filter((r) => r.payment_status === "paid").reduce((s, r) => s + Number(r.amount || 0), 0);
  const owed = c.requests.filter((r) => r.payment_status !== "paid" && r.status !== "cancelled").reduce((s, r) => s + Number(r.amount || 0), 0);
  const saved = c.saved_details;

  return (
    <Section style={{ padding: "16px 16px 48px", background: C.paleBlue, minHeight: "100%" }}>
      <div className="nyota-fade-in" style={{ maxWidth: 720, margin: "0 auto" }}>
        {back}
        <div style={card}>
          <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
            <Avatar name={c.name} size={64} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 800, fontSize: 19, color: C.navy }}>{c.name}</div>
              <div style={{ fontSize: 13, color: "#8792A8" }}>@{c.username} · {c.phone}</div>
              <div style={{ fontSize: 12.5, color: "#8792A8" }}>Customer since {fmtDate(c.created_at)}</div>
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8, margin: "14px 0" }}>
            {[["Orders", c.requests.length], ["Paid (KES)", paid.toLocaleString()], ["Owes (KES)", owed.toLocaleString()]].map(([label, value]) => (
              <div key={label} style={{ background: C.paleBlue, borderRadius: 12, padding: 10, textAlign: "center" }}>
                <div style={{ fontWeight: 800, fontSize: 18, color: C.navy }}>{value}</div>
                <div style={{ fontSize: 11, color: "#8792A8", fontWeight: 600 }}>{label}</div>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Button variant="primary" onClick={() => window.open(`tel:+${wa}`)}><Phone size={15} /> Call</Button>
            <Button variant="whatsapp" onClick={() => window.open(`https://wa.me/${wa}`, "_blank")}><MessageCircle size={15} /> WhatsApp</Button>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          {[["orders", "Orders"], ["address", "Saved address"], ["settings", "Settings"]].map(([key, label]) => (
            <Button key={key} variant={tab === key ? "primary" : "subtle"} onClick={() => setTab(key)} style={{ flex: 1, padding: "9px 6px", fontSize: 13 }}>{label}</Button>
          ))}
        </div>
        {tab === "orders" && (c.requests.length === 0 ? <EmptyState title="No orders yet" /> : c.requests.map((r) => (
          <button key={r.id} onClick={() => onOpenRequest(r.id)} style={{ ...card, width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, cursor: "pointer", textAlign: "left" }}>
            <span>
              <span style={{ display: "block", fontWeight: 700, fontSize: 14, color: C.navy }}>{r.public_request_number}</span>
              <span style={{ fontSize: 12, color: "#8792A8" }}>{r.service_name} · {fmtDate(r.created_at)}{r.amount ? ` · KES ${r.amount}` : ""}</span>
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}><Badge status={r.status} /><ChevronRight size={16} color="#8792A8" /></span>
          </button>
        )))}
        {tab === "address" && (saved?.pickupArea || saved?.pickupLocation ? (
          <div style={card}>
            {[["Area", saved.pickupArea], ["Location", saved.pickupLocation], ["Directions", saved.pickupDirections], ["County / ward", [saved.pickupCounty, saved.pickupConstituency, saved.pickupWard].filter(Boolean).join(" / ")]].map(([label, value]) => (
              <div key={label} style={{ padding: "8px 0", borderBottom: "1px solid #F0F3FA", fontSize: 13.5 }}><b style={{ color: "#8792A8" }}>{label}:</b> <span style={{ color: C.navy }}>{value || "—"}</span></div>
            ))}
          </div>
        ) : <EmptyState title="No saved address" desc="It appears here when the customer chooses to save it while booking." />)}
        {tab === "settings" && <><CustomerSettings accountId={id} onChanged={load} /><BlockCard customer={c} onChanged={load} /></>}
      </div>
    </Section>
  );
}
