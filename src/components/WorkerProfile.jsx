import React, { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Phone, MessageCircle, KeyRound, Pause, Play, Pencil, ChevronRight } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { C, fmtDate, fmtDateTime, lastSeen, normalizeKenyanPhone } from "../lib/constants";
import { AccessSettings } from "./AccessSettings";
import { useStaffRecord, TimeRecord, DaysOff, StatePill } from "./Staff";
import { Button, Section, Badge, Field, TextInput, Select, Spinner, EmptyState, Avatar } from "./UI";

const card = { background: "#fff", border: "1px solid #E7ECF6", borderRadius: 16, padding: 16, marginBottom: 12 };
const row = { ...card, width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, cursor: "pointer", textAlign: "left" };

export function WorkerProfile({ id, version, busy, onBack, onOpenRequest, onSaved, onReset, onToggle }) {
  const [w, setW] = useState(undefined);
  const [tab, setTab] = useState("about");
  const [form, setForm] = useState(null);
  const [message, setMessage] = useState("");
  const [record, reloadRecord] = useStaffRecord(id);

  const load = useCallback(async () => {
    const { data } = await supabase.rpc("admin_worker", { p_id: id });
    setW(data || null);
  }, [id]);
  useEffect(() => { load(); }, [load, version]);

  const back = <Button variant="subtle" onClick={onBack} style={{ padding: "8px 13px", fontSize: 13, marginBottom: 14 }}><ArrowLeft size={15} /> Back</Button>;
  if (w === undefined) return <Spinner />;
  if (!w) return <Section style={{ padding: 16 }}>{back}<EmptyState title="Worker not found" /></Section>;

  const wa = w.phone ? normalizeKenyanPhone(w.phone) : "";
  const jobs = w.requests;
  const done = jobs.filter((r) => r.status === "completed");
  const active = jobs.filter((r) => !["completed", "cancelled"].includes(r.status));
  const customers = new Map();
  jobs.forEach((r) => {
    const key = r.phone || r.customer_name;
    const c = customers.get(key) || { name: r.customer_name, phone: r.phone, orders: 0, last: r.created_at, id: r.id };
    c.orders += 1;
    customers.set(key, c);
  });

  async function saveDetails(e) {
    e.preventDefault();
    if (form.full_name.trim().length < 2) { setMessage("Enter their name."); return; }
    const { data, error } = await supabase.from("profiles").update({ full_name: form.full_name.trim(), phone: form.phone.trim(), role: form.role }).eq("id", id).select("id");
    if (error || !data?.length) { setMessage(error?.message || "Couldn't save."); return; }
    setForm(null);
    onSaved();
  }

  const action = { padding: "9px 10px", fontSize: 13, flex: "1 1 130px" };
  return (
    <Section style={{ padding: "16px 16px 48px", background: C.paleBlue, minHeight: "100%" }}>
      <div className="nyota-fade-in" style={{ maxWidth: 720, margin: "0 auto" }}>
        {back}
        <div style={card}>
          <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
            <Avatar name={w.full_name} size={68} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 800, fontSize: 19, color: C.navy }}>{w.full_name}</div>
              <div style={{ fontSize: 13, color: "#8792A8", marginBottom: 4 }}>{w.role}</div>
              <Badge status={w.is_active ? "confirmed" : "cancelled"} label={w.is_active ? "Active" : "Paused"} />
              {record && w.is_active && <span style={{ marginLeft: 6 }}><StatePill state={record.state} /></span>}
              <div style={{ fontSize: 12.5, marginTop: 4, color: lastSeen(w.last_seen_at) === "Online now" ? "#0C7A3D" : "#8792A8" }}>Last seen: {lastSeen(w.last_seen_at)}</div>
            </div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
            {wa && <Button variant="primary" style={action} onClick={() => window.open(`tel:+${wa}`)}><Phone size={14} /> Call</Button>}
            {wa && <Button variant="whatsapp" style={action} onClick={() => window.open(`https://wa.me/${wa}`, "_blank")}><MessageCircle size={14} /> WhatsApp</Button>}
            <Button variant="secondary" style={action} onClick={() => onReset(w)}><KeyRound size={14} /> Reset password</Button>
            <Button variant="secondary" style={action} onClick={() => { setForm({ full_name: w.full_name, phone: w.phone || "", role: w.role }); setMessage(""); }}><Pencil size={14} /> Edit details</Button>
            <Button variant={w.is_active ? "danger" : "primary"} style={action} disabled={busy} onClick={() => onToggle(w)}>{w.is_active ? <><Pause size={14} /> Pause</> : <><Play size={14} /> Reactivate</>}</Button>
          </div>
        </div>

        {form && (
          <form onSubmit={saveDetails} className="nyota-fade-in" style={card}>
            <Field label="Name" required><TextInput value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></Field>
            <Field label="Phone"><TextInput value={form.phone} inputMode="tel" onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field label="Role"><Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option value="worker">Worker</option><option value="manager">Manager</option></Select></Field>
            {message && <div role="status" style={{ color: "#B23131", fontSize: 13, marginBottom: 10 }}>{message}</div>}
            <div style={{ display: "flex", gap: 8 }}>
              <Button type="submit" variant="primary" style={{ flex: 1 }}>Save</Button>
              <Button variant="subtle" onClick={() => setForm(null)}>Cancel</Button>
            </div>
          </form>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8, marginBottom: 12 }}>
          {[["Jobs", jobs.length], ["Active now", active.length], ["Completed", done.length], ["Customers", customers.size], ["Pickups", jobs.filter((r) => r.collected).length], ["Deliveries", jobs.filter((r) => r.delivered).length]].map(([label, value]) => (
            <div key={label} style={{ ...card, marginBottom: 0, padding: 10, textAlign: "center" }}>
              <div style={{ fontWeight: 800, fontSize: 20, color: C.navy }}>{value}</div>
              <div style={{ fontSize: 11, color: "#8792A8", fontWeight: 600 }}>{label}</div>
            </div>
          ))}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(88px,1fr))", gap: 6, marginBottom: 12 }}>
          {[["about", "Details"], ["access", "Access"], ["time", "Time"], ["off", "Days off"], ["customers", "Served"], ["jobs", "Jobs"], ["activity", "Activity"]].map(([key, label]) => (
            <Button key={key} variant={tab === key ? "primary" : "subtle"} onClick={() => setTab(key)} style={{ padding: "9px 4px", fontSize: 13 }}>{label}</Button>
          ))}
        </div>

        {tab === "time" && record && <TimeRecord record={record} />}
        {tab === "off" && record && <DaysOff record={record} onChanged={reloadRecord} />}
        {tab === "access" && <AccessSettings key={`${w.id}-${w.role}`} id={w.id} />}
        {tab === "about" && (
          <div style={card}>
            {[["Email (login)", w.email], ["Phone", w.phone], ["Joined", fmtDate(w.created_at)], ["Last sign in", w.last_sign_in_at ? fmtDateTime(w.last_sign_in_at) : "Never"], ["Last seen", lastSeen(w.last_seen_at)],
              ["Value of completed jobs", `KES ${done.reduce((s, r) => s + Number(r.amount || 0), 0).toLocaleString()}`]].map(([label, value]) => (
              <div key={label} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "9px 0", borderBottom: "1px solid #F0F3FA", fontSize: 13.5 }}>
                <span style={{ color: "#8792A8", fontWeight: 600 }}>{label}</span><span style={{ color: C.navy, textAlign: "right", overflowWrap: "anywhere" }}>{value || "—"}</span>
              </div>
            ))}
          </div>
        )}
        {tab === "customers" && (customers.size === 0 ? <EmptyState title="No customers served yet" /> : [...customers.values()].map((c) => (
          <button key={c.id} onClick={() => onOpenRequest(c.id)} style={row}>
            <span style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <Avatar name={c.name} size={36} />
              <span><span style={{ display: "block", fontWeight: 700, fontSize: 14, color: C.navy }}>{c.name}</span><span style={{ fontSize: 12, color: "#8792A8" }}>{c.phone} · {c.orders} job{c.orders === 1 ? "" : "s"} · last {fmtDate(c.last)}</span></span>
            </span>
            <ChevronRight size={16} color="#8792A8" />
          </button>
        )))}
        {tab === "jobs" && (jobs.length === 0 ? <EmptyState title="No jobs yet" desc="Assign this worker to a request and it appears here." /> : jobs.map((r) => (
          <button key={r.id} onClick={() => onOpenRequest(r.id)} style={row}>
            <span><span style={{ display: "block", fontWeight: 700, fontSize: 14, color: C.navy }}>{r.public_request_number}</span><span style={{ fontSize: 12, color: "#8792A8" }}>{r.customer_name} · {fmtDate(r.created_at)}</span></span>
            <Badge status={r.status} />
          </button>
        )))}
        {tab === "activity" && (w.activity.length === 0 ? <EmptyState title="No activity yet" /> : (
          <div style={card}>
            {w.activity.map((a, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "8px 0", borderBottom: "1px solid #F0F3FA", fontSize: 13 }}>
                <span style={{ color: C.navy }}>{String(a.action).replace(/_/g, " ")}</span><span style={{ color: "#8792A8" }}>{fmtDateTime(a.created_at)}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </Section>
  );
}
