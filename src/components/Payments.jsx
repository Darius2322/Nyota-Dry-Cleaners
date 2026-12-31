import React, { useCallback, useEffect, useState } from "react";
import { LayoutDashboard, Clock, CheckCircle2, Smartphone, ChevronRight, Send } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { C, fmtDate } from "../lib/constants";
import { Button, Section, H2, Field, TextInput, Spinner, EmptyState, Avatar } from "./UI";

const TABS = [["overview", "Overview", LayoutDashboard], ["unpaid", "Unpaid", Clock], ["paid", "Paid", CheckCircle2], ["stk", "STK Push", Smartphone]];
const kes = (n) => `KES ${Number(n || 0).toLocaleString("en-KE")}`;
const box = { background: "#fff", border: "1px solid #E7ECF6", borderRadius: 14, padding: 16 };

export function PaymentsTab({ onOpen }) {
  const [rows, setRows] = useState(null);
  const [tab, setTab] = useState("overview");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const { data, error: loadError } = await supabase
      .from("service_requests")
      .select("id,public_request_number,customer_name,amount,payment_status,status,created_at")
      .order("created_at", { ascending: false });
    setError(loadError ? loadError.message : "");
    setRows(data || []);
  }, []);

  useEffect(() => {
    load();
    const channel = supabase.channel("admin-payments").on("postgres_changes", { event: "*", schema: "public", table: "service_requests" }, load).subscribe();
    return () => supabase.removeChannel(channel);
  }, [load]);

  if (!rows) return <Spinner />;

  const live = rows.filter((r) => r.status !== "cancelled");
  const paid = rows.filter((r) => r.payment_status === "paid");
  const unpaid = live.filter((r) => r.payment_status !== "paid");
  const total = (list) => list.reduce((sum, r) => sum + Number(r.amount || 0), 0);
  const month = new Date().toISOString().slice(0, 7);

  const stats = [
    ["Total received", kes(total(paid)), "#0C7A3D"],
    ["Still owed", kes(total(unpaid)), "#B23131"],
    ["Paid, booked this month", kes(total(paid.filter((r) => r.created_at.startsWith(month)))), C.royal],
    ["Waiting for a price", unpaid.filter((r) => !r.amount).length, C.navy],
  ];

  const list = (items, empty) => items.length === 0 ? <EmptyState title={empty} /> : (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {items.map((r) => (
        <button key={r.id} onClick={() => onOpen(r.id)} style={{ ...box, padding: 14, display: "flex", alignItems: "center", gap: 12, cursor: "pointer", textAlign: "left" }}>
          <Avatar name={r.customer_name} size={40} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", fontWeight: 700, fontSize: 14, color: C.navy }}>{r.customer_name}</span>
            <span style={{ display: "block", fontSize: 12, color: "#8792A8" }}>{r.public_request_number} · {fmtDate(r.created_at)}</span>
          </span>
          <span style={{ fontWeight: 800, fontSize: 13.5, color: C.navy }}>{r.amount ? kes(r.amount) : "No price"}</span>
          <ChevronRight size={17} color="#8792A8" />
        </button>
      ))}
    </div>
  );

  return (
    <Section style={{ padding: "24px 16px" }}>
      <div style={{ maxWidth: 720, margin: "0 auto" }}>
        <H2>Payments</H2>
        <div role="tablist" style={{ display: "grid", gridTemplateColumns: `repeat(${TABS.length}, 1fr)`, gap: 3, background: "#E7ECF6", padding: 4, borderRadius: 14, marginBottom: 16 }}>
          {TABS.map(([key, label, Icon]) => (
            <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, padding: "9px 0", border: "none", borderRadius: 11, cursor: "pointer", fontWeight: 700, fontSize: 11.5, background: tab === key ? "#fff" : "transparent", color: tab === key ? C.royal : "#6B7695" }}>
              <Icon size={17} />{label}
            </button>
          ))}
        </div>
        {error && <div style={{ color: "#B23131", fontSize: 13, marginBottom: 12 }}>Couldn't load payments: {error}</div>}
        <div key={tab} className="nyota-fade-in">
          {tab === "overview" && (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 14 }}>
                {stats.map(([label, value, color]) => (
                  <div key={label} style={box}>
                    <div style={{ fontSize: 20, fontWeight: 800, color }}>{value}</div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: "#8792A8" }}>{label}</div>
                  </div>
                ))}
              </div>
              <div style={{ fontSize: 12.5, color: "#8792A8" }}>Set a price or mark a request paid from its Manage tab.</div>
            </>
          )}
          {tab === "unpaid" && list(unpaid, "Nothing is owed")}
          {tab === "paid" && list(paid, "No payments yet")}
          {tab === "stk" && (
            <div style={box}>
              <div style={{ background: "#FFF6D8", color: "#8A6D00", borderRadius: 10, padding: 12, fontSize: 13, fontWeight: 700, marginBottom: 14 }}>
                Coming later: no payment gateway is connected, so nothing is sent from here.
              </div>
              <Field label="Customer phone number"><TextInput placeholder="07XX XXX XXX" disabled /></Field>
              <Field label="Amount (KES)"><TextInput placeholder="0" disabled /></Field>
              <Button variant="primary" full disabled><Send size={16} /> Send STK Push</Button>
            </div>
          )}
        </div>
      </div>
    </Section>
  );
}
