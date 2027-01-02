import React, { useCallback, useEffect, useState } from "react";
import { Bell, X } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { C, fmtDateTime } from "../lib/constants";

// Loaded once by the dashboard. Realtime updates it, with a 30s check as backup.
export function useNotifications(profile) {
  const [items, setItems] = useState([]);
  const [unreadRows, setUnreadRows] = useState([]);
  const load = useCallback(async () => {
    const [list, open] = await Promise.all([
      supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(30),
      supabase.from("notifications").select("type,related_request_id").eq("is_read", false).limit(1000),
    ]);
    setItems(list.data || []);
    setUnreadRows(open.data || []);
  }, []);

  useEffect(() => {
    if (!profile) return;
    load();
    const channel = supabase.channel("admin-notifications").on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, load).subscribe();
    const timer = setInterval(load, 30000);
    return () => { clearInterval(timer); supabase.removeChannel(channel); };
  }, [profile, load]);

  async function markRead(id) {
    const query = supabase.from("notifications").update({ is_read: true });
    await (id ? query.eq("id", id) : query.eq("is_read", false));
    load();
  }
  // Opening an order clears its alerts, so the menu badges go down.
  const markRequest = useCallback(async (requestId) => {
    await supabase.from("notifications").update({ is_read: true }).eq("related_request_id", requestId).eq("is_read", false);
    load();
  }, [load]);
  const countOf = (...types) => unreadRows.filter((n) => types.includes(n.type)).length;
  return { items, unread: unreadRows.length, markRead, markRequest, countOf };
}

export function NotificationBell({ items, unread, markRead, onOpen }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen((v) => !v)} aria-label={`Notifications, ${unread} unread`} style={{ position: "relative", width: 38, height: 38, borderRadius: 10, border: "none", background: C.paleBlue, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Bell size={19} color={C.royal} />
        {unread > 0 && <span style={{ position: "absolute", top: -4, right: -4, background: "#B23131", color: "#fff", fontSize: 10, fontWeight: 800, borderRadius: 999, padding: "1px 6px" }}>{unread > 99 ? "99+" : unread}</span>}
      </button>
      {open && (
        <div role="presentation" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 150, background: "rgba(16,42,114,0.2)" }}>
          <div role="dialog" aria-label="Notifications" className="nyota-fade-in" style={{ position: "absolute", top: 60, right: 12, width: "min(360px, calc(100vw - 24px))", maxHeight: "75vh", overflowY: "auto", background: "#fff", borderRadius: 16, boxShadow: "0 18px 50px rgba(16,42,114,0.25)", padding: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "4px 6px 8px" }}>
              <b style={{ color: C.navy }}>Notifications</b>
              <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                {unread > 0 && <button onClick={() => markRead()} style={{ background: "none", border: "none", color: C.royal, fontWeight: 700, fontSize: 12.5, cursor: "pointer" }}>Mark all read</button>}
                <button onClick={() => setOpen(false)} aria-label="Close notifications" style={{ background: "none", border: "none", cursor: "pointer" }}><X size={16} color="#8792A8" /></button>
              </span>
            </div>
            {items.length === 0 && <div style={{ padding: 18, textAlign: "center", color: "#8792A8", fontSize: 13 }}>Nothing yet. New orders appear here.</div>}
            {items.map((n) => (
              <button key={n.id} onClick={() => { setOpen(false); if (!n.is_read) markRead(n.id); if (n.related_request_id) onOpen(n.related_request_id); }} style={{ display: "block", width: "100%", textAlign: "left", border: "none", borderRadius: 10, padding: "10px 12px", marginBottom: 4, cursor: "pointer", background: n.is_read ? "#fff" : C.paleBlue }}>
                <span style={{ display: "block", fontSize: 13.5, fontWeight: n.is_read ? 600 : 800, color: n.type === "pickup_now" && !n.is_read ? "#B23131" : C.navy }}>{n.title}</span>
                <span style={{ fontSize: 11.5, color: "#8792A8" }}>{n.body ? `${n.body} · ` : ""}{fmtDateTime(n.created_at)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
