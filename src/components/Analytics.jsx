import React, { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { C, STATUS_FLOW } from "../lib/constants";
import { Section, H2, Select, Spinner, Button } from "./UI";

const card = { background: "#fff", border: "1px solid #E7ECF6", borderRadius: 14, padding: 16, marginBottom: 14 };
const money = (n) => `KES ${Math.round(n).toLocaleString()}`;
const sum = (rows) => rows.reduce((s, r) => s + Number(r.amount || 0), 0);

function Stats({ items }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", gap: 10, marginBottom: 14 }}>
      {items.map(([label, value]) => (
        <div key={label} style={{ ...card, marginBottom: 0 }}>
          <div style={{ fontSize: 22, fontWeight: 800, color: C.navy }}>{value}</div>
          <div style={{ fontSize: 12, color: "#8792A8", fontWeight: 600 }}>{label}</div>
        </div>
      ))}
    </div>
  );
}

// One-colour horizontal bars with the value written on each row.
function Bars({ title, rows, format = (v) => v }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <div style={card}>
      <div style={{ fontWeight: 800, color: C.navy, marginBottom: 10 }}>{title}</div>
      {rows.length === 0 && <div style={{ fontSize: 13, color: "#8792A8" }}>No data yet.</div>}
      {rows.map(([label, value]) => (
        <div key={label} style={{ marginBottom: 9 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 12.5, color: C.navy }}><span>{label}</span><b>{format(value)}</b></div>
          <div style={{ height: 8, background: "#EEF2F7", borderRadius: 99, marginTop: 3 }}>
            <div style={{ width: `${(value / max) * 100}%`, height: 8, borderRadius: 99, background: C.royal }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function group(rows, key, value = () => 1) {
  const out = new Map();
  rows.forEach((r) => { const k = key(r); out.set(k, (out.get(k) || 0) + value(r)); });
  return [...out.entries()];
}
const top = (entries, n = 10) => entries.sort((a, b) => b[1] - a[1]).slice(0, n);
const monthLabel = (d) => d.toLocaleDateString("en-GB", { month: "short", year: "numeric" });
const dayLabel = (d) => d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

export function AnalyticsTab() {
  const [all, setAll] = useState(null);
  const [sub, setSub] = useState("overview");
  const [days, setDays] = useState("all");
  const [error, setError] = useState("");

  useEffect(() => {
    supabase.from("service_requests")
      .select("id,status,payment_status,amount,created_at,completed_at,fulfillment_type,phone_normalized,customer_id,customer_name,custom_service,services(name)")
      .order("created_at", { ascending: false }).limit(5000)
      .then(({ data, error: e }) => { setAll(data || []); setError(e?.message || ""); });
  }, []);
  if (!all) return <Spinner />;

  const since = days === "all" ? 0 : Date.now() - Number(days) * 86400000;
  const rows = all.filter((r) => new Date(r.created_at).getTime() >= since);
  const live = rows.filter((r) => r.status !== "cancelled");
  const paid = live.filter((r) => r.payment_status === "paid");
  const unpaid = live.filter((r) => r.payment_status !== "paid");
  const done = rows.filter((r) => r.status === "completed").length;
  const priced = live.filter((r) => r.amount);
  const who = (r) => r.customer_id || r.phone_normalized;
  const perCustomer = group(live, who);
  const service = (r) => r.services?.name || r.custom_service || "Other";

  // oldest first for the time series
  const byDay = group([...rows].reverse(), (r) => dayLabel(new Date(r.created_at))).slice(-14);
  const byMonth = group([...paid].reverse(), (r) => monthLabel(new Date(r.created_at)), (r) => Number(r.amount || 0)).slice(-12);

  return (
    <Section>
      <H2>Analytics</H2>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
        {[["overview", "Overview"], ["orders", "Orders"], ["services", "Services"], ["customers", "Customers"], ["money", "Money"]].map(([key, label]) => (
          <Button key={key} variant={sub === key ? "primary" : "subtle"} onClick={() => setSub(key)} style={{ padding: "8px 14px", fontSize: 13 }}>{label}</Button>
        ))}
      </div>
      <Select aria-label="Period" value={days} onChange={(e) => setDays(e.target.value)} style={{ maxWidth: 200, marginBottom: 14 }}>
        <option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="all">All time</option>
      </Select>
      {error && <div style={{ color: "#B23131", fontSize: 13 }}>{error}</div>}

      {sub === "overview" && <>
        <Stats items={[["Orders", rows.length], ["Money received", money(sum(paid))], ["Still owed", money(sum(unpaid))], ["Customers", perCustomer.length], ["Completed", rows.length ? `${Math.round((done / rows.length) * 100)}%` : "—"], ["Average order", priced.length ? money(sum(priced) / priced.length) : "—"]]} />
        <Bars title="Orders per day (last 14 active days)" rows={byDay} />
      </>}
      {sub === "orders" && <>
        <Bars title="By status" rows={[...STATUS_FLOW, { key: "cancelled", label: "Cancelled" }].map((s) => [s.label, rows.filter((r) => r.status === s.key).length])} />
        <Bars title="Pickup or drop-off" rows={[["Pickup", rows.filter((r) => r.fulfillment_type === "pickup").length], ["Drop-off", rows.filter((r) => r.fulfillment_type !== "pickup").length]]} />
        <Bars title="Busiest weekdays" rows={["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((d) => [d, rows.filter((r) => new Date(r.created_at).toLocaleDateString("en-GB", { weekday: "long" }) === d).length])} />
      </>}
      {sub === "services" && <>
        <Bars title="Most ordered services" rows={top(group(live, service))} />
        <Bars title="Money received per service" rows={top(group(paid, service, (r) => Number(r.amount || 0)))} format={money} />
      </>}
      {sub === "customers" && <>
        <Stats items={[["Customers", perCustomer.length], ["Came back", perCustomer.filter(([, n]) => n > 1).length], ["One order only", perCustomer.filter(([, n]) => n === 1).length]]} />
        <Bars title="Most orders" rows={top(perCustomer).map(([id, n]) => { const r = live.find((x) => who(x) === id); return [`${r.customer_name} (${String(r.phone_normalized || "").slice(-4)})`, n]; })} />
      </>}
      {sub === "money" && <>
        <Stats items={[["Received", money(sum(paid))], ["Still owed", money(sum(unpaid))], ["Orders without a price", live.filter((r) => !r.amount).length]]} />
        <Bars title="Money received by month of order" rows={byMonth} format={money} />
      </>}
    </Section>
  );
}
