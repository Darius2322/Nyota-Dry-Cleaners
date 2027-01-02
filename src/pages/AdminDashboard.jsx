import React, { useEffect, useState, useCallback, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  LayoutDashboard, ClipboardList, Users, Image as ImageIcon, Star, Truck,
  Settings, FileClock, LogOut, MessageCircle, ShieldCheck, Loader2, Menu, X,
  Sparkles, Inbox, FileText, Copy, Building2, Phone, Clock, Share2, Check, ChevronRight, Wallet, Contact, BarChart3, ArrowUpDown, Link as LinkIcon, MapPinOff, Send, Briefcase, History, UserRound,
} from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { useStaffSession, signOut } from "../lib/auth";
import { serviceLabel, C, STATUS_FLOW, fmtDate, fmtDateTime, normalizeKenyanPhone, lastSeen } from "../lib/constants";
import { Button, Section, H2, Badge, Select, TextInput, TextArea, Spinner, EmptyState, Field, Avatar } from "../components/UI";
import { RequestDetail } from "../components/RequestDetail";
import { PaymentsTab } from "../components/Payments";
import { Logo } from "../components/Layout";
import { ChangePasswordModal } from "../components/ChangePasswordModal";
import { CustomersTab, CustomerProfile } from "../components/Customers";
import { useNotifications, NotificationBell } from "../components/Notifications";
import { AnalyticsTab } from "../components/Analytics";
import { LinksSettings } from "../components/LinksSettings";
import { Success } from "../components/Success";
import { WorkerProfile } from "../components/WorkerProfile";
import { AreaSettings } from "../components/AreaSettings";
import { can } from "../lib/access";
import { AutoAssign } from "../components/AutoAssign";
import { MessagesTab } from "../components/Messages";
import { MyJobs } from "./WorkerDashboard";
import { shortId, useFullId } from "../lib/shortId";
import { WorkHistory, MyProfile, TeamTab } from "../components/Staff";
import { GalleryTab } from "../components/GalleryAdmin";
import { ServicesTab } from "../components/ServicesAdmin";

// [key, label, icon, permission]. "admin" is never granted to anyone else; null is for all managers and workers.
const NAV = [
  ["dashboard", "Dashboard", LayoutDashboard, "requests.view_all"],
  ["myjobs", "My Jobs", Briefcase, null],
  ["history", "History", History, null],
  ["requests", "Requests", ClipboardList, "requests.view_all"],
  ["customers", "Customers", Contact, "customers.manage"],
  ["messages", "Messages", Send, "messages.send"],
  ["pickups", "Pickup & Delivery", Truck, "requests.view_all"],
  ["payments", "Payments", Wallet, "payments.view"],
  ["analytics", "Analytics", BarChart3, "analytics.view"],
  ["workers", "Staff", Users, "admin"],
  ["team", "Team", Users, "staff.manage"],
  ["services", "Services", Sparkles, "services.manage"],
  ["gallery", "Gallery", ImageIcon, "gallery.manage"],
  ["reviews", "Reviews", Star, "reviews.moderate"],
  ["feedback", "Feedback", Inbox, "feedback.manage"],
  ["settings", "Business Profile", Settings, "settings.manage"],
  ["legal", "Legal Pages", FileText, "settings.manage"],
  ["activity", "Activity Log", FileClock, "admin"],
  ["profile", "My Profile", UserRound, null],
];
const ROLE_NAME = { admin: "Admin", manager: "Manager", worker: "Worker" };
const menuFor = (profile) => NAV.filter(([key, , , need]) => {
  if (key === "profile") return true;
  if (key === "myjobs" || key === "history") return profile.role !== "admin";
  if (key === "team") return profile.role !== "admin" && can(profile, need); // the admin has Staff
  return can(profile, need);
});

// Same body-scroll-lock technique as the public site's drawer (see
// Layout.jsx) — locks the page behind the admin drawer without losing
// scroll position, restoring it exactly on close.
function useBodyScrollLock(locked) {
  useEffect(() => {
    if (!locked) return;
    const scrollY = window.scrollY;
    const { body } = document;
    const prev = { position: body.style.position, top: body.style.top, left: body.style.left, right: body.style.right, width: body.style.width };
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.left = "0"; body.style.right = "0"; body.style.width = "100%";
    return () => {
      body.style.position = prev.position; body.style.top = prev.top;
      body.style.left = prev.left; body.style.right = prev.right; body.style.width = prev.width;
      window.scrollTo(0, scrollY);
    };
  }, [locked]);
}

export default function AdminDashboard() {
  const nav = useNavigate();
  const { loading, session, profile } = useStaffSession();
  const [tab, setTab] = useState(""); // "" = first screen this person has
  const [params, setParams] = useSearchParams();
  const requestParam = params.get("request");
  const customerParam = params.get("customer");
  const workerParam = params.get("worker");
  const openRequestId = useFullId("request", requestParam);
  const openCustomerId = useFullId("customer", customerParam);
  const openWorkerId = useFullId("worker", workerParam);
  const [menuCounts, setMenuCounts] = useState({ reviews: 0, customers: 0 });
  const [requestFilter, setRequestFilter] = useState("all");
  const [pickupSubTab, setPickupSubTab] = useState("pickup");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [newFeedbackCount, setNewFeedbackCount] = useState(0);
  const [showChangePwd, setShowChangePwd] = useState(false);
  const drawerRef = useRef(null);

  useBodyScrollLock(drawerOpen);

  const allowed = !!profile && profile.is_active !== false;
  const signInPath = profile?.role === "admin" || !window.location.pathname.startsWith("/worker") ? "/admin" : "/staff";
  useEffect(() => {
    if (!loading && (!session || !allowed)) nav(window.location.pathname.startsWith("/worker") ? "/staff" : "/admin");
  }, [loading, session, allowed, nav]);

  const notifications = useNotifications(allowed ? profile : null);

  useEffect(() => {
    if (!profile) return;
    async function loadFeedbackCount() {
      const { count } = await supabase.from("feedback_messages").select("id", { count: "exact", head: true }).eq("status", "new");
      setNewFeedbackCount(count || 0);
    }
    loadFeedbackCount();
    const channel = supabase.channel("admin-feedback-badge").on("postgres_changes", { event: "*", schema: "public", table: "feedback_messages" }, loadFeedbackCount).subscribe();
    return () => supabase.removeChannel(channel);
  }, [profile]);

  // A worker link opened directly should land on the Workers screen.
  useEffect(() => { if (openWorkerId) setTab("workers"); }, [openWorkerId]);
  const { markRequest } = notifications;
  useEffect(() => { if (openRequestId) markRequest(openRequestId); }, [openRequestId, markRequest]);

  // Reviews waiting for approval, and customers who joined since the list was last opened.
  useEffect(() => {
    if (!profile) return;
    let active = true;
    async function count() {
      const key = "kings-customers-seen";
      let since;
      try {
        if (tab === "customers" || !localStorage.getItem(key)) localStorage.setItem(key, new Date().toISOString());
        since = localStorage.getItem(key);
      } catch { since = new Date().toISOString(); }
      const [reviews, customers] = await Promise.all([
        supabase.from("reviews").select("id").eq("status", "pending"),
        supabase.rpc("admin_customers"),
      ]);
      const joined = (customers.data || []).filter((c) => new Date(c.created_at) > new Date(since)).length;
      if (active) setMenuCounts({ reviews: (reviews.data || []).length, customers: joined });
    }
    count();
    const timer = setInterval(count, 45000);
    return () => { active = false; clearInterval(timer); };
  }, [profile, tab]);

  useEffect(() => {
    if (!drawerOpen) return;
    function onKey(e) { if (e.key === "Escape") setDrawerOpen(false); }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  if (loading || !allowed) return <Spinner label="Checking your access…" />;

  const menu = menuFor(profile);
  const current = menu.some(([key]) => key === tab) ? tab : profile.role === "admin" ? "dashboard" : "myjobs";

  const openRequest = (id) => setParams({ request: shortId(id) });
  const openCustomer = (id) => setParams({ customer: shortId(id) });
  const openWorker = (id) => setParams({ worker: shortId(id) });
  const detail = requestParam || customerParam;
  const goTo = (key) => { setTab(key); if (requestParam || customerParam || workerParam) setParams({}); };
  const badges = {
    requests: notifications.countOf("new_request", "pickup_now", "collector_added"),
    pickups: notifications.countOf("pickup_now", "return_preference_set", "collector_added"),
    customers: menuCounts.customers,
    reviews: menuCounts.reviews,
    feedback: newFeedbackCount,
  };
  badges.myjobs = notifications.countOf("pickup_assigned");
  const badgeTotal = menu.reduce((s, [key]) => s + (badges[key] || 0), 0);
  const goBack = () => (window.history.state?.idx > 0 ? nav(-1) : setParams({}));

  const navItems = (closeAfter) => menu.map(([key, label, Icon]) => (
    <button key={key} onClick={() => { goTo(key); if (key === "requests") setRequestFilter("all"); if (closeAfter) setDrawerOpen(false); }} style={{
      display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "10px 12px", borderRadius: 8,
      background: current === key ? C.paleBlue : "none", border: "none", cursor: "pointer", textAlign: "left",
      color: current === key ? C.royal : C.navy, fontWeight: 600, fontSize: 13.5, marginBottom: 2, position: "relative",
    }}>
      <Icon size={16} /> <span>{label}</span>
      {badges[key] > 0 && (
        <span aria-label={`${badges[key]} new`} style={{ marginLeft: "auto", background: "#B23131", color: "#fff", fontSize: 10.5, fontWeight: 800, borderRadius: 999, padding: "1px 7px" }}>{badges[key] > 99 ? "99+" : badges[key]}</span>
      )}
    </button>
  ));

  return (
    <div style={{ height: "100vh", display: "flex", flexDirection: "column" }}>
      {/* Mobile-only top bar with hamburger — the always-visible sidebar
          below is desktop-only (hidden under 900px via the style block). */}
      <div className="admin-mobile-bar" style={{ display: "none", alignItems: "center", justifyContent: "space-between", padding: "10px 16px", borderBottom: "1px solid #E7ECF6", background: "#fff", flexShrink: 0, zIndex: 40 }}>
        <div style={{ fontWeight: 800, color: C.navy, fontSize: 15 }}>{ROLE_NAME[profile.role]}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <NotificationBell {...notifications} onOpen={openRequest} />
          <button onClick={() => setDrawerOpen(true)} aria-label="Open admin menu" style={{ position: "relative", background: `linear-gradient(135deg, ${C.bright}, ${C.navy})`, border: "none", width: 36, height: 36, borderRadius: 9, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
            <Menu size={18} color="#fff" />
            {badgeTotal > 0 && <span style={{ position: "absolute", top: -5, right: -5, background: "#B23131", color: "#fff", fontSize: 10, fontWeight: 800, borderRadius: 999, padding: "1px 6px" }}>{badgeTotal > 99 ? "99+" : badgeTotal}</span>}
          </button>
        </div>
      </div>

      {/* Sidebar and content each scroll independently — choosing a tab
          and scrolling its content never moves the nav list, and vice
          versa, the same way most production admin dashboards behave. */}
      <div style={{ display: "flex", flex: 1, minHeight: 0 }}>
        <aside className="admin-sidebar" style={{ width: 220, background: "#fff", borderRight: "1px solid #E7ECF6", padding: "20px 12px", flexShrink: 0, overflowY: "auto" }}>
          <div style={{ padding: "0 10px 16px", fontSize: 12, color: "#8792A8", fontWeight: 700, textTransform: "uppercase" }}>
            {ROLE_NAME[profile.role]}
          </div>
          {navItems(false)}
          <div style={{ borderTop: "1px solid #EEF2F7", marginTop: 14, paddingTop: 14 }}>
            <button onClick={() => setShowChangePwd(true)} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "10px 12px", borderRadius: 8, background: "none", border: "none", cursor: "pointer", color: C.navy, fontWeight: 600, fontSize: 13.5 }}>
              <Settings size={16} /> Change Password
            </button>
            <button onClick={async () => { await signOut(); nav(signInPath); }} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "10px 12px", borderRadius: 8, background: "none", border: "none", cursor: "pointer", color: "#B23131", fontWeight: 600, fontSize: 13.5 }}>
              <LogOut size={16} /> Logout
            </button>
          </div>
        </aside>
        <div style={{ flex: 1, minWidth: 0, overflowY: "auto" }}>
          <div className="admin-desk-bar" style={{ display: "flex", justifyContent: "flex-end", padding: "10px 20px 0" }}>
            <NotificationBell {...notifications} onOpen={openRequest} />
          </div>
          {detail && (requestParam ? openRequestId : openCustomerId) === undefined && <Spinner />}
          {requestParam && openRequestId === null && <Section><EmptyState title="Request not found" /></Section>}
          {openRequestId && <RequestDetail key={openRequestId} id={openRequestId} profile={profile} onBack={goBack} />}
          {!requestParam && openCustomerId && can(profile, "customers.manage") && <CustomerProfile key={openCustomerId} id={openCustomerId} onBack={goBack} onOpenRequest={openRequest} />}
          {!detail && <>
          {current === "dashboard" && <DashboardTab onOpen={openRequest} onStatus={(key) => { setRequestFilter(key); goTo("requests"); }} onPickups={() => goTo("pickups")} />}
          {current === "myjobs" && <MyJobs profile={profile} onOpen={openRequest} />}
          {current === "history" && <WorkHistory onOpen={openRequest} />}
          {current === "team" && <TeamTab onOpen={openRequest} />}
          {current === "profile" && <MyProfile onPassword={() => setShowChangePwd(true)} />}
          {current === "messages" && <MessagesTab profile={profile} />}
          {current === "requests" && <RequestsTab filter={requestFilter} setFilter={setRequestFilter} onOpen={openRequest} />}
          {current === "customers" && <CustomersTab onOpen={openCustomer} />}
          {current === "analytics" && <AnalyticsTab />}
          {current === "pickups" && <PickupsTab profile={profile} onOpen={openRequest} subTab={pickupSubTab} setSubTab={setPickupSubTab} />}
          {current === "payments" && <PaymentsTab onOpen={openRequest} />}
          {current === "workers" && <WorkersTab profile={profile} openId={openWorkerId} onOpen={openWorker} onBack={goBack} onOpenRequest={openRequest} />}
          {current === "services" && <ServicesTab />}
          {current === "gallery" && <GalleryTab profile={profile} />}
          {current === "reviews" && <ReviewsTab profile={profile} />}
          {current === "feedback" && <FeedbackTab />}
          {current === "settings" && <SettingsTab profile={profile} />}
          {current === "legal" && <LegalPagesTab />}
          {current === "activity" && <ActivityTab profile={profile} />}
          </>}
        </div>
      </div>

      {/* Off-canvas drawer for mobile — fully opaque (solid white), scroll-locked,
          closes on nav select / outside tap / Escape / close button. */}
      {drawerOpen && (
        <div role="presentation" onMouseDown={(e) => { if (drawerRef.current && !drawerRef.current.contains(e.target)) setDrawerOpen(false); }} style={{ position: "fixed", inset: 0, background: "rgba(16,42,114,0.35)", zIndex: 100 }}>
          <div ref={drawerRef} role="dialog" aria-modal="true" aria-label="Admin menu" style={{ position: "absolute", top: 0, left: 0, height: "100%", width: "min(84vw,300px)", background: "#fff", boxShadow: "8px 0 30px rgba(16,42,114,0.2)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 18px", borderBottom: "1px solid #EDF1F8", background: `linear-gradient(135deg, ${C.navy}, ${C.royal})` }}>
              <Logo light height={34} />
              <button onClick={() => setDrawerOpen(false)} aria-label="Close menu" style={{ background: "rgba(255,255,255,0.15)", border: "none", width: 30, height: 30, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
                <X size={16} color="#fff" />
              </button>
            </div>
            <nav style={{ padding: 12, overflowY: "auto", flex: 1 }}>{navItems(true)}</nav>
            <div style={{ borderTop: "1px solid #EEF2F7", padding: 12 }}>
              <button onClick={async () => { await signOut(); nav(signInPath); }} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "10px 12px", borderRadius: 8, background: "none", border: "none", cursor: "pointer", color: "#B23131", fontWeight: 600, fontSize: 13.5 }}>
                <LogOut size={16} /> Logout
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        @media (max-width: 899px) {
          .admin-sidebar { display: none !important; }
          .admin-mobile-bar { display: flex !important; }
          .admin-desk-bar { display: none !important; }
        }
      `}</style>
      {showChangePwd && <ChangePasswordModal onClose={() => setShowChangePwd(false)} />}
    </div>
  );
}

/* ---------------- DASHBOARD ---------------- */
function DashboardTab({ onOpen, onStatus, onPickups }) {
  const [counts, setCounts] = useState(null);
  const [recent, setRecent] = useState([]);
  const [urgent, setUrgent] = useState([]);

  const load = useCallback(async () => {
    const { data } = await supabase.from("service_requests").select("status").limit(2000);
    const c = {};
    (data || []).forEach((r) => (c[r.status] = (c[r.status] || 0) + 1));
    setCounts(c);
    const { data: recentRows } = await supabase
      .from("service_requests")
      .select("id,public_request_number,customer_name,status,created_at")
      .order("created_at", { ascending: false })
      .limit(8);
    setRecent(recentRows || []);
    const { data: urgentRows } = await supabase
      .from("service_requests")
      .select("id,public_request_number,customer_name,pickup_area,pickup_location,created_at")
      .eq("pickup_now", true)
      .not("status", "in", "(completed,cancelled)")
      .order("created_at", { ascending: true });
    setUrgent(urgentRows || []);
  }, []);

  useEffect(() => {
    load();
    const channel = supabase
      .channel("admin-requests-feed")
      .on("postgres_changes", { event: "*", schema: "public", table: "service_requests" }, load)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [load]);

  if (!counts) return <Spinner />;

  return (
    <Section>
      <H2>Business Overview</H2>
      {urgent.length > 0 && (
        <div style={{ background: "#FCE8E8", border: "1.5px solid #B23131", borderRadius: 12, padding: 16, marginBottom: 22 }}>
          <div style={{ fontWeight: 800, color: "#B23131", fontSize: 14, marginBottom: 10 }}>🔴 {urgent.length} Pickup{urgent.length > 1 ? "s" : ""} Requested Now</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {urgent.map((r) => (
              <button key={r.id} onClick={() => onOpen(r.id)} style={{ ...rowButton, border: "1px solid #F0B4B4", padding: 10, fontSize: 13, color: "#7A1F1F" }}>
                <span><b>{r.public_request_number}</b> · {r.customer_name} — {r.pickup_area || "—"}</span>
                <span style={{ display: "flex", alignItems: "center", gap: 4 }}>{fmtDateTime(r.created_at)} <ChevronRight size={15} /></span>
              </button>
            ))}
          </div>
          <Button variant="danger" full onClick={onPickups} style={{ marginTop: 10, background: "#B23131", color: "#fff" }}><Truck size={15} /> Open Pickup & Delivery</Button>
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(120px,1fr))", gap: 10, marginBottom: 26 }}>
        {[...STATUS_FLOW, { key: "cancelled", label: "Cancelled" }].map((s) => (
          <button key={s.key} onClick={() => onStatus(s.key)} style={{ background: "#fff", border: "1px solid #E7ECF6", borderRadius: 12, padding: 14, textAlign: "center", cursor: "pointer", boxShadow: "0 3px 10px rgba(16,42,114,0.06)" }}>
            <div style={{ fontSize: 22, fontWeight: 800, color: C.navy }}>{counts[s.key] || 0}</div>
            <div style={{ fontSize: 11, fontWeight: 600, color: "#8792A8" }}>{s.label}</div>
          </button>
        ))}
      </div>
      <div style={{ fontWeight: 700, color: C.navy, marginBottom: 10 }}>Recent Requests</div>
      {recent.length === 0 ? <EmptyState title="No requests yet" /> : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {recent.map((r) => <RequestRow key={r.id} r={r} onOpen={onOpen} />)}
        </div>
      )}
    </Section>
  );
}

const rowButton = { display: "flex", width: "100%", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, background: "#fff", border: "1px solid #E7ECF6", borderRadius: 12, padding: 14, cursor: "pointer", textAlign: "left" };

function RequestRow({ r, onOpen, subtitle }) {
  const urgent = r.pickup_now && !["completed", "cancelled"].includes(r.status);
  return (
    <button onClick={() => onOpen(r.id)} style={{ ...rowButton, flexWrap: "nowrap", border: urgent ? "1.5px solid #B23131" : rowButton.border }}>
      <span style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
        <Avatar name={r.customer_name} size={40} />
        <span style={{ minWidth: 0 }}>
          <span style={{ display: "block", fontWeight: 700, fontSize: 14, color: C.navy }}>{r.customer_name}</span>
          <span style={{ display: "block", fontSize: 12, color: "#8792A8" }}>{r.public_request_number}{subtitle ? ` · ${subtitle}` : ""}</span>
          {urgent && <span style={{ fontSize: 11, fontWeight: 800, color: "#B23131" }}>🔴 PICKUP NOW</span>}
        </span>
      </span>
      <span style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
        <Badge status={r.status} />
        <ChevronRight size={17} color="#8792A8" />
      </span>
    </button>
  );
}

/* ---------------- REQUESTS ---------------- */
const isUrgent = (r) => r.pickup_now && !["completed", "cancelled"].includes(r.status);
const stage = (r) => { const i = STATUS_FLOW.findIndex((s) => s.key === r.status); return i < 0 ? 99 : i; };
const text = (v) => String(v || "");
const pickupAt = (r) => (isUrgent(r) ? "0" : r.pickup_date ? `${r.pickup_date} ${r.pickup_time || ""}` : "9");
const REQUEST_SORTS = [
  ["urgent", "Urgent first", (a, b) => isUrgent(b) - isUrgent(a) || text(b.created_at).localeCompare(text(a.created_at))],
  ["first", "First come (oldest)", (a, b) => text(a.created_at).localeCompare(text(b.created_at))],
  ["newest", "Newest first", (a, b) => text(b.created_at).localeCompare(text(a.created_at))],
  ["pickup", "Pickup time (soonest)", (a, b) => pickupAt(a).localeCompare(pickupAt(b))],
  ["num_up", "Request number (low to high)", (a, b) => text(a.public_request_number).localeCompare(text(b.public_request_number), undefined, { numeric: true })],
  ["num_down", "Request number (high to low)", (a, b) => text(b.public_request_number).localeCompare(text(a.public_request_number), undefined, { numeric: true })],
  ["name_up", "Customer A–Z", (a, b) => text(a.customer_name).localeCompare(text(b.customer_name))],
  ["name_down", "Customer Z–A", (a, b) => text(b.customer_name).localeCompare(text(a.customer_name))],
  ["stage", "Status (new to done)", (a, b) => stage(a) - stage(b)],
  ["unpaid", "Unpaid first", (a, b) => (a.payment_status === "paid") - (b.payment_status === "paid")],
  ["amount_up", "Amount (low to high)", (a, b) => Number(a.amount || 0) - Number(b.amount || 0)],
  ["amount_down", "Amount (high to low)", (a, b) => Number(b.amount || 0) - Number(a.amount || 0)],
];

function SortMenu({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const label = REQUEST_SORTS.find(([k]) => k === value)[1];
  return (
    <div style={{ position: "relative" }}>
      <Button variant="secondary" onClick={() => setOpen((v) => !v)} style={{ padding: "10px 14px", fontSize: 13 }}><ArrowUpDown size={15} /> Sort: {label}</Button>
      {open && (
        <>
          <div role="presentation" onClick={() => setOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 60 }} />
          <div role="menu" className="nyota-fade-in" style={{ position: "absolute", top: "calc(100% + 6px)", left: 0, zIndex: 61, width: 250, maxHeight: 330, overflowY: "auto", background: "#fff", border: "1px solid #E7ECF6", borderRadius: 12, boxShadow: "0 14px 36px rgba(16,42,114,0.18)", padding: 6 }}>
            {REQUEST_SORTS.map(([key, name]) => (
              <button key={key} role="menuitemradio" aria-checked={key === value} onClick={() => { onChange(key); setOpen(false); }} style={{ display: "flex", width: "100%", justifyContent: "space-between", alignItems: "center", gap: 8, textAlign: "left", border: "none", borderRadius: 8, padding: "10px 12px", cursor: "pointer", fontSize: 13, fontWeight: 600, background: key === value ? C.paleBlue : "#fff", color: key === value ? C.royal : C.navy }}>
                {name}{key === value && <Check size={14} />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function RequestsTab({ filter, setFilter, onOpen }) {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("newest");

  const load = useCallback(async () => {
    const { data } = await supabase.from("service_requests").select("*, services(name)").order("created_at", { ascending: false });
    setRequests(data || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    const channel = supabase.channel("admin-requests-list").on("postgres_changes", { event: "*", schema: "public", table: "service_requests" }, load).subscribe();
    return () => supabase.removeChannel(channel);
  }, [load]);

  const filtered = requests
    .filter((r) => {
      if (filter !== "all" && r.status !== filter) return false;
      if (q && !`${r.customer_name} ${r.phone_display} ${r.public_request_number}`.toLowerCase().includes(q.toLowerCase())) return false;
      return true;
    })
    .sort(REQUEST_SORTS.find(([k]) => k === sort)[2]);

  if (loading) return <Spinner />;

  return (
    <Section>
      <H2>Requests</H2>
      <div style={{ display: "flex", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
        <TextInput placeholder="Search name, phone, request number…" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 300 }} />
        <Select value={filter} onChange={(e) => setFilter(e.target.value)} style={{ maxWidth: 200 }}>
          <option value="all">All Statuses</option>
          {[...STATUS_FLOW, { key: "cancelled", label: "Cancelled" }].map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </Select>
        <SortMenu value={sort} onChange={setSort} />
      </div>
      <div className="row-list">
        {filtered.length === 0 && <EmptyState title="No requests match this view" />}
        {filtered.map((r) => <RequestRow key={r.id} r={r} onOpen={onOpen} subtitle={`${serviceLabel(r.services?.name, r.custom_service)} · ${fmtDate(r.created_at)}`} />)}
      </div>
    </Section>
  );
}

/* ---------------- PICKUPS ---------------- */
// Makes a whole card open the request, while its own buttons and links still work.
function openable(r, onOpen) {
  const inner = (e) => e.target.closest("a,button");
  return {
    role: "button", tabIndex: 0,
    onClick: (e) => { if (!inner(e)) onOpen(r.id); },
    onKeyDown: (e) => { if (e.key === "Enter" && !inner(e)) onOpen(r.id); },
  };
}
function PickupsTab({ profile, onOpen, subTab, setSubTab }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pickNowOnly, setPickNowOnly] = useState(false);

  const load = useCallback(async () => {
    // Pulls both directions in one query: pickup (collecting FROM the
    // customer) and delivery (returning cleaned laundry TO the customer,
    // set via the customer's own return-preference choice on the tracking
    // page — see set_return_preference() in migration 004).
    const { data } = await supabase
      .from("service_requests")
      .select("*")
      .or("fulfillment_type.eq.pickup,return_method.eq.delivery")
      .order("created_at", { ascending: false });
    setRows(data || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
    const channel = supabase.channel("admin-pickup-delivery").on("postgres_changes", { event: "*", schema: "public", table: "service_requests" }, load).subscribe();
    return () => supabase.removeChannel(channel);
  }, [load]);

  async function markCollected(r) {
    const now = new Date().toISOString();
    setRows((rs) => rs.map((x) => (x.id === r.id ? { ...x, status: "picked_up", collected_at: now, collected_by: profile.id } : x)));
    await supabase.from("service_requests").update({ status: "picked_up", collected_at: now, collected_by: profile.id }).eq("id", r.id);
    await supabase.from("activity_logs").insert({ actor_id: profile.id, actor_label: profile.full_name, action: "marked_collected", target_table: "service_requests", target_id: r.id });
    // Clears the badge for this request's own notifications now that it's
    // been actioned — the count only reflects genuinely unaddressed items.
    await supabase.from("notifications").update({ is_read: true }).eq("related_request_id", r.id);
  }

  async function markDelivered(r) {
    const now = new Date().toISOString();
    setRows((rs) => rs.map((x) => (x.id === r.id ? { ...x, status: "completed", delivered_at: now, delivered_by: profile.id } : x)));
    await supabase.from("service_requests").update({ status: "completed", delivered_at: now, delivered_by: profile.id }).eq("id", r.id);
    await supabase.from("activity_logs").insert({ actor_id: profile.id, actor_label: profile.full_name, action: "marked_delivered", target_table: "service_requests", target_id: r.id });
    await supabase.from("notifications").update({ is_read: true }).eq("related_request_id", r.id);
  }

  if (loading) return <Spinner />;

  const pickups = rows.filter((r) => r.fulfillment_type === "pickup" && r.status !== "completed" && r.status !== "cancelled" && (!pickNowOnly || r.pickup_now));
  // Only requests the CUSTOMER explicitly asked to have delivered back —
  // chosen via the "Deliver It To Me" option once their laundry is ready.
  // Anything else (customer picking up themselves, or not yet decided)
  // never lands in this admin-only queue.
  const deliveries = rows.filter((r) => r.return_method === "delivery" && r.status !== "completed" && r.status !== "cancelled");

  return (
    <Section>
      <H2>Pickup & Delivery</H2>
      <div style={{ display: "flex", gap: 8, marginBottom: 20, borderBottom: "1px solid #E7ECF6" }}>
        <button onClick={() => setSubTab("pickup")} style={{
          padding: "10px 6px", background: "none", border: "none", cursor: "pointer",
          borderBottom: subTab === "pickup" ? `2px solid ${C.royal}` : "2px solid transparent",
          color: subTab === "pickup" ? C.royal : "#8792A8", fontWeight: 700, fontSize: 14, display: "flex", alignItems: "center", gap: 8,
        }}>
          Pickup {pickups.length > 0 && <span style={{ background: subTab === "pickup" ? C.royal : "#E7ECF6", color: subTab === "pickup" ? "#fff" : "#8792A8", fontSize: 11, fontWeight: 800, borderRadius: 999, padding: "1px 8px" }}>{pickups.length}</span>}
        </button>
        <button onClick={() => setSubTab("delivery")} style={{
          padding: "10px 6px", background: "none", border: "none", cursor: "pointer",
          borderBottom: subTab === "delivery" ? `2px solid ${C.royal}` : "2px solid transparent",
          color: subTab === "delivery" ? C.royal : "#8792A8", fontWeight: 700, fontSize: 14, display: "flex", alignItems: "center", gap: 8,
        }}>
          Delivery {deliveries.length > 0 && <span style={{ background: subTab === "delivery" ? C.royal : "#E7ECF6", color: subTab === "delivery" ? "#fff" : "#8792A8", fontSize: 11, fontWeight: 800, borderRadius: 999, padding: "1px 8px" }}>{deliveries.length}</span>}
        </button>
      </div>

      {subTab === "pickup" && (
      <>
      <div style={{ marginBottom: 14 }}>
        <button onClick={() => setPickNowOnly((v) => !v)} style={{ padding: "7px 14px", borderRadius: 999, border: `1.5px solid ${pickNowOnly ? "#B23131" : "#DDE4F0"}`, background: pickNowOnly ? "#FCE8E8" : "#fff", color: pickNowOnly ? "#B23131" : "#8792A8", fontWeight: 700, fontSize: 12.5, cursor: "pointer" }}>
          🔴 Pick Now only
        </button>
      </div>
      {pickups.length === 0 ? <EmptyState title="No pickup requests right now" /> : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 30 }}>
          {pickups.map((r) => (
            <div key={r.id} {...openable(r, onOpen)} style={{ cursor: "pointer", background: "#fff", border: r.pickup_now ? "1.5px solid #B23131" : "1px solid #E7ECF6", borderRadius: 12, padding: 16 }}>
              <div style={{ fontWeight: 700, color: C.navy, fontSize: 14, marginBottom: 4, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                {r.pickup_now && <span style={{ background: "#FCE8E8", color: "#B23131", fontSize: 11, fontWeight: 800, padding: "3px 8px", borderRadius: 999 }}>🔴 PICKUP NOW</span>}
                {r.public_request_number} · {r.customer_name}
              </div>
              <div style={{ fontSize: 12.5, color: "#8792A8" }}>
                {r.pickup_area} — {r.pickup_location} · {r.pickup_now ? "As soon as possible" : `${r.pickup_date || ""} ${r.pickup_time || ""}`}
              </div>
              {r.pickup_directions && <div style={{ fontSize: 12.5, color: "#4A5578", marginTop: 4 }}>Directions: {r.pickup_directions}</div>}
              {r.pickup_lat != null && r.pickup_lng != null && (
                <div style={{ fontSize: 12.5, marginTop: 4 }}>
                  <a href={`https://www.google.com/maps?q=${r.pickup_lat},${r.pickup_lng}`} target="_blank" rel="noreferrer" style={{ color: C.bright, fontWeight: 700 }}>Open in Maps</a>
                </div>
              )}
              <div style={{ marginTop: 10, display: "flex", gap: 10, alignItems: "center" }}>
                <Badge status={r.status} />
                {r.status !== "picked_up" && (
                  <Button variant="primary" style={{ padding: "7px 14px", fontSize: 12.5 }} onClick={() => markCollected(r)}>Mark Collected</Button>
                )}
                {r.collected_at && <span style={{ fontSize: 11.5, color: "#0C7A3D" }}>✓ Collected {fmtDateTime(r.collected_at)}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
      </>
      )}

      {subTab === "delivery" && (
      <>
      {deliveries.length === 0 ? <EmptyState title="No delivery requests right now" desc="Requests appear here once a customer chooses “Deliver It To Me” on their tracking page." /> : (
        <div className="row-list">
          {deliveries.map((r) => (
            <div key={r.id} {...openable(r, onOpen)} style={{ cursor: "pointer", background: "#fff", border: "1px solid #E7ECF6", borderRadius: 12, padding: 16 }}>
              <div style={{ fontWeight: 700, color: C.navy, fontSize: 14, marginBottom: 4 }}>{r.public_request_number} · {r.customer_name}</div>
              <div style={{ fontSize: 12.5, color: "#8792A8" }}>{r.pickup_area || r.phone_display}{r.return_set_at ? ` · Requested ${fmtDateTime(r.return_set_at)}` : ""}</div>
              <div style={{ marginTop: 10, display: "flex", gap: 10, alignItems: "center" }}>
                <Badge status={r.status} />
                {r.status === "ready" && (
                  <Button variant="primary" style={{ padding: "7px 14px", fontSize: 12.5 }} onClick={() => markDelivered(r)}>Mark Delivered</Button>
                )}
                {r.status !== "ready" && r.status !== "completed" && <span style={{ fontSize: 11.5, color: "#8792A8" }}>Waiting until ready</span>}
              </div>
            </div>
          ))}
        </div>
      )}
      </>
      )}
    </Section>
  );
}

/* ---------------- WORKERS ---------------- */

// Shared caller for the create-worker Edge Function's two actions (create /
// reset_password) — one place to keep the auth-header plumbing consistent.
// Shared caller for the create-worker Edge Function's two actions (create /
// reset_password). Deliberately wraps the whole request — including the
// fetch() call itself — in one try/catch: a raw network/CORS failure
// throws a bare browser TypeError whose message is literally "Failed to
// fetch", and previously that text leaked straight to the user unfiltered
// because only the "request succeeded but returned an error" branch below
// was being caught. This turns every failure mode into one clear message.
async function callWorkerFunction(payload) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Your session has expired. Please log out and log back in.");

  const baseUrl = (import.meta.env.VITE_SUPABASE_URL || "").replace(/\/+$/, ""); // trim any trailing slash before appending the path
  let res;
  try {
    res = await fetch(`${baseUrl}/functions/v1/create-worker`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify(payload),
    });
  } catch {
    // The fetch() call itself failed — a network problem, a CORS
    // rejection, or the function not existing/being deployed at all.
    throw new Error("Couldn't reach the worker-management service. Please check your connection, or confirm the create-worker Edge Function is deployed with CORS enabled.");
  }

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || `The server rejected the request (status ${res.status}). Please try again.`);
  }
  return body;
}

// Default staff password (set in Business Profile → Links) or one typed by the admin.
function PasswordChoice({ value, onChange }) {
  const [fallback, setFallback] = useState("");
  const [custom, setCustom] = useState(false);
  useEffect(() => {
    supabase.from("app_settings").select("value").eq("key", "staff_default_password").single().then(({ data }) => {
      if (data?.value) { setFallback(data.value); onChange(data.value); } else setCustom(true);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (own) => { setCustom(own); onChange(own ? "" : fallback); };
  return (
    <Field label="Password" required hint="At least 8 characters. Share it with the worker.">
      <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
        <Button variant={custom ? "subtle" : "primary"} disabled={!fallback} onClick={() => pick(false)} style={{ flex: 1, padding: "9px 6px", fontSize: 13 }}>Use default</Button>
        <Button variant={custom ? "primary" : "subtle"} onClick={() => pick(true)} style={{ flex: 1, padding: "9px 6px", fontSize: 13 }}>Type my own</Button>
      </div>
      <TextInput value={value} readOnly={!custom} onChange={(e) => onChange(e.target.value)} placeholder="Password" />
    </Field>
  );
}

function AddWorkerModal({ onClose, onCreated }) {
  const [form, setForm] = useState({ full_name: "", email: "", phone: "", role: "worker", temp_password: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  function set(k, v) { setForm((f) => ({ ...f, [k]: v })); }

  async function submit(e) {
    e.preventDefault();
    setErr("");
    if (!form.full_name.trim() || !form.email.trim() || form.temp_password.length < 8) {
      setErr("Full name, email, and a temporary password of at least 8 characters are required.");
      return;
    }
    setBusy(true);
    try {
      await callWorkerFunction({
        action: "create",
        full_name: form.full_name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim() || null,
        role: form.role,
        temp_password: form.temp_password,
      });
      onCreated(form);
      onClose();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()} style={{ position: "fixed", inset: 0, background: "rgba(16,42,114,0.4)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <form onSubmit={submit} role="dialog" aria-modal="true" style={{ background: "#fff", borderRadius: 16, width: "100%", maxWidth: 420, padding: 22, maxHeight: "88vh", overflowY: "auto" }}>
        <H2>Add staff</H2>
        {err && <div style={{ background: "#FCE8E8", color: "#B23131", padding: 10, borderRadius: 8, fontSize: 13, marginBottom: 12 }}>{err}</div>}
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Field label="Full name" required><TextInput value={form.full_name} onChange={(e) => set("full_name", e.target.value)} /></Field>
          <Field label="Email" required hint="Used to log in"><TextInput type="email" value={form.email} onChange={(e) => set("email", e.target.value)} /></Field>
          <Field label="Phone" hint="Optional"><TextInput value={form.phone} onChange={(e) => set("phone", e.target.value)} /></Field>
          <Field label="Role" required>
            <Select value={form.role} onChange={(e) => set("role", e.target.value)}>
              <option value="worker">Worker</option>
              <option value="manager">Manager</option>
            </Select>
          </Field>
          <PasswordChoice value={form.temp_password} onChange={(v) => set("temp_password", v)} />
        </div>
        <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
          <Button type="button" variant="secondary" full onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" variant="primary" full disabled={busy}>{busy ? "Creating…" : "Create account"}</Button>
        </div>
      </form>
    </div>
  );
}

function ResetPasswordModal({ worker, onClose, onDone }) {
  const [pwd, setPwd] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function submit(e) {
    e.preventDefault();
    setErr("");
    if (pwd.length < 8) { setErr("Password must be at least 8 characters."); return; }
    setBusy(true);
    try {
      await callWorkerFunction({ action: "reset_password", worker_id: worker.id, temp_password: pwd });
      onDone(pwd);
      onClose();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()} style={{ position: "fixed", inset: 0, background: "rgba(16,42,114,0.4)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <form onSubmit={submit} role="dialog" aria-modal="true" style={{ background: "#fff", borderRadius: 16, width: "100%", maxWidth: 380, padding: 22 }}>
        <H2>Reset Password</H2>
        <div style={{ fontSize: 13, color: "#6B7695", marginBottom: 14 }}>Set a new temporary password for {worker.full_name}. Share it with them directly — they should change it after logging in.</div>
        {err && <div style={{ background: "#FCE8E8", color: "#B23131", padding: 10, borderRadius: 8, fontSize: 13, marginBottom: 12 }}>{err}</div>}
        <PasswordChoice value={pwd} onChange={setPwd} />
        <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
          <Button type="button" variant="secondary" full onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" variant="primary" full disabled={busy}>{busy ? "Resetting…" : "Reset Password"}</Button>
        </div>
      </form>
    </div>
  );
}

function ConfirmDialog({ title, body, confirmLabel, onCancel, onConfirm, busy }) {
  return (
    <div role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onCancel()} style={{ position: "fixed", inset: 0, background: "rgba(16,42,114,0.4)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div role="dialog" aria-modal="true" style={{ background: "#fff", borderRadius: 16, width: "100%", maxWidth: 360, padding: 22 }}>
        <div style={{ fontWeight: 800, fontSize: 16, color: C.navy, marginBottom: 8 }}>{title}</div>
        <div style={{ fontSize: 13.5, color: "#6B7695", marginBottom: 20 }}>{body}</div>
        <div style={{ display: "flex", gap: 10 }}>
          <Button variant="secondary" full onClick={onCancel} disabled={busy}>Cancel</Button>
          <Button variant="danger" full onClick={onConfirm} disabled={busy}>{busy ? "Working…" : confirmLabel}</Button>
        </div>
      </div>
    </div>
  );
}

function WorkersTab({ profile, openId, onOpen, onBack, onOpenRequest }) {
  const [workers, setWorkers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState(null); // { worker, action: 'pause'|'reactivate' }
  const [resetTarget, setResetTarget] = useState(null); // worker
  const [success, setSuccess] = useState(null);
  const [version, setVersion] = useState(0);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from("profiles").select("*").in("role", ["worker", "manager"]).order("full_name");
    setWorkers(data || []);
    setLoading(false);
    setVersion((v) => v + 1);
  }, []);
  useEffect(() => { load(); }, [load]);

  // Deactivating never deletes the row — history (past requests, activity
  // log entries referencing this worker) stays intact; only is_active flips,
  // which RLS/dashboards use to stop new assignments and logins.
  async function setActive(worker, isActive) {
    setBusyId(worker.id);
    const { error } = await supabase.from("profiles").update({ is_active: isActive }).eq("id", worker.id);
    setBusyId(null);
    setConfirmTarget(null);
    if (!error) load();
  }

  if (loading) return <Spinner />;
  return (
    <Section style={openId ? { padding: 0 } : undefined}>
      {openId ? (
        <WorkerProfile id={openId} version={version} busy={busyId === openId} onBack={onBack} onOpenRequest={onOpenRequest} onSaved={load}
          onReset={setResetTarget} onToggle={(worker) => setConfirmTarget({ worker, action: worker.is_active ? "pause" : "reactivate" })} />
      ) : (
        <>
          <H2>Staff</H2>
          <AutoAssign />
          {profile.role === "admin" && <Button variant="primary" style={{ marginBottom: 16 }} onClick={() => setShowAdd(true)}>+ Add worker or manager</Button>}
          {workers.length === 0 ? (
            <EmptyState title="No staff yet" desc="Add your first worker to start assigning pickup and laundry tasks." />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {workers.map((w) => (
                <button key={w.id} onClick={() => onOpen(w.id)} style={{ ...rowButton, flexWrap: "nowrap" }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                    <Avatar name={w.full_name} size={42} />
                    <span style={{ minWidth: 0 }}>
                      <span style={{ display: "block", fontWeight: 700, color: C.navy, fontSize: 14 }}>{w.full_name}</span>
                      <span style={{ display: "block", fontSize: 12, color: "#8792A8" }}>{w.role} · {w.phone || "No phone"}</span>
                      <span style={{ display: "block", fontSize: 12, color: lastSeen(w.last_seen_at) === "Online now" ? "#0C7A3D" : "#8792A8" }}>Last seen: {lastSeen(w.last_seen_at)}</span>
                    </span>
                  </span>
                  <span style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                    <Badge status={w.is_active ? "confirmed" : "cancelled"} label={w.is_active ? "Active" : "Paused"} />
                    <ChevronRight size={17} color="#8792A8" />
                  </span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {showAdd && <AddWorkerModal onClose={() => setShowAdd(false)} onCreated={(w) => { load(); setSuccess({ title: "Account added", detail: `${w.full_name.trim()} can sign in at ${window.location.origin}/staff\n${w.email.trim()}\nPassword: ${w.temp_password}` }); }} />}
      {success && <Success {...success} onDone={() => setSuccess(null)} />}
      {resetTarget && <ResetPasswordModal worker={resetTarget} onClose={() => setResetTarget(null)} onDone={(password) => { load(); setSuccess({ title: "Password reset", detail: `${resetTarget.full_name}: ${password}` }); }} />}
      {confirmTarget && (
        <ConfirmDialog
          title={confirmTarget.action === "pause" ? "Pause Worker?" : "Reactivate Worker?"}
          body={confirmTarget.action === "pause"
            ? `${confirmTarget.worker.full_name} will no longer be able to log in or receive new assignments. Their account and history are kept.`
            : `${confirmTarget.worker.full_name} will regain access to log in and receive assignments.`}
          confirmLabel={confirmTarget.action === "pause" ? "Pause" : "Reactivate"}
          busy={busyId === confirmTarget.worker.id}
          onCancel={() => setConfirmTarget(null)}
          onConfirm={() => setActive(confirmTarget.worker, confirmTarget.action === "reactivate")}
        />
      )}
    </Section>
  );
}

/* ---------------- REVIEWS MODERATION ---------------- */
function ReviewsTab() {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");
  const load = useCallback(async () => {
    const { data } = await supabase.from("reviews").select("*").order("created_at", { ascending: false });
    setReviews(data || []);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function setStatus(id, status) {
    await supabase.from("reviews").update({ status, moderated_at: new Date().toISOString() }).eq("id", id);
    load();
  }

  const filtered = filter === "all" ? reviews : reviews.filter((r) => r.status === filter);
  if (loading) return <Spinner />;
  return (
    <Section>
      <H2>Reviews</H2>
      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        {["all", "published", "hidden", "removed"].map((f) => (
          <button key={f} onClick={() => setFilter(f)} style={{ padding: "7px 14px", borderRadius: 999, border: `1.5px solid ${filter === f ? C.royal : "#DDE4F0"}`, background: filter === f ? C.royal : "#fff", color: filter === f ? "#fff" : C.navy, fontWeight: 600, fontSize: 12.5, cursor: "pointer", textTransform: "capitalize" }}>{f}</button>
        ))}
      </div>
      {filtered.length === 0 ? <EmptyState title="No reviews here" /> : (
        <div className="row-list">
          {filtered.map((r) => (
            <div key={r.id} style={{ background: "#fff", border: "1px solid #E7ECF6", borderRadius: 12, padding: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                <div style={{ fontWeight: 700, color: C.navy, fontSize: 13.5 }}>{r.customer_name} · {r.rating}★</div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 11, color: "#A6AFC6" }}>{fmtDateTime(r.created_at)}</span>
                  <Badge status={r.status === "published" ? "completed" : r.status === "hidden" ? "processing" : "cancelled"} />
                </div>
              </div>
              <div style={{ fontSize: 13, color: "#4A5578", marginBottom: 10 }}>{r.review_text}</div>
              <div style={{ display: "flex", gap: 8 }}>
                {r.status !== "published" && <Button variant="secondary" style={{ padding: "6px 12px", fontSize: 12 }} onClick={() => setStatus(r.id, "published")}>Restore</Button>}
                {r.status !== "hidden" && <Button variant="subtle" style={{ padding: "6px 12px", fontSize: 12 }} onClick={() => setStatus(r.id, "hidden")}>Hide</Button>}
                {r.status !== "removed" && <Button variant="danger" style={{ padding: "6px 12px", fontSize: 12 }} onClick={() => setStatus(r.id, "removed")}>Remove</Button>}
              </div>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

/* ---------------- FEEDBACK & COMPLAINTS ---------------- */
function FeedbackTab() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");

  const load = useCallback(async () => {
    const { data } = await supabase.from("feedback_messages").select("*").order("created_at", { ascending: false });
    setItems(data || []);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function setStatus(id, status) {
    await supabase.from("feedback_messages").update({ status }).eq("id", id);
    load();
  }

  const filtered = filter === "all" ? items : items.filter((i) => i.status === filter);
  if (loading) return <Spinner />;
  return (
    <Section>
      <H2>Feedback & Complaints</H2>
      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        {["all", "new", "read", "resolved"].map((f) => (
          <button key={f} onClick={() => setFilter(f)} style={{ padding: "7px 14px", borderRadius: 999, border: `1.5px solid ${filter === f ? C.royal : "#DDE4F0"}`, background: filter === f ? C.royal : "#fff", color: filter === f ? "#fff" : C.navy, fontWeight: 600, fontSize: 12.5, cursor: "pointer", textTransform: "capitalize" }}>{f}</button>
        ))}
      </div>
      {filtered.length === 0 ? <EmptyState icon={Inbox} title="No messages here" /> : (
        <div className="row-list">
          {filtered.map((f) => (
            <div key={f.id} style={{ background: "#fff", border: f.message_type === "complaint" ? "1.5px solid #F3C7C7" : "1px solid #E7ECF6", borderRadius: 12, padding: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <span style={{ fontSize: 11, fontWeight: 800, textTransform: "uppercase", padding: "3px 8px", borderRadius: 999, background: f.message_type === "complaint" ? "#FCE8E8" : "#E4ECFF", color: f.message_type === "complaint" ? "#B23131" : C.royal }}>{f.message_type}</span>
                  <span style={{ fontWeight: 700, color: C.navy, fontSize: 14 }}>{f.name}</span>
                </div>
                <span style={{ fontSize: 11.5, color: "#A6AFC6" }}>{fmtDateTime(f.created_at)}</span>
              </div>
              {(f.phone || f.email) && <div style={{ fontSize: 12.5, color: "#8792A8", marginBottom: 6 }}>{f.phone || f.email}</div>}
              {f.related_request_number && <div style={{ fontSize: 12.5, color: "#8792A8", marginBottom: 6 }}>Re: {f.related_request_number}</div>}
              <p style={{ fontSize: 13.5, color: "#4A5578", marginBottom: 10 }}>{f.message}</p>
              <div style={{ display: "flex", gap: 8 }}>
                {f.status !== "read" && <Button variant="secondary" style={{ padding: "6px 12px", fontSize: 12 }} onClick={() => setStatus(f.id, "read")}>Mark Read</Button>}
                {f.status !== "resolved" && <Button variant="primary" style={{ padding: "6px 12px", fontSize: 12 }} onClick={() => setStatus(f.id, "resolved")}>Mark Resolved</Button>}
              </div>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

/* ---------------- LEGAL PAGES (Terms & Conditions, Privacy) ---------------- */
function LegalPagesTab() {
  const [pages, setPages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState({});
  const [saving, setSaving] = useState(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from("legal_pages").select("*").order("slug");
    setPages(data || []);
    const d = {};
    (data || []).forEach((p) => { d[p.slug] = p.content; });
    setDraft(d);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function publish(slug) {
    setSaving(slug);
    await supabase.from("legal_pages").update({ content: draft[slug], published_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("slug", slug);
    setSaving(null);
    load();
  }
  async function saveDraftOnly(slug) {
    setSaving(slug);
    await supabase.from("legal_pages").update({ content: draft[slug], updated_at: new Date().toISOString() }).eq("slug", slug);
    setSaving(null);
    load();
  }

  if (loading) return <Spinner />;
  return (
    <Section>
      <H2>Legal Pages</H2>
      {pages.map((p) => (
        <div key={p.slug} style={{ marginBottom: 30 }}>
          <div style={{ fontWeight: 700, color: C.navy, fontSize: 15, marginBottom: 4 }}>{p.title}</div>
          <div style={{ fontSize: 12, color: "#8792A8", marginBottom: 10 }}>
            {p.published_at ? `Published ${fmtDateTime(p.published_at)}` : "Not published yet"}
          </div>
          <TextArea value={draft[p.slug] ?? ""} onChange={(e) => setDraft((d) => ({ ...d, [p.slug]: e.target.value }))} style={{ minHeight: 160 }} />
          <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
            <Button variant="secondary" disabled={saving === p.slug} onClick={() => saveDraftOnly(p.slug)}>Save Draft</Button>
            <Button variant="primary" disabled={saving === p.slug} onClick={() => publish(p.slug)}>Publish Now</Button>
          </div>
        </div>
      ))}
    </Section>
  );
}

/* ---------------- BUSINESS SETTINGS ---------------- */
const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const DAY_LABELS = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };
const SOCIAL_PLATFORMS = ["facebook", "instagram", "tiktok", "whatsapp"];

const SETTINGS_SECTIONS = [
  { key: "business", label: "Business", icon: Building2, anim: "sp-pop", intro: "Your name, tagline and location.",
    fields: [["business_name", "Business name"], ["tagline", "Tagline"], ["address", "Address"], ["maps_url", "Google Maps URL"]] },
  { key: "contact", label: "Contact", icon: Phone, anim: "sp-ring", intro: "Used by every call, WhatsApp and email button on the site.",
    fields: [["phone", "Phone"], ["whatsapp_number", "WhatsApp number (07.. or 2547..)"], ["email", "Email"]] },
  { key: "hours", label: "Hours", icon: Clock, anim: "sp-turn", intro: "When customers can reach you." },
  { key: "social", label: "Social", icon: Share2, anim: "sp-pulse", intro: "Leave a box blank to hide that icon on the site." },
  { key: "links", label: "Links", icon: LinkIcon, anim: "sp-pop", intro: "Your app's links and the default passwords." },
  { key: "areas", label: "Areas", icon: MapPinOff, anim: "sp-ring", intro: "Block counties or constituencies you don't pick up from. Drop-off is not affected." },
];

function SettingsTab({ profile }) {
  const sections = SETTINGS_SECTIONS.filter((x) => profile.role === "admin" || !["links", "areas"].includes(x.key));
  const [settings, setSettings] = useState(null);
  const [socials, setSocials] = useState({}); // platform -> { url, is_active }
  const [section, setSection] = useState("business");
  const [status, setStatus] = useState({}); // section -> "saving" | "saved" | error text

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("business_settings").select("*").eq("id", 1).single();
      setSettings({ ...data, business_hours: data.business_hours || Object.fromEntries(DAY_KEYS.map((d) => [d, { closed: false, open: "08:00", close: "18:00" }])) });
      const { data: sl } = await supabase.from("social_links").select("*");
      const map = {};
      (sl || []).forEach((row) => { map[row.platform] = { url: row.url, is_active: row.is_active }; });
      setSocials(map);
    })();
  }, []);
  if (!settings) return <Spinner />;

  function setHour(day, field, value) {
    setSettings((s) => ({ ...s, business_hours: { ...s.business_hours, [day]: { ...s.business_hours[day], [field]: value } } }));
  }

  const current = SETTINGS_SECTIONS.find((x) => x.key === section);
  const state = status[section];

  async function saveSocials() {
    for (const platform of SOCIAL_PLATFORMS) {
      const url = socials[platform]?.url?.trim();
      const { error } = url
        ? await supabase.from("social_links").upsert({ platform, url, is_active: socials[platform].is_active !== false })
        : await supabase.from("social_links").delete().eq("platform", platform);
      if (error) return error;
    }
    return null;
  }

  // Each submenu saves only its own fields.
  async function save() {
    const key = section;
    setStatus((s) => ({ ...s, [key]: "saving" }));
    let error;
    if (key === "social") {
      error = await saveSocials();
    } else {
      const names = key === "hours" ? ["business_hours"] : current.fields.map(([k]) => k);
      ({ error } = await supabase.from("business_settings").update(Object.fromEntries(names.map((k) => [k, settings[k]]))).eq("id", 1));
    }
    setStatus((s) => ({ ...s, [key]: error ? error.message : "saved" }));
    if (!error) setTimeout(() => setStatus((s) => ({ ...s, [key]: s[key] === "saved" ? null : s[key] })), 2200);
  }

  const Icon = current.icon;
  return (
    <Section>
      <H2>Business Profile</H2>
      <div className="sp-layout">
        <div className="sp-tabs" role="tablist">
          {sections.map(({ key, label, icon: TabIcon }) => (
            <button key={key} type="button" role="tab" aria-selected={section === key} className="sp-tab" onClick={() => setSection(key)}>
              <TabIcon size={18} />{label}
            </button>
          ))}
        </div>

        <div key={section} className={`sp-panel sp-${section}`}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
            <div className="sp-badge"><span className={current.anim}><Icon size={22} color="#fff" /></span></div>
            <div style={{ fontSize: 13, color: "#6B7695" }}>{current.intro}</div>
          </div>

          {section === "links" && <LinksSettings />}
          {section === "areas" && <AreaSettings />}

          <div className="sp-fields">
          {current.fields?.map(([k, label]) => (
            <Field label={label} key={k}>
              <TextInput value={settings[k] || ""} onChange={(e) => setSettings((s) => ({ ...s, [k]: e.target.value }))} />
            </Field>
          ))}

          {section === "hours" && DAY_KEYS.map((d) => {
            const day = settings.business_hours[d] || {};
            return (
              <div key={d} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, marginBottom: 10 }}>
                <div style={{ width: 90, fontSize: 13, fontWeight: 600, color: C.navy }}>{DAY_LABELS[d]}</div>
                <button
                  type="button"
                  onClick={() => setHour(d, "closed", !day.closed)}
                  style={{ fontSize: 11.5, fontWeight: 700, padding: "5px 10px", borderRadius: 999, border: "none", cursor: "pointer", background: day.closed ? "#FCE8E8" : "#E4F9EC", color: day.closed ? "#B23131" : "#0C7A3D" }}
                >
                  {day.closed ? "Closed" : "Open"}
                </button>
                {!day.closed && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flex: "1 1 200px" }}>
                    <TextInput type="time" aria-label={`${DAY_LABELS[d]} opens`} value={day.open || "08:00"} onChange={(e) => setHour(d, "open", e.target.value)} />
                    <span style={{ fontSize: 12, color: "#8792A8" }}>to</span>
                    <TextInput type="time" aria-label={`${DAY_LABELS[d]} closes`} value={day.close || "18:00"} onChange={(e) => setHour(d, "close", e.target.value)} />
                  </div>
                )}
              </div>
            );
          })}

          {section === "social" && SOCIAL_PLATFORMS.map((platform) => (
            <Field label={platform[0].toUpperCase() + platform.slice(1)} key={platform}>
              <TextInput
                value={socials[platform]?.url || ""}
                onChange={(e) => setSocials((s) => ({ ...s, [platform]: { ...s[platform], url: e.target.value, is_active: true } }))}
                placeholder="https://..."
              />
            </Field>
          ))}

          </div>

          {state && state !== "saving" && state !== "saved" && <div style={{ color: "#B23131", fontSize: 13, marginBottom: 10 }}>Not saved: {state}</div>}
          {section !== "links" && section !== "areas" && <Button variant="primary" full disabled={state === "saving"} onClick={save} style={state === "saved" ? { background: "#0C7A3D" } : undefined}>
            {state === "saving" ? <><Loader2 size={16} className="spin" /> Saving…</>
              : state === "saved" ? <span className="sp-done"><Check size={16} /> {current.label} saved</span>
              : <><Icon size={16} /> Save {current.label}</>}
          </Button>}
        </div>
      </div>
      <style>{`
        .sp-tabs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; background: #EEF2F7; padding: 4px; border-radius: 14px; margin-bottom: 18px; }
        .sp-tab { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 9px 2px; border: none; border-radius: 11px; background: transparent; color: #6B7695; font: 700 12px 'Inter', sans-serif; cursor: pointer; transition: background .2s, color .2s, box-shadow .2s; }
        .sp-tab[aria-selected="true"] { background: #fff; color: #0638B8; box-shadow: 0 3px 10px rgba(16,42,114,0.12); }
        .sp-panel { animation: sp-in .3s ease both; min-width: 0; }
        .sp-layout { max-width: 560px; container-type: inline-size; }
        @media (min-width: 900px) {
          .sp-layout { max-width: 1000px; }
          .sp-tabs { grid-template-columns: repeat(6, 1fr); }
          .sp-panel { background: #fff; border: 1px solid #E7ECF6; border-radius: 18px; padding: 24px; }
          .sp-hours .sp-fields, .sp-business .sp-fields, .sp-contact .sp-fields, .sp-social .sp-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); column-gap: 20px; }
          .sp-panel > button { max-width: 320px; }
        }
        .sp-badge { flex-shrink: 0; width: 46px; height: 46px; border-radius: 14px; display: flex; align-items: center; justify-content: center; background: linear-gradient(135deg, #075FE5, #102A72); }
        .sp-badge span, .sp-done { display: inline-flex; align-items: center; gap: 8px; }
        .sp-pop { animation: sp-pop .6s ease; }
        .sp-ring { animation: sp-ring .9s ease; }
        .sp-turn { animation: sp-turn .9s ease; }
        .sp-pulse { animation: sp-pulse .7s ease 2; }
        .sp-done { animation: sp-pop .4s ease; }
        @keyframes sp-in { from { opacity: 0; transform: translateX(14px); } to { opacity: 1; transform: none; } }
        @keyframes sp-pop { 0% { transform: scale(.4); } 70% { transform: scale(1.18); } 100% { transform: scale(1); } }
        @keyframes sp-ring { 0%, 100% { transform: rotate(0); } 15%, 45%, 75% { transform: rotate(18deg); } 30%, 60% { transform: rotate(-18deg); } }
        @keyframes sp-turn { from { transform: rotate(-360deg); } to { transform: rotate(0); } }
        @keyframes sp-pulse { 50% { transform: scale(1.25); } }
      `}</style>
    </Section>
  );
}

/* ---------------- ACTIVITY LOG ---------------- */
const ACTIVITY_CATEGORIES = {
  "Requests": ["request_status_changed", "marked_collected", "marked_delivered"],
  "Payments": ["payment_marked_paid", "payment_marked_unpaid"],
  "Workers": ["worker_created", "worker_password_reset", "reset_password", "worker_assigned", "pause", "reactivate"],
  "Other": [], // catch-all for anything not in the lists above
};
function categoryOf(action) {
  for (const [cat, actions] of Object.entries(ACTIVITY_CATEGORIES)) {
    if (actions.includes(action)) return cat;
  }
  return "Other";
}

function ActivityTab() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState("all");
  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("activity_logs").select("*").order("created_at", { ascending: false }).limit(200);
      setLogs(data || []);
      setLoading(false);
    })();
  }, []);
  if (loading) return <Spinner />;
  const filtered = category === "all" ? logs : logs.filter((l) => categoryOf(l.action) === category);
  return (
    <Section>
      <H2>Activity Log</H2>
      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        {["all", ...Object.keys(ACTIVITY_CATEGORIES)].map((c) => (
          <button key={c} onClick={() => setCategory(c)} style={{ padding: "7px 14px", borderRadius: 999, border: `1.5px solid ${category === c ? C.royal : "#DDE4F0"}`, background: category === c ? C.royal : "#fff", color: category === c ? "#fff" : C.navy, fontWeight: 600, fontSize: 12.5, cursor: "pointer", textTransform: "capitalize" }}>{c}</button>
        ))}
      </div>
      {filtered.length === 0 ? <EmptyState title="No activity recorded here" /> : (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {filtered.map((l) => (
            <div key={l.id} style={{ fontSize: 13, color: "#4A5578", padding: "8px 0", borderBottom: "1px solid #F0F3FA", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 10.5, fontWeight: 800, color: C.royal, background: C.paleBlue, padding: "2px 8px", borderRadius: 999, textTransform: "uppercase" }}>{categoryOf(l.action)}</span>
              <span style={{ fontWeight: 700, color: C.navy }}>{l.actor_label || "System"}</span> — {l.action.replace(/_/g, " ")}
              <span style={{ color: "#8792A8", marginLeft: "auto", fontSize: 11.5 }}>{fmtDateTime(l.created_at)}</span>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}
