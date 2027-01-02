// Staff time, work history, own profile and the team view.
import React, { useCallback, useEffect, useState } from "react";
import { Coffee, Play, KeyRound, ArrowLeft, ChevronRight, X } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { C, STATUS_LABEL, fmtDate, fmtDateTime, lastSeen } from "../lib/constants";
import { Button, Section, H2, Badge, Field, TextInput, Spinner, EmptyState, Avatar } from "./UI";

const card = { background: "#fff", border: "1px solid #E7ECF6", borderRadius: 16, padding: 16, marginBottom: 12 };
const line = { display: "flex", justifyContent: "space-between", gap: 12, padding: "9px 0", borderBottom: "1px solid #F0F3FA", fontSize: 13.5 };
const DAYS = [[1, "Mon"], [2, "Tue"], [3, "Wed"], [4, "Thu"], [5, "Fri"], [6, "Sat"], [0, "Sun"]];
export const STATE = { working: ["Working", "#E4F9EC", "#0C7A3D"], break: ["On break", "#FFF6D8", "#8A6D00"], off: ["Day off", "#EEF2F7", "#4A5578"], paused: ["Paused", "#FCE8E8", "#B23131"] };

export function StatePill({ state }) {
  const [label, bg, fg] = STATE[state] || STATE.working;
  return <span style={{ background: bg, color: fg, borderRadius: 999, padding: "4px 11px", fontSize: 12, fontWeight: 800, whiteSpace: "nowrap" }}>{label}</span>;
}

// One person's record. Leave id out for your own.
export function useStaffRecord(id) {
  const [record, setRecord] = useState(undefined);
  const load = useCallback(async () => {
    const { data } = await supabase.rpc("staff_record", { p_id: id || null });
    setRecord(data && data.id ? data : null);
  }, [id]);
  useEffect(() => { load(); }, [load]);
  return [record, load];
}

const length = (from, to) => {
  const minutes = Math.max(0, Math.round((new Date(to) - new Date(from)) / 60000));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};
const time = (at) => new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" });

function Tabs({ tabs, value, onChange }) {
  return (
    <div style={{ display: "flex", gap: 6, marginBottom: 12, maxWidth: 520 }}>
      {tabs.map(([key, label]) => <Button key={key} variant={value === key ? "primary" : "subtle"} onClick={() => onChange(key)} style={{ flex: 1, padding: "9px 4px", fontSize: 13 }}>{label}</Button>)}
    </div>
  );
}

export function TimeRecord({ record }) {
  return (
    <div className="card-grid" style={{ alignItems: "start" }}>
      <div style={card}>
        <b style={{ color: C.navy, fontSize: 14 }}>Sign in and sign out</b>
        {record.sessions.length === 0 && <div style={{ fontSize: 13, color: "#8792A8", marginTop: 8 }}>Nothing recorded yet.</div>}
        {record.sessions.map((s) => {
          const end = s.signed_out_at || s.last_active_at;
          const live = !s.signed_out_at && Date.now() - new Date(s.last_active_at) < 5 * 60000;
          return (
            <div key={s.signed_in_at} style={line}>
              <span style={{ color: C.navy }}><b>{fmtDate(s.signed_in_at)}</b><br /><span style={{ color: "#8792A8", fontSize: 12.5 }}>In {time(s.signed_in_at)} · {live ? "still in" : `${s.signed_out_at ? "Out" : "Last active"} ${time(end)}`}</span></span>
              <span style={{ color: C.navy, fontWeight: 700, whiteSpace: "nowrap" }}>{length(s.signed_in_at, end)}</span>
            </div>
          );
        })}
      </div>
      <div style={card}>
        <b style={{ color: C.navy, fontSize: 14 }}>Breaks</b>
        {record.breaks.length === 0 && <div style={{ fontSize: 13, color: "#8792A8", marginTop: 8 }}>No breaks taken.</div>}
        {record.breaks.map((b) => (
          <div key={b.started_at} style={line}>
            <span style={{ color: C.navy }}>{fmtDate(b.started_at)} · {time(b.started_at)}{b.note ? ` · ${b.note}` : ""}</span>
            <span style={{ color: "#8792A8", whiteSpace: "nowrap" }}>{b.ended_at ? length(b.started_at, b.ended_at) : "now"}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// Weekly days off and single dates. Read only unless can_manage.
export function DaysOff({ record, onChanged }) {
  const [day, setDay] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const edit = record.can_manage;

  async function run(name, args) {
    const { data, error: failed } = await supabase.rpc(name, args);
    setError(failed?.message || (data === "ok" ? "" : data));
    await onChanged();
    return !failed && data === "ok";
  }
  const toggle = (d) => run("set_off_days", { p_id: record.id, p_days: record.off_days.includes(d) ? record.off_days.filter((x) => x !== d) : [...record.off_days, d] });

  return (
    <div style={{ ...card, maxWidth: 520 }}>
      <b style={{ color: C.navy, fontSize: 14 }}>Weekly days off</b>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 5, margin: "10px 0 16px" }}>
        {DAYS.map(([d, label]) => {
          const on = record.off_days.includes(d);
          return <button key={d} type="button" aria-pressed={on} disabled={!edit} onClick={() => toggle(d)} style={{ border: "none", borderRadius: 9, padding: "9px 0", fontWeight: 700, fontSize: 12, cursor: edit ? "pointer" : "default", background: on ? C.royal : "#EEF2F7", color: on ? "#fff" : C.navy }}>{label}</button>;
        })}
      </div>
      <b style={{ color: C.navy, fontSize: 14 }}>Other days off</b>
      {record.leave.length === 0 && <div style={{ fontSize: 13, color: "#8792A8", marginTop: 8 }}>None coming up.</div>}
      {record.leave.map((l) => (
        <div key={l.day} style={{ ...line, alignItems: "center" }}>
          <span style={{ color: C.navy }}>{fmtDate(`${l.day}T12:00:00`)}{l.note ? ` · ${l.note}` : ""}</span>
          {edit && <button type="button" aria-label={`Remove ${l.day}`} onClick={() => run("set_leave", { p_id: record.id, p_day: l.day, p_on: false })} className="sheet-x"><X size={14} /></button>}
        </div>
      ))}
      {edit && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
          <div style={{ flex: "1 1 180px" }}><TextInput type="date" aria-label="Day off" min={new Date().toISOString().slice(0, 10)} value={day} onChange={(e) => setDay(e.target.value)} /></div>
          <TextInput aria-label="Reason" value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} placeholder="Reason (optional)" style={{ flex: "2 1 160px", width: "auto" }} />
          <Button variant="secondary" disabled={!day} onClick={async () => { if (await run("set_leave", { p_id: record.id, p_day: day, p_on: true, p_note: note })) { setDay(""); setNote(""); } }}>Add day off</Button>
        </div>
      )}
      {error && <div role="status" style={{ color: "#B23131", fontSize: 13, marginTop: 8 }}>{error}</div>}
    </div>
  );
}

function Work({ record, onOpen }) {
  const [days, setDays] = useState(7);
  const since = days ? Date.now() - days * 86400000 : 0;
  const jobs = record.jobs.filter((j) => new Date(j.completed_at || j.created_at) >= since);
  const worked = record.sessions.filter((s) => new Date(s.signed_in_at) >= since)
    .reduce((sum, s) => sum + (new Date(s.signed_out_at || s.last_active_at) - new Date(s.signed_in_at)), 0);
  const stats = [["Jobs", jobs.length], ["Completed", jobs.filter((j) => j.status === "completed").length], ["Pickups", jobs.filter((j) => j.collected).length],
    ["Deliveries", jobs.filter((j) => j.delivered).length], ["Hours", (worked / 3600000).toFixed(1)]];
  return (
    <>
      <Tabs tabs={[[7, "7 days"], [30, "30 days"], [0, "All"]]} value={days} onChange={setDays} />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(90px,1fr))", gap: 8, marginBottom: 12 }}>
        {stats.map(([label, value]) => (
          <div key={label} style={{ ...card, marginBottom: 0, padding: 10, textAlign: "center" }}>
            <div style={{ fontWeight: 800, fontSize: 20, color: C.navy }}>{value}</div>
            <div style={{ fontSize: 11, color: "#8792A8", fontWeight: 700 }}>{label}</div>
          </div>
        ))}
      </div>
      {jobs.length === 0 ? <EmptyState title="No jobs in this period" /> : (
        <div className="card-grid">
          {jobs.map((j) => (
            <button key={j.id} type="button" onClick={() => onOpen(j.id)} style={{ ...card, width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, textAlign: "left", cursor: "pointer" }}>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: "block", fontWeight: 700, fontSize: 14, color: C.navy }}>{j.customer_name}</span>
                <span style={{ fontSize: 12, color: "#8792A8" }}>{j.public_request_number} · {fmtDate(j.created_at)}</span>
              </span>
              <Badge status={j.status} />
            </button>
          ))}
        </div>
      )}
    </>
  );
}

export function WorkHistory({ onOpen }) {
  const [record] = useStaffRecord();
  const [tab, setTab] = useState("work");
  if (record === undefined) return <Spinner />;
  if (!record) return <Section><EmptyState title="Couldn't load your history" /></Section>;
  return (
    <Section>
      <H2>History</H2>
      <Tabs tabs={[["work", "My work"], ["time", "Time"], ["actions", "Actions"]]} value={tab} onChange={setTab} />
      {tab === "work" && <Work record={record} onOpen={onOpen} />}
      {tab === "time" && <TimeRecord record={record} />}
      {tab === "actions" && (record.activity.length === 0 ? <EmptyState title="Nothing yet" /> : (
        <div style={{ ...card, maxWidth: 640 }}>
          {record.activity.map((a, i) => (
            <div key={i} style={line}>
              <span style={{ color: C.navy }}>{a.action.replace(/_/g, " ")}</span>
              <span style={{ color: "#8792A8", fontSize: 12, whiteSpace: "nowrap" }}>{fmtDateTime(a.created_at)}</span>
            </div>
          ))}
        </div>
      ))}
    </Section>
  );
}

export function MyProfile({ onPassword }) {
  const [record, load] = useStaffRecord();
  const [form, setForm] = useState(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (record && !form) setForm({ name: record.full_name || "", phone: record.phone || "", emergency: record.emergency_contact || "", address: record.address || "" });
  }, [record, form]);
  if (record === undefined) return <Spinner />;
  if (!record || !form) return <Section><EmptyState title="Couldn't load your profile" /></Section>;
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setMessage(""); };
  const admin = record.role === "admin";
  const onBreak = record.state === "break";

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    const { data, error } = await supabase.rpc("update_my_profile", { p_name: form.name, p_phone: form.phone, p_emergency: form.emergency, p_address: form.address });
    setBusy(false);
    setMessage(error ? error.message : data === "ok" ? "✓ Saved" : data);
    if (!error && data === "ok") load();
  }
  async function toggleBreak(note) {
    setBusy(true);
    const { error } = await supabase.rpc("set_break", { p_on: !onBreak, p_note: note });
    setBusy(false);
    if (error) setMessage(error.message);
    load();
  }

  return (
    <Section style={{ padding: "16px 16px 48px", background: C.paleBlue, minHeight: "100%" }}>
      <div className="profile-grid">
        <div>
          <div style={card}>
            <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
              <Avatar name={record.full_name} size={64} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: 19, color: C.navy }}>{record.full_name}</div>
                <div style={{ fontSize: 12.5, color: "#8792A8", overflowWrap: "anywhere" }}>{record.role} · {record.email}</div>
                <div style={{ marginTop: 6 }}><StatePill state={record.state} /></div>
              </div>
            </div>
            {!admin && (
              <div style={{ marginTop: 14 }}>
                {onBreak ? <Button variant="primary" full disabled={busy} onClick={() => toggleBreak()}><Play size={15} /> Back to work</Button> : (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {["Short break", "Lunch", "Prayer", "Errand"].map((note) => (
                      <Button key={note} variant="subtle" disabled={busy || record.state !== "working"} onClick={() => toggleBreak(note)} style={{ flex: "1 1 40%", padding: "9px 6px", fontSize: 13 }}><Coffee size={14} /> {note}</Button>
                    ))}
                  </div>
                )}
                <div style={{ fontSize: 12, color: "#8792A8", marginTop: 8 }}>On a break you don't get new jobs automatically.</div>
              </div>
            )}
          </div>
          <form onSubmit={save} style={card}>
            <Field label="Name" required><TextInput value={form.name} onChange={set("name")} /></Field>
            <Field label="Phone"><TextInput value={form.phone} inputMode="tel" onChange={set("phone")} /></Field>
            <Field label="Where you live"><TextInput value={form.address} onChange={set("address")} /></Field>
            <Field label="Emergency contact" hint="Name and phone number"><TextInput value={form.emergency} onChange={set("emergency")} /></Field>
            {message && <div role="status" style={{ fontSize: 13, marginBottom: 10, color: message.startsWith("✓") ? "#0C7A3D" : "#B23131" }}>{message}</div>}
            <Button type="submit" variant="primary" full disabled={busy}>Save changes</Button>
            <Button variant="secondary" full onClick={onPassword} style={{ marginTop: 8 }}><KeyRound size={15} /> Change password</Button>
          </form>
        </div>
        <div>
          {!admin && <DaysOff record={{ ...record, can_manage: false }} onChanged={load} />}
          <TimeRecord record={record} />
        </div>
      </div>
    </Section>
  );
}

// For managers the admin has allowed: who is in, and their days off.
export function TeamTab({ onOpen }) {
  const [team, setTeam] = useState(null);
  const [id, setId] = useState(null);
  const load = useCallback(() => supabase.rpc("team_overview").then(({ data }) => setTeam(Array.isArray(data) ? data : [])), []);
  useEffect(() => { load(); }, [load]);
  if (id) return <Member id={id} onBack={() => { setId(null); load(); }} onOpen={onOpen} />;
  if (!team) return <Spinner />;
  return (
    <Section>
      <H2>Team</H2>
      {team.length === 0 && <EmptyState title="No staff yet" />}
      <div className="card-grid">
        {team.map((p) => (
          <button key={p.id} type="button" onClick={() => setId(p.id)} style={{ ...card, width: "100%", display: "flex", alignItems: "center", gap: 12, textAlign: "left", cursor: "pointer" }}>
            <Avatar name={p.full_name} size={42} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", fontWeight: 700, fontSize: 14, color: C.navy }}>{p.full_name}</span>
              <span style={{ fontSize: 12, color: "#8792A8" }}>{p.role} · {p.open_jobs} open · {lastSeen(p.last_seen_at)}</span>
            </span>
            <StatePill state={p.state} />
            <ChevronRight size={16} color="#8792A8" />
          </button>
        ))}
      </div>
    </Section>
  );
}

function Member({ id, onBack, onOpen }) {
  const [record, load] = useStaffRecord(id);
  const [tab, setTab] = useState("off");
  if (record === undefined) return <Spinner />;
  return (
    <Section>
      <Button variant="subtle" onClick={onBack} style={{ padding: "8px 13px", fontSize: 13, marginBottom: 14 }}><ArrowLeft size={15} /> Back</Button>
      {!record ? <EmptyState title="Not found" /> : (
        <>
          <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 14, flexWrap: "wrap" }}>
            <Avatar name={record.full_name} size={52} />
            <div><div style={{ fontWeight: 800, fontSize: 18, color: C.navy }}>{record.full_name}</div><div style={{ fontSize: 12.5, color: "#8792A8" }}>{record.phone || record.role}</div></div>
            <StatePill state={record.state} />
          </div>
          <Tabs tabs={[["off", "Days off"], ["time", "Time"], ["work", "Work"]]} value={tab} onChange={setTab} />
          {tab === "off" && <DaysOff record={record} onChanged={load} />}
          {tab === "time" && <TimeRecord record={record} />}
          {tab === "work" && <Work record={record} onOpen={onOpen} />}
        </>
      )}
    </Section>
  );
}
