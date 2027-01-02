import React, { useEffect, useState } from "react";
import { supabase } from "../lib/supabaseClient";
import { C, STATUS_FLOW } from "../lib/constants";
import { Section, H2, Select, Spinner, Button } from "./UI";
import { Stats, Donut, Graph, Bars } from "./Charts";

const money = (n) => `KES ${Math.round(n).toLocaleString()}`;
const sum = (rows) => rows.reduce((s, r) => s + Number(r.amount || 0), 0);
const DAY = 86400000;
const PAGES = { "/": "Home", "/services": "Services", "/booking": "Booking", "/track": "Track", "/gallery": "Gallery", "/reviews": "Reviews", "/about": "About", "/pickup-delivery": "Pickup & delivery", "/contact": "Contact", "/faq": "FAQ", "/privacy": "Privacy", "/terms": "Terms" };

function group(rows, key, value = () => 1) {
  const out = new Map();
  rows.forEach((r) => { // a request with several services counts under each one
    const keys = [].concat(key(r));
    keys.forEach((k) => out.set(k, (out.get(k) || 0) + value(r, keys.length)));
  });
  return [...out.entries()];
}
const top = (entries, n = 8) => entries.sort((a, b) => b[1] - a[1]).slice(0, n);

// Kenyan calendar date, as yyyy-mm-dd
const dateKey = (at) => new Date(new Date(at).getTime() + 3 * 3600000).toISOString().slice(0, 10);
const nice = (key, opts) => new Date(`${key}T12:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", ...opts });

// Every day (or week, or month) from `first` to today, including empty ones.
function series(first, entries) {
  if (!first) return [];
  const byDay = new Map();
  entries.forEach(([day, value]) => byDay.set(day, (byDay.get(day) || 0) + value));
  const start = new Date(`${first}T12:00:00Z`).getTime();
  const end = new Date(`${dateKey(Date.now())}T12:00:00Z`).getTime();
  const days = Math.round((end - start) / DAY) + 1;
  const size = days <= 62 ? "day" : days <= 370 ? "week" : "month";
  const out = new Map();
  for (let i = 0; i < days; i++) {
    const key = new Date(start + i * DAY).toISOString().slice(0, 10);
    const bucket = size === "month" ? key.slice(0, 7) : size === "week" ? Math.floor(i / 7) : key;
    const row = out.get(bucket) || {
      label: size === "month" ? nice(key, { month: "long", year: "numeric" }) : `${size === "week" ? "Week of " : ""}${nice(key, { day: "numeric", month: "short" })}`,
      short: size === "month" ? nice(key, { month: "short" }) : nice(key, { day: "numeric", month: "short" }),
      value: 0,
    };
    row.value += byDay.get(key) || 0;
    out.set(bucket, row);
  }
  return [...out.values()].map((r) => [r.label, r.value, r.short]);
}

export function AnalyticsTab() {
  const [data, setData] = useState(null);
  const [visits, setVisits] = useState(null);
  const [sub, setSub] = useState("overview");
  const [days, setDays] = useState("30");
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      const [requests, staff, reviews] = await Promise.all([
        supabase.from("service_requests")
          .select("id,status,payment_status,amount,created_at,fulfillment_type,pickup_now,pickup_county,pickup_constituency,phone_normalized,customer_id,customer_name,custom_service,assigned_worker_id,services(name)")
          .order("created_at", { ascending: false }).limit(5000),
        supabase.from("profiles").select("id,full_name,role"),
        supabase.from("reviews").select("rating"),
      ]);
      setData({ all: requests.data || [], staff: staff.data || [], reviews: reviews.data || [] });
      if (requests.error) setError(requests.error.message);
    })();
  }, []);
  useEffect(() => {
    setVisits(null);
    supabase.rpc("admin_visit_stats", { p_days: days === "all" ? null : Number(days) }).then(({ data: v }) => setVisits(v || { per_day: [], pages: [] }));
  }, [days]);
  if (!data || !visits) return <Spinner />;

  const today = dateKey(Date.now());
  const from = days === "all" ? "" : dateKey(Date.now() - (Number(days) - 1) * DAY);
  const rows = data.all.filter((r) => dateKey(r.created_at) >= from);
  const live = rows.filter((r) => r.status !== "cancelled");
  const paid = live.filter((r) => r.payment_status === "paid");
  const unpaid = live.filter((r) => r.payment_status !== "paid");
  const done = rows.filter((r) => r.status === "completed").length;
  const priced = live.filter((r) => r.amount);
  const who = (r) => r.customer_id || r.phone_normalized;
  const perCustomer = group(live, who);
  const repeat = perCustomer.filter(([, n]) => n > 1).length;
  const service = (r) => r.services?.name || r.custom_service?.split(" + ").map((s) => s.split(":")[0]) || "Other";
  const first = from || (data.all.length ? dateKey(data.all[data.all.length - 1].created_at) : today);

  // change against the period just before this one
  const before = days === "all" ? [] : data.all.filter((r) => { const k = dateKey(r.created_at); return k < from && k >= dateKey(Date.now() - (2 * Number(days) - 1) * DAY); });
  const change = (now, then) => (days === "all" || !then ? undefined : `${now >= then ? "▲" : "▼"} ${Math.abs(Math.round(((now - then) / then) * 100))}% vs before`);
  const beforePaid = sum(before.filter((r) => r.status !== "cancelled" && r.payment_status === "paid"));

  const ordersSeries = series(first, rows.map((r) => [dateKey(r.created_at), 1]));
  const moneySeries = series(first, paid.map((r) => [dateKey(r.created_at), Number(r.amount || 0)]));
  const visitFirst = from || (visits.since ? dateKey(visits.since) : null);
  const visitorSeries = series(visitFirst, visits.per_day.map((d) => [d.day, d.visitors]));
  const viewSeries = series(visitFirst, visits.per_day.map((d) => [d.day, d.views]));
  const since = visits.since ? `Counting started ${nice(dateKey(visits.since), { day: "numeric", month: "short", year: "numeric" })}` : "Counting starts with the next visitor";

  const status = [
    ["New", rows.filter((r) => ["submitted", "received", "confirmed"].includes(r.status)).length],
    ["In progress", rows.filter((r) => !["submitted", "received", "confirmed", "completed", "cancelled"].includes(r.status)).length],
    ["Completed", done],
    ["Cancelled", rows.filter((r) => r.status === "cancelled").length],
  ];
  const fulfilment = [["Pickup", rows.filter((r) => r.fulfillment_type === "pickup").length], ["Drop-off", rows.filter((r) => r.fulfillment_type !== "pickup").length]];
  const paidSplit = [["Paid", sum(paid)], ["Not paid", sum(unpaid)]];
  const newVsBack = [["New customers", perCustomer.length - repeat], ["Came back", repeat]];
  const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => [d, rows.filter((r) => nice(dateKey(r.created_at), { weekday: "short" }) === d).length]);
  const hours = Array.from({ length: 24 }, (_, h) => [`${h}:00`, rows.filter((r) => new Date(new Date(r.created_at).getTime() + 3 * 3600000).getUTCHours() === h).length]);
  const workers = data.staff.filter((p) => p.role !== "admin");
  const ratings = [5, 4, 3, 2, 1].map((n) => [`${"★".repeat(n)}`, data.reviews.filter((r) => r.rating === n).length]);

  return (
    <Section>
      <H2>Analytics</H2>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
        {[["overview", "Overview"], ["visitors", "Visitors"], ["orders", "Orders"], ["money", "Money"], ["services", "Services"], ["customers", "Customers"], ["team", "Team"]].map(([key, label]) => (
          <Button key={key} variant={sub === key ? "primary" : "subtle"} onClick={() => setSub(key)} style={{ padding: "8px 13px", fontSize: 13 }}>{label}</Button>
        ))}
      </div>
      <Select aria-label="Period" value={days} onChange={(e) => setDays(e.target.value)} style={{ maxWidth: 200, marginBottom: 14 }}>
        <option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="all">All time</option>
      </Select>
      {error && <div style={{ color: "#B23131", fontSize: 13 }}>{error}</div>}

      <div key={`${sub}-${days}`} style={{ maxWidth: 760 }}>
        {sub === "overview" && <>
          <Stats items={[["Orders", rows.length, change(rows.length, before.length)], ["Money received", money(sum(paid)), change(sum(paid), beforePaid)], ["Site visitors", visits.visitors || 0, `${visits.today || 0} today`], ["Still owed", money(sum(unpaid))], ["Customers", perCustomer.length, `${repeat} came back`], ["Completed", rows.length ? `${Math.round((done / rows.length) * 100)}%` : "—"]]} />
          <Graph title="Orders over time" rows={ordersSeries} />
          <Graph title="Site visitors" note={since} rows={visitorSeries} />
          <Donut title="Where orders stand" rows={status} />
        </>}
        {sub === "visitors" && <>
          <Stats items={[["Visitors", visits.visitors || 0], ["Today", visits.today || 0], ["Pages viewed", visits.views || 0], ["Returned another day", visits.returning || 0]]} />
          <Graph title="Visitors" note={since} rows={visitorSeries} />
          <Graph title="Pages viewed" rows={viewSeries} kind="column" />
          <Donut title="Did visitors open Booking?" rows={[["Opened Booking", visits.booked_page || 0], ["Did not", Math.max(0, (visits.visitors || 0) - (visits.booked_page || 0))]]} />
          <Bars title="Most viewed pages" rows={top(visits.pages.map((p) => [PAGES[p.path] || p.path, p.views]), 12)} />
        </>}
        {sub === "orders" && <>
          <Stats items={[["Orders", rows.length, change(rows.length, before.length)], ["Completed", done], ["Urgent pickups", rows.filter((r) => r.pickup_now).length]]} />
          <Graph title="Orders over time" rows={ordersSeries} />
          <Donut title="Pickup or drop-off" rows={fulfilment} />
          <Donut title="Where orders stand" rows={status} />
          <Graph title="Busiest weekdays" rows={weekdays} kind="column" />
          <Graph title="Busiest hours" note="Hour the order was sent" rows={hours} kind="column" />
          <Bars title="By exact status" rows={[...STATUS_FLOW, { key: "cancelled", label: "Cancelled" }].map((s) => [s.label, rows.filter((r) => r.status === s.key).length]).filter((r) => r[1])} />
          <Bars title="Pickup areas" rows={top(group(rows.filter((r) => r.pickup_county), (r) => [r.pickup_constituency, r.pickup_county].filter(Boolean).join(", ")))} />
        </>}
        {sub === "money" && <>
          <Stats items={[["Received", money(sum(paid)), change(sum(paid), beforePaid)], ["Still owed", money(sum(unpaid))], ["Average order", priced.length ? money(sum(priced) / priced.length) : "—"], ["Without a price", live.filter((r) => !r.amount).length]]} />
          <Graph title="Money received over time" note="By the date of the order" rows={moneySeries} format={money} />
          <Donut title="Paid vs not paid" rows={paidSplit} format={(v) => Math.round(v).toLocaleString()} />
          <Donut title="Money by service (KES)" rows={top(group(paid, service, (r, n) => Number(r.amount || 0) / n), 20)} format={(v) => Math.round(v).toLocaleString()} />
        </>}
        {sub === "services" && <>
          <Donut title="Share of orders" rows={top(group(live, service), 20)} />
          <Bars title="Most ordered services" rows={top(group(live, service))} />
          <Bars title="Money received per service" rows={top(group(paid, service, (r, n) => Number(r.amount || 0) / n))} format={money} />
        </>}
        {sub === "customers" && <>
          <Stats items={[["Customers", perCustomer.length], ["Came back", repeat], ["Orders per customer", perCustomer.length ? (live.length / perCustomer.length).toFixed(1) : "—"]]} />
          <Donut title="New or returning" rows={newVsBack} />
          <Bars title="Most orders" rows={top(perCustomer).map(([id, n]) => { const r = live.find((x) => who(x) === id); return [`${r.customer_name} (${String(r.phone_normalized || "").slice(-4)})`, n]; })} />
          <Bars title="Review ratings" note="All reviews, any period" rows={ratings.filter((r) => r[1])} />
        </>}
        {sub === "team" && <>
          <Stats items={[["Staff", workers.length], ["Orders assigned", rows.filter((r) => r.assigned_worker_id).length], ["Not assigned", live.filter((r) => !r.assigned_worker_id && r.status !== "completed").length]]} />
          <Bars title="Orders per worker" rows={workers.map((w) => [w.full_name, rows.filter((r) => r.assigned_worker_id === w.id).length])} />
          <Bars title="Completed per worker" rows={workers.map((w) => [w.full_name, rows.filter((r) => r.assigned_worker_id === w.id && r.status === "completed").length])} />
        </>}
      </div>
    </Section>
  );
}
