import React, { useCallback, useEffect, useState } from "react";
import { ArrowLeft, MessageCircle, Phone, Send, Copy, Check, LayoutList, Shirt, Truck, SlidersHorizontal, History, MapPin, KeyRound } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { C, STATUS_FLOW, STATUS_LABEL, fmtDate, fmtDateTime, normalizeKenyanPhone } from "../lib/constants";
import { Button, Section, Badge, Select, TextInput, Spinner, EmptyState, Field, Avatar } from "./UI";

const TABS = [
  ["overview", "Overview", LayoutList], ["items", "Items", Shirt], ["logistics", "Pickup", Truck],
  ["manage", "Manage", SlidersHorizontal], ["history", "History", History],
];
const RETURN_LABELS = { customer_pickup: "Customer will pick up", delivery: "Deliver to customer", send_someone: "Someone else will collect" };

function Rows({ rows }) {
  return (
    <div style={{ background: "#fff", border: "1px solid #E7ECF6", borderRadius: 14, padding: "4px 16px", marginBottom: 14 }}>
      {rows.filter(Boolean).map(([label, value]) => (
        <div key={label} style={{ padding: "11px 0", borderBottom: "1px solid #F0F3FA" }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, color: "#8792A8", textTransform: "uppercase", letterSpacing: 0.4 }}>{label}</div>
          <div style={{ fontSize: 14, color: C.navy, fontWeight: 600, marginTop: 3, overflowWrap: "anywhere" }}>{value || "—"}</div>
        </div>
      ))}
    </div>
  );
}

// The customer's tracking sign-in, with the admin password reset.
function CustomerSignIn({ requestId }) {
  const [account, setAccount] = useState(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase.rpc("admin_customer_account", { p_request_id: requestId });
    setAccount(data);
  }, [requestId]);
  useEffect(() => { load(); }, [load]);

  if (!account) return null;

  async function reset() {
    if (!window.confirm(`Reset the password for ${account.username} to Kings@001?`)) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("admin_reset_customer_password", { p_request_id: requestId });
    setBusy(false);
    setMessage(error ? error.message : data === "ok" ? "✓ Password is now Kings@001. They must change it when they sign in." : data);
    load();
  }

  return (
    <div style={{ background: "#fff", border: "1px solid #E7ECF6", borderRadius: 14, padding: 16, marginTop: 14 }}>
      <div style={{ fontWeight: 800, color: C.navy, marginBottom: 6 }}>Customer sign-in</div>
      <div style={{ fontSize: 13.5, color: C.navy, marginBottom: 4 }}>Username: <strong>{account.username}</strong></div>
      <div style={{ fontSize: 12.5, color: "#8792A8", marginBottom: 12 }}>
        {account.must_change ? "Reset, waiting for them to choose a new password." : account.phone_is_password ? "Password: their phone number." : "They set their own password."}
      </div>
      <Button variant="secondary" full disabled={busy} onClick={reset}><KeyRound size={16} /> Reset password</Button>
      {message && <div role="status" style={{ fontSize: 13, color: "#4A5578", marginTop: 10 }}>{message}</div>}
    </div>
  );
}

// Full-page view of one request, opened from any request card in the admin.
export function RequestDetail({ id, profile, onBack }) {
  const [r, setR] = useState(null);
  const [missing, setMissing] = useState(false);
  const [items, setItems] = useState([]);
  const [history, setHistory] = useState([]);
  const [workers, setWorkers] = useState([]);
  const [tab, setTab] = useState("overview");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [amount, setAmount] = useState(null); // null until the admin types

  const load = useCallback(async () => {
    const [req, it, hist, w] = await Promise.all([
      supabase.from("service_requests").select("*, services(name)").eq("id", id).single(),
      supabase.from("request_items").select("*").eq("request_id", id),
      supabase.from("request_status_history").select("*").eq("request_id", id).order("created_at"),
      supabase.from("profiles").select("id,full_name").eq("role", "worker").eq("is_active", true),
    ]);
    setR(req.data);
    setMissing(!req.data);
    setItems(it.data || []);
    setHistory(hist.data || []);
    setWorkers(w.data || []);
  }, [id]);

  useEffect(() => {
    load();
    const channel = supabase.channel(`admin-request-${id}`).on("postgres_changes", { event: "*", schema: "public", table: "service_requests", filter: `id=eq.${id}` }, load).subscribe();
    return () => supabase.removeChannel(channel);
  }, [id, load]);

  async function change(values, action, metadata) {
    setError("");
    const { error: updateError } = await supabase.from("service_requests").update(values).eq("id", id);
    if (updateError) { setError(updateError.message); return false; }
    await supabase.from("activity_logs").insert({ actor_id: profile.id, actor_label: profile.full_name, action, target_table: "service_requests", target_id: id, metadata });
    await load();
    return true;
  }

  async function assignWorker(workerId) {
    const ok = await change({ assigned_worker_id: workerId || null }, "worker_assigned", { workerId });
    if (ok && workerId) await supabase.from("notifications").insert({ recipient_id: workerId, type: "pickup_assigned", title: "New request assigned to you", related_request_id: id });
  }

  const back = <Button variant="subtle" onClick={onBack} style={{ padding: "8px 13px", fontSize: 13, marginBottom: 14 }}><ArrowLeft size={15} /> Back</Button>;
  if (missing) return <Section style={{ padding: 16 }}>{back}<EmptyState title="Request not found" /></Section>;
  if (!r) return <Spinner />;

  const wa = normalizeKenyanPhone(r.phone_display);
  const trackLink = `${window.location.origin}/track?request=${r.public_request_number}`;
  const service = r.services?.name || `Other — ${r.custom_service}`;
  const paid = r.payment_status === "paid";

  return (
    <Section style={{ padding: "16px 16px 48px", background: C.paleBlue, minHeight: "100%" }}>
      <div className="nyota-fade-in" style={{ maxWidth: 720, margin: "0 auto" }}>
        {back}
        <div style={{ background: "#fff", border: "1px solid #E7ECF6", borderRadius: 18, padding: 18, textAlign: "center", marginBottom: 14 }}>
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 10 }}><Avatar name={r.customer_name} size={72} /></div>
          <div style={{ fontWeight: 800, fontSize: 20, color: C.navy }}>{r.customer_name}</div>
          <div style={{ fontSize: 13, color: "#8792A8", marginTop: 2 }}>{r.phone_display}</div>
          <button onClick={async () => { try { await navigator.clipboard.writeText(r.public_request_number); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch {} }} style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 8, background: C.paleBlue, border: "none", borderRadius: 999, padding: "6px 12px", cursor: "pointer", fontWeight: 700, fontSize: 13, color: C.royal }}>
            {copied ? <Check size={13} /> : <Copy size={13} />} {r.public_request_number}
          </button>
          <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 10, flexWrap: "wrap" }}>
            <Badge status={r.status} />
            <span style={{ fontSize: 12.5, fontWeight: 700, padding: "5px 12px", borderRadius: 999, background: paid ? "#E4F9EC" : "#FFF6D8", color: paid ? "#0C7A3D" : "#8A6D00" }}>{paid ? "Paid" : "Unpaid"}</span>
            {r.pickup_now && !["completed", "cancelled"].includes(r.status) && <span style={{ fontSize: 12.5, fontWeight: 800, padding: "5px 12px", borderRadius: 999, background: "#FCE8E8", color: "#B23131" }}>🔴 Pickup now</span>}
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap", marginTop: 14 }}>
            <Button variant="primary" onClick={() => window.open(`tel:+${wa}`)} style={{ padding: "9px 14px", fontSize: 13 }}><Phone size={14} /> Call</Button>
            <Button variant="whatsapp" onClick={() => window.open(`https://wa.me/${wa}`, "_blank")} style={{ padding: "9px 14px", fontSize: 13 }}><MessageCircle size={14} /> WhatsApp</Button>
            <Button variant="secondary" onClick={() => window.open(`https://wa.me/${wa}?text=${encodeURIComponent(`Hello ${r.customer_name}, your King's Dry Cleaners request ${r.public_request_number} — track it here: ${trackLink}`)}`, "_blank")} style={{ padding: "7px 14px", fontSize: 13 }}><Send size={14} /> Send link</Button>
          </div>
        </div>

        <div role="tablist" style={{ display: "grid", gridTemplateColumns: `repeat(${TABS.length}, 1fr)`, gap: 3, background: "#E7ECF6", padding: 4, borderRadius: 14, marginBottom: 14 }}>
          {TABS.map(([key, label, Icon]) => (
            <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, padding: "9px 0", border: "none", borderRadius: 11, cursor: "pointer", fontWeight: 700, fontSize: 11.5, background: tab === key ? "#fff" : "transparent", color: tab === key ? C.royal : "#6B7695" }}>
              <Icon size={17} />{label}
            </button>
          ))}
        </div>

        <div key={tab} className="nyota-fade-in">
          {tab === "overview" && <Rows rows={[
            ["Service", service], ["Booked", fmtDateTime(r.created_at)], ["Quantity", r.quantity_approx], ["Weight", r.weight_approx],
            ["Amount", r.amount ? `KES ${r.amount}` : "To be confirmed"], ["Email", r.email], ["Notes", r.general_notes],
          ]} />}
          {tab === "items" && <Rows rows={[
            ["Items", items.map((i) => `${i.item_name}${i.quantity ? ` (${i.quantity})` : ""}`).join(", ")],
            ["Material", r.material === "Other" ? r.custom_material : r.material], ["Special care", r.special_care], ["Stains", r.stain_notes],
          ]} />}
          {tab === "logistics" && (
            <>
              <Rows rows={[
                ["Fulfillment", r.fulfillment_type === "pickup" ? "Pickup" : "Drop-off at shop"],
                r.fulfillment_type === "pickup" && ["Area", r.pickup_area],
                r.fulfillment_type === "pickup" && ["Location", r.pickup_location],
                r.fulfillment_type === "pickup" && ["Directions", r.pickup_directions],
                r.fulfillment_type === "pickup" && ["Admin area", [r.pickup_county, r.pickup_constituency, r.pickup_ward].filter(Boolean).join(" / ")],
                r.fulfillment_type === "pickup" && [r.pickup_now ? "Requested" : "Preferred", r.pickup_now ? "As soon as possible" : `${r.pickup_date || ""} ${r.pickup_time || ""}`.trim()],
                r.collector_name && ["Collector", [r.collector_name, r.collector_relationship, r.collector_phone, r.collector_note].filter(Boolean).join(" · ")],
                ["Return preference", r.return_method ? [RETURN_LABELS[r.return_method], r.return_collector_name, r.return_collector_phone].filter(Boolean).join(" · ") : "Not chosen yet"],
                r.collected_at && ["Collected", fmtDateTime(r.collected_at)],
                r.delivered_at && ["Delivered", fmtDateTime(r.delivered_at)],
              ]} />
              {r.pickup_lat != null && r.pickup_lng != null && (
                <Button variant="secondary" full onClick={() => window.open(`https://www.google.com/maps?q=${r.pickup_lat},${r.pickup_lng}`, "_blank")}><MapPin size={16} /> Open in Maps</Button>
              )}
            </>
          )}
          {tab === "manage" && (
            <div style={{ background: "#fff", border: "1px solid #E7ECF6", borderRadius: 14, padding: 16 }}>
              <Field label="Status">
                <Select value={r.status} onChange={(e) => change({ status: e.target.value }, "request_status_changed", { status: e.target.value })}>
                  {[...STATUS_FLOW, { key: "cancelled", label: "Cancelled" }].map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </Select>
              </Field>
              <Field label="Assigned worker">
                <Select value={r.assigned_worker_id || ""} onChange={(e) => assignWorker(e.target.value)}>
                  <option value="">Unassigned</option>
                  {workers.map((w) => <option key={w.id} value={w.id}>{w.full_name}</option>)}
                </Select>
              </Field>
              <Field label="Amount (KES)">
                <div style={{ display: "flex", gap: 8 }}>
                  <TextInput type="number" min="0" inputMode="numeric" value={amount ?? r.amount ?? ""} onChange={(e) => setAmount(e.target.value)} />
                  <Button variant="secondary" disabled={amount === null} onClick={async () => { const value = amount === "" ? null : Number(amount); if (await change({ amount: value }, "amount_set", { amount: value })) setAmount(null); }}>Save</Button>
                </div>
              </Field>
              <Button variant={paid ? "secondary" : "primary"} full onClick={() => change({ payment_status: paid ? "unpaid" : "paid" }, paid ? "payment_marked_unpaid" : "payment_marked_paid")}>
                {paid ? "✓ Paid — Undo" : "Mark Paid"}
              </Button>
              {error && <div style={{ color: "#B23131", fontSize: 13, marginTop: 10 }}>Not saved: {error}</div>}
            </div>
          )}
          {tab === "manage" && profile.role === "admin" && <CustomerSignIn requestId={id} />}
          {tab === "history" && (history.length === 0 ? <EmptyState title="No history yet" /> : (
            <Rows rows={history.map((h, i) => [`${i + 1}. ${STATUS_LABEL[h.status] || h.status}`, `${fmtDate(h.created_at)} · ${fmtDateTime(h.created_at).split(", ").pop()} · ${h.changed_by_label || "system"}`])} />
          ))}
        </div>
      </div>
    </Section>
  );
}
