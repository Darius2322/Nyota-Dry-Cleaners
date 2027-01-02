import React, { useCallback, useEffect, useState } from "react";
import { ArrowLeft, MessageCircle, Phone, Send, Copy, Check, LayoutList, Shirt, Truck, History, MapPin, Settings } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { serviceLabel, C, STATUS_FLOW, STATUS_LABEL, fmtDate, fmtDateTime, normalizeKenyanPhone } from "../lib/constants";
import { Button, Section, Badge, Select, TextInput, Spinner, EmptyState, Field, Avatar } from "./UI";
import { CustomerSettings } from "./Customers";
import { can } from "../lib/access";
import { trackingUrl } from "./RequestQR";

const TABS = [
  ["overview", "Overview", LayoutList], ["items", "Items", Shirt], ["logistics", "Pickup", Truck],
  ["history", "History", History],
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

// Full-page view of one request, opened from any request card in the admin.
export function RequestDetail({ id, profile, onBack }) {
  const [r, setR] = useState(null);
  const [missing, setMissing] = useState(false);
  const [items, setItems] = useState([]);
  const [history, setHistory] = useState([]);
  const [workers, setWorkers] = useState([]);
  const [tab, setTab] = useState("overview");
  const [showSettings, setShowSettings] = useState(false);
  const [states, setStates] = useState({});
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [amount, setAmount] = useState(null); // null until the admin types

  const load = useCallback(async () => {
    const [req, it, hist, w] = await Promise.all([
      supabase.from("service_requests").select("*, services(name)").eq("id", id).single(),
      supabase.from("request_items").select("*").eq("request_id", id),
      supabase.from("request_status_history").select("*").eq("request_id", id).order("created_at"),
      supabase.from("profiles").select("id,full_name,role").neq("role", "admin").eq("is_active", true),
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

  useEffect(() => { supabase.rpc("staff_states").then(({ data }) => setStates(data && typeof data === "object" ? data : {}), () => {}); }, []);

  async function change(values, action, metadata) {
    setError("");
    const { error: updateError } = await supabase.from("service_requests").update(values).eq("id", id);
    if (updateError) { setError(updateError.message); return false; }
    await supabase.from("activity_logs").insert({ actor_id: profile.id, actor_label: profile.full_name, action, target_table: "service_requests", target_id: id, metadata });
    await load();
    return true;
  }

  async function assignWorker(workerId) {
    setError("");
    const { data, error: failed } = await supabase.rpc("assign_request", { p_request: id, p_worker: workerId || null });
    if (failed || data !== "ok") setError(failed?.message || data);
    await load();
  }

  const back = <Button variant="subtle" onClick={onBack} style={{ padding: "8px 13px", fontSize: 13, marginBottom: 14 }}><ArrowLeft size={15} /> Back</Button>;
  if (missing) return <Section style={{ padding: 16 }}>{back}<EmptyState title="Request not found" /></Section>;
  if (!r) return <Spinner />;

  const wa = normalizeKenyanPhone(r.phone_display);
  const trackLink = trackingUrl(r.public_request_number, r.share_code);
  const service = serviceLabel(r.services?.name, r.custom_service);
  const paid = r.payment_status === "paid";
  const editor = can(profile, "requests.update_status");
  const money = editor || can(profile, "payments.view");
  const mine = r.assigned_worker_id === profile.id;
  // a worker without extra access moves their own job forward one step at a time
  const at = STATUS_FLOW.findIndex((s) => s.key === r.status);
  const steps = editor ? [...STATUS_FLOW, { key: "cancelled", label: "Cancelled" }] : STATUS_FLOW.slice(Math.max(at, 0), at + 2);
  const assignee = workers.find((w) => w.id === r.assigned_worker_id);

  return (
    <Section style={{ padding: "16px 16px 48px", background: C.paleBlue, minHeight: "100%" }}>
      <div className="nyota-fade-in" style={{ maxWidth: 960, margin: "0 auto" }}>
        {back}
        <div className="req-head">
          <div className="req-card">
            <Avatar name={r.customer_name} size={64} />
            <div style={{ fontWeight: 800, fontSize: 18, color: C.navy, marginTop: 10, overflowWrap: "anywhere" }}>{r.customer_name}</div>
            <div style={{ fontSize: 13, color: "#8792A8" }}>{r.phone_display}</div>
            <button onClick={async () => { try { await navigator.clipboard.writeText(r.public_request_number); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch {} }} style={{ display: "inline-flex", alignItems: "center", gap: 5, marginTop: 8, background: C.paleBlue, border: "none", borderRadius: 999, padding: "5px 9px", cursor: "pointer", fontWeight: 700, fontSize: 11.5, color: C.royal, maxWidth: "100%", textAlign: "left" }}>
              {copied ? <Check size={12} style={{ flexShrink: 0 }} /> : <Copy size={12} style={{ flexShrink: 0 }} />} <span style={{ overflowWrap: "anywhere" }}>{r.public_request_number}</span>
            </button>
            <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
              <Badge status={r.status} />
              <span style={{ fontSize: 12, fontWeight: 700, padding: "5px 10px", borderRadius: 999, background: paid ? "#E4F9EC" : "#FFF6D8", color: paid ? "#0C7A3D" : "#8A6D00" }}>{paid ? "Paid" : "Unpaid"}</span>
              {r.pickup_now && !["completed", "cancelled"].includes(r.status) && <span style={{ fontSize: 12, fontWeight: 800, padding: "5px 10px", borderRadius: 999, background: "#FCE8E8", color: "#B23131" }}>🔴 Pickup now</span>}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 14 }}>
              <Button variant="primary" full onClick={() => window.open(`tel:+${wa}`)} style={{ padding: "9px 8px", fontSize: 13 }}><Phone size={14} /> Call</Button>
              <Button variant="whatsapp" full onClick={() => window.open(`https://wa.me/${wa}`, "_blank")} style={{ padding: "9px 8px", fontSize: 13 }}><MessageCircle size={14} /> WhatsApp</Button>
              <Button variant="secondary" full onClick={() => window.open(`https://wa.me/${wa}?text=${encodeURIComponent(`Hello ${r.customer_name}, your King's Dry Cleaners request ${r.public_request_number} — track it here: ${trackLink}`)}`, "_blank")} style={{ padding: "7px 8px", fontSize: 13 }}><Send size={14} /> Send link</Button>
            </div>
          </div>
          <div className="req-card">
            <div style={{ fontWeight: 800, color: C.navy, marginBottom: 10 }}>Manage</div>
              <Field label="Status">
                <Select aria-label="Status" value={r.status} disabled={!editor && !mine} onChange={(e) => change({ status: e.target.value }, "request_status_changed", { status: e.target.value })}>
                  {(steps.some((s) => s.key === r.status) ? steps : [{ key: r.status, label: STATUS_LABEL[r.status] }]).map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </Select>
              </Field>
              <Field label="Assigned to">
                {can(profile, "requests.assign_worker") ? (
                  <Select aria-label="Assigned to" value={r.assigned_worker_id || ""} onChange={(e) => assignWorker(e.target.value)}>
                    <option value="">Unassigned</option>
                    {workers.map((w) => <option key={w.id} value={w.id}>{w.full_name}{w.role === "manager" ? " (manager)" : ""}{states[w.id] === "break" ? " · on break" : states[w.id] === "off" ? " · off today" : ""}</option>)}
                  </Select>
                ) : <div style={{ fontWeight: 700, color: C.navy, fontSize: 14 }}>{mine ? "You" : assignee?.full_name || "Unassigned"}</div>}
              </Field>
              {money && (
                <>
                  <Field label="Amount (KES)">
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                      <TextInput style={{ flex: "1 1 90px", width: "auto" }} type="number" min="0" inputMode="numeric" value={amount ?? r.amount ?? ""} onChange={(e) => setAmount(e.target.value)} />
                      <Button variant="secondary" disabled={amount === null} onClick={async () => { const value = amount === "" ? null : Number(amount); if (await change({ amount: value }, "amount_set", { amount: value })) setAmount(null); }}>Save</Button>
                    </div>
                  </Field>
                  <Button variant={paid ? "secondary" : "primary"} full onClick={() => change({ payment_status: paid ? "unpaid" : "paid" }, paid ? "payment_marked_unpaid" : "payment_marked_paid")}>
                    {paid ? "✓ Paid — Undo" : "Mark Paid"}
                  </Button>
                </>
              )}
              {error && <div style={{ color: "#B23131", fontSize: 13, marginTop: 10 }}>Not saved: {error}</div>}
            {can(profile, "customers.manage") && r.customer_id && (
              <Button variant={showSettings ? "primary" : "subtle"} full onClick={() => setShowSettings((v) => !v)} style={{ marginTop: 10 }}><Settings size={16} /> Settings</Button>
            )}
          </div>
        </div>
        <style>{`
          .req-head { display: grid; grid-template-columns: minmax(0,2fr) minmax(0,3fr); gap: 10px; margin-bottom: 14px; align-items: start; }
          .req-card { background: #fff; border: 1px solid #E7ECF6; border-radius: 18px; padding: 14px; min-width: 0; }
          .req-card select, .req-card input { min-width: 0; max-width: 100%; }
          @media (min-width: 700px) { .req-head { gap: 14px; } .req-card { padding: 18px; } }
        `}</style>
        {showSettings && can(profile, "customers.manage") && r.customer_id && <CustomerSettings accountId={r.customer_id} onChanged={load} />}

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
          {tab === "history" && (history.length === 0 ? <EmptyState title="No history yet" /> : (
            <Rows rows={history.map((h, i) => [`${i + 1}. ${STATUS_LABEL[h.status] || h.status}`, `${fmtDate(h.created_at)} · ${fmtDateTime(h.created_at).split(", ").pop()} · ${h.changed_by_label || "system"}`])} />
          ))}
        </div>
      </div>
    </Section>
  );
}
