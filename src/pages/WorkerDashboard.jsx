import React, { useEffect, useState, useCallback, useRef } from "react";
import { ClipboardList } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { serviceLabel, C, STATUS_LABEL } from "../lib/constants";
import { Button, Section, H2, Badge, Spinner, EmptyState } from "../components/UI";

const ALLOWED_NEXT = { confirmed: "picked_up", picked_up: "processing", processing: "ready", ready: "completed" };

// Best-effort local alert for a newly-assigned "Pick Now" job — vibration
// and sound only fire with the device/browser's own permission model, and
// silently no-op where unsupported.
function alertUrgentPickup() {
  try {
    if (navigator.vibrate) navigator.vibrate([200, 100, 200, 100, 200]);
  } catch {}
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.value = 0.15;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    setTimeout(() => { osc.stop(); ctx.close(); }, 400);
  } catch {}
  try {
    if (window.Notification && Notification.permission === "granted") {
      new Notification("Urgent — Pickup Now", { body: "A customer needs pickup right away." });
    }
  } catch {}
}

// The signed-in person's own jobs, shown as "My Jobs" in the staff menu.
export function MyJobs({ profile, onOpen }) {
  const [requests, setRequests] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const knownUrgentIds = useRef(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from("service_requests").select("*, services(name)")
      .eq("assigned_worker_id", profile.id).not("status", "in", "(completed,cancelled)").order("created_at", { ascending: false });
    const rows = data || [];
    if (knownUrgentIds.current && rows.some((r) => r.pickup_now && !knownUrgentIds.current.has(r.id))) alertUrgentPickup();
    knownUrgentIds.current = new Set(rows.filter((r) => r.pickup_now).map((r) => r.id));
    setRequests(rows);
  }, [profile.id]);

  useEffect(() => {
    if (window.Notification && Notification.permission === "default") Notification.requestPermission().catch(() => {});
  }, []);

  useEffect(() => {
    load();
    const channel = supabase.channel("worker-tasks").on("postgres_changes", { event: "*", schema: "public", table: "service_requests" }, load).subscribe();
    return () => supabase.removeChannel(channel);
  }, [load]);

  async function advance(r) {
    const next = ALLOWED_NEXT[r.status];
    if (!next) return;
    setBusyId(r.id);
    const { error: failed } = await supabase.from("service_requests").update({ status: next }).eq("id", r.id);
    setError(failed ? "Couldn't update. Please try again." : "");
    if (!failed) await supabase.from("activity_logs").insert({ actor_id: profile.id, actor_label: profile.full_name, action: "request_status_changed", target_table: "service_requests", target_id: r.id, metadata: { status: next } });
    await load();
    setBusyId(null);
  }

  if (!requests) return <Spinner />;

  return (
    <Section>
      <H2>My Jobs ({requests.length})</H2>
      {error && <div role="status" style={{ color: "#B23131", fontSize: 13, marginBottom: 10 }}>{error}</div>}
      {requests.length === 0 ? (
        <EmptyState icon={ClipboardList} title="No jobs assigned to you right now" />
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {requests.map((r) => {
            const next = ALLOWED_NEXT[r.status];
            return (
              <div key={r.id} style={{ background: "#fff", border: r.pickup_now ? "1.5px solid #B23131" : "1px solid #E7ECF6", borderRadius: 12, padding: 16 }}>
                <button type="button" onClick={() => onOpen(r.id)} style={{ display: "block", width: "100%", background: "none", border: "none", padding: 0, textAlign: "left", cursor: "pointer" }}>
                  {r.pickup_now && <span style={{ display: "inline-block", marginBottom: 6, background: "#FCE8E8", color: "#B23131", fontSize: 11, fontWeight: 800, padding: "3px 8px", borderRadius: 999 }}>URGENT — PICKUP NOW</span>}
                  <span style={{ display: "block", fontWeight: 700, color: C.navy, fontSize: 14 }}>{r.customer_name} · {serviceLabel(r.services?.name, r.custom_service)}</span>
                  <span style={{ display: "block", fontSize: 12.5, color: "#8792A8" }}>{r.public_request_number} · {r.fulfillment_type === "pickup" ? `Pickup — ${r.pickup_area}` : "Drop-off"}</span>
                </button>
                {r.pickup_lat != null && r.pickup_lng != null && (
                  <a href={`https://www.google.com/maps?q=${r.pickup_lat},${r.pickup_lng}`} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: C.bright, fontWeight: 700 }}>Open in Maps</a>
                )}
                <div style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between", marginTop: 10, flexWrap: "wrap" }}>
                  <Badge status={r.status} />
                  {next && <Button variant="primary" disabled={busyId === r.id} style={{ padding: "8px 14px", fontSize: 13 }} onClick={() => advance(r)}>Mark {STATUS_LABEL[next]}</Button>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}
