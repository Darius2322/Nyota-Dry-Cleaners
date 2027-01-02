// The app's own dropdowns, tick boxes, date and time pickers and dialogs,
// used in place of the browser's built-in ones.
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check as CheckIcon, ChevronDown, ChevronLeft, ChevronRight, Calendar, Clock, Minus } from "lucide-react";
import { C } from "../lib/constants";

const field = {
  width: "100%", padding: "12px 14px", borderRadius: 10, border: "1.5px solid #DDE4F0", background: "#fff",
  font: "500 14.5px 'Inter', sans-serif", color: C.navy, cursor: "pointer", textAlign: "left",
  display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8,
};
const pad = (n) => String(n).padStart(2, "0");

// A panel under its button on wide screens, a sheet from the bottom on phones.
function Popup({ anchor, onClose, label, width, children }) {
  const panel = useRef(null);
  const [place, setPlace] = useState(null);
  const wide = window.innerWidth >= 700;

  useLayoutEffect(() => {
    if (!wide || !anchor.current) return;
    const r = anchor.current.getBoundingClientRect();
    const w = Math.max(width || r.width, 220);
    const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
    const below = window.innerHeight - r.bottom - 12;
    const up = below < 260 && r.top > below;
    setPlace({ width: w, left, ...(up ? { bottom: window.innerHeight - r.top + 6, maxHeight: Math.min(r.top - 14, 420) } : { top: r.bottom + 6, maxHeight: Math.min(below, 420) }) });
  }, [anchor, wide, width]);

  useEffect(() => {
    const back = anchor.current;
    const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    document.addEventListener("keydown", onKey, true);
    (panel.current?.querySelector("[data-first]") || panel.current)?.focus();
    window.addEventListener("resize", onClose);
    return () => { document.removeEventListener("keydown", onKey, true); window.removeEventListener("resize", onClose); back?.focus({ preventScroll: true }); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // events bubble through portals, so stop them here or a tap would also hit the row or label around the button
  return createPortal(
    <div role="presentation" onClick={(e) => { e.stopPropagation(); e.preventDefault(); if (e.target === e.currentTarget) onClose(); }} onMouseDown={(e) => e.stopPropagation()}
      style={{ position: "fixed", inset: 0, zIndex: 500, background: wide ? "transparent" : "rgba(16,42,114,0.4)" }}>
      <div ref={panel} role="dialog" aria-label={label} tabIndex={-1} className="pop"
        style={{
          position: "fixed", background: "#fff", display: "flex", flexDirection: "column", overflow: "hidden", outline: "none",
          boxShadow: "0 14px 44px rgba(16,42,114,0.24)", border: "1px solid #E7ECF6",
          ...(wide ? { borderRadius: 14, visibility: place ? "visible" : "hidden", ...place }
            : { left: 0, right: 0, bottom: 0, borderRadius: "18px 18px 0 0", maxHeight: "75vh", paddingBottom: 8 }),
        }}>
        {!wide && label && <div style={{ padding: "14px 18px 8px", fontWeight: 800, color: C.navy }}>{label}</div>}
        {children}
      </div>
    </div>, document.body);
}

function readOptions(children, out = []) {
  React.Children.forEach(children, (child) => {
    if (!child) return;
    if (child.type === React.Fragment || child.type === "optgroup") return readOptions(child.props.children, out);
    if (child.type !== "option") return;
    const text = React.Children.toArray(child.props.children).join("");
    out.push({ value: String(child.props.value ?? text), text, disabled: !!child.props.disabled });
  });
  return out;
}

// Takes <option> children like a normal select, and onChange(e) with e.target.value.
export function Select({ value, onChange, children, disabled, style, "aria-label": label }) {
  const anchor = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const options = readOptions(children);
  const current = options.find((o) => o.value === String(value ?? "")) || options[0];
  const shown = options.filter((o) => o.text.toLowerCase().includes(query.trim().toLowerCase()));
  const close = () => { setOpen(false); setQuery(""); };

  function arrows(e) {
    if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
    e.preventDefault();
    const items = [...e.currentTarget.querySelectorAll("[role=option]:not(:disabled)")];
    const at = items.indexOf(document.activeElement);
    items[(at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  }

  return (
    <>
      <button ref={anchor} type="button" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-label={label} disabled={disabled}
        onClick={() => setOpen(true)} style={{ ...field, ...(disabled ? { opacity: 0.6, cursor: "not-allowed" } : {}), ...style }}>
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{current?.text || "Select…"}</span>
        <ChevronDown size={16} color="#8792A8" style={{ flexShrink: 0 }} />
      </button>
      {open && (
        <Popup anchor={anchor} onClose={close} label={label || "Choose"}>
          {options.length > 8 && <input aria-label="Search options" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search…"
            style={{ border: "none", borderBottom: "1px solid #EDF1F8", padding: "12px 16px", font: "500 14.5px 'Inter', sans-serif", color: C.navy, outline: "none" }} />}
          <div role="listbox" onKeyDown={arrows} style={{ overflowY: "auto", padding: 6 }}>
            {shown.length === 0 && <div style={{ padding: 12, fontSize: 13, color: "#8792A8" }}>No matches</div>}
            {shown.map((o) => {
              const on = o.value === current?.value;
              return (
                <button key={o.value} type="button" role="option" aria-selected={on} data-first={on ? "" : undefined} disabled={o.disabled} className="opt"
                  onClick={() => { close(); if (!on) onChange?.({ target: { value: o.value } }); }}
                  style={{ display: "flex", width: "100%", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "11px 12px", border: "none", borderRadius: 9, cursor: "pointer", textAlign: "left", font: `${on ? 700 : 500} 14px 'Inter', sans-serif`, color: on ? C.royal : C.navy, background: on ? "#EEF4FF" : "transparent" }}>
                  {o.text}{on && <CheckIcon size={15} />}
                </button>
              );
            })}
          </div>
        </Popup>
      )}
    </>
  );
}

// onChange(e) with e.target.checked
export function Check({ checked, partly = false, onChange, disabled, color = C.royal, size = 22, "aria-label": label }) {
  const on = checked || partly;
  return (
    <button type="button" role="checkbox" aria-checked={partly ? "mixed" : !!checked} aria-label={label} disabled={disabled}
      onClick={(e) => { e.stopPropagation(); onChange?.({ target: { checked: !checked } }); }}
      style={{ width: size, height: size, flexShrink: 0, padding: 0, borderRadius: 7, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", border: `2px solid ${on ? color : "#C5CDE0"}`, background: on ? color : "#fff", opacity: disabled ? 0.6 : 1, transition: "background .15s, border-color .15s" }}>
      {checked ? <CheckIcon size={size - 7} color="#fff" strokeWidth={3} /> : partly ? <Minus size={size - 7} color="#fff" strokeWidth={3} /> : null}
    </button>
  );
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const arrow = { border: "none", background: "#EEF2F7", borderRadius: 9, width: 34, height: 34, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: C.navy };

export function DateInput({ value, onChange, min, disabled, style, placeholder = "Choose a date", "aria-label": label }) {
  const anchor = useRef(null);
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(null);
  function show() {
    const d = new Date(`${value || min || new Date().toISOString().slice(0, 10)}T12:00:00`);
    setMonth({ y: d.getFullYear(), m: d.getMonth() });
    setOpen(true);
  }
  const step = (n) => setMonth(({ y, m }) => { const d = new Date(y, m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  const text = value ? new Date(`${value}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : placeholder;
  return (
    <>
      <button ref={anchor} type="button" aria-label={label || placeholder} disabled={disabled} onClick={show} style={{ ...field, ...style, color: value ? C.navy : "#8792A8" }}>
        {text}<Calendar size={16} color="#8792A8" />
      </button>
      {open && (
        <Popup anchor={anchor} onClose={() => setOpen(false)} label="Date" width={300}>
          <div style={{ padding: 12, overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <button type="button" aria-label="Previous month" onClick={() => step(-1)} style={arrow}><ChevronLeft size={17} /></button>
              <b style={{ color: C.navy, fontSize: 14 }}>{MONTHS[month.m]} {month.y}</b>
              <button type="button" aria-label="Next month" onClick={() => step(1)} style={arrow}><ChevronRight size={17} /></button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 3, textAlign: "center" }}>
              {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => <span key={d} style={{ fontSize: 11, fontWeight: 700, color: "#8792A8", padding: 4 }}>{d}</span>)}
              {Array.from({ length: (new Date(month.y, month.m, 1).getDay() + 6) % 7 }, (_, i) => <span key={`gap${i}`} />)}
              {Array.from({ length: new Date(month.y, month.m + 1, 0).getDate() }, (_, i) => {
                const day = iso(month.y, month.m, i + 1);
                const off = min && day < min;
                return (
                  <button key={day} type="button" disabled={off} aria-label={day} aria-pressed={day === value} onClick={() => { setOpen(false); onChange?.({ target: { value: day } }); }}
                    style={{ border: "none", borderRadius: 9, padding: "9px 0", cursor: off ? "default" : "pointer", font: "600 13px 'Inter', sans-serif", background: day === value ? C.royal : "transparent", color: day === value ? "#fff" : off ? "#C5CDE0" : C.navy }}>{i + 1}</button>
                );
              })}
            </div>
          </div>
        </Popup>
      )}
    </>
  );
}

function Wheel({ label, values, value, onPick }) {
  const list = useRef(null);
  useEffect(() => { list.current?.querySelector("[aria-pressed=true]")?.scrollIntoView({ block: "center" }); }, []);
  return (
    <div style={{ flex: 1 }}>
      <div style={{ textAlign: "center", fontSize: 11, fontWeight: 800, color: "#8792A8", marginBottom: 6 }}>{label}</div>
      <div ref={list} aria-label={label} style={{ height: 180, overflowY: "auto", border: "1px solid #EEF2F7", borderRadius: 10, padding: 4 }}>
        {values.map((v) => (
          <button key={v} type="button" aria-pressed={v === value} onClick={() => onPick(v)}
            style={{ display: "block", width: "100%", border: "none", borderRadius: 8, padding: "8px 0", cursor: "pointer", font: "700 14px 'Inter', sans-serif", background: v === value ? C.royal : "transparent", color: v === value ? "#fff" : C.navy }}>{v}</button>
        ))}
      </div>
    </div>
  );
}

export function TimeInput({ value, onChange, disabled, style, "aria-label": label }) {
  const anchor = useRef(null);
  const [open, setOpen] = useState(false);
  const [h, m] = (value || "").split(":");
  const minutes = Array.from({ length: 12 }, (_, i) => pad(i * 5));
  if (m && !minutes.includes(m)) minutes.push(m), minutes.sort();
  const set = (hour, minute) => onChange?.({ target: { value: `${hour}:${minute}` } });
  return (
    <>
      <button ref={anchor} type="button" aria-label={label || "Time"} disabled={disabled} onClick={() => setOpen(true)} style={{ ...field, ...style, color: value ? C.navy : "#8792A8" }}>
        {value || "Time"}<Clock size={16} color="#8792A8" />
      </button>
      {open && (
        <Popup anchor={anchor} onClose={() => setOpen(false)} label="Time" width={240}>
          <div style={{ padding: 12 }}>
            <div style={{ display: "flex", gap: 10 }}>
              <Wheel label="Hour" values={Array.from({ length: 24 }, (_, i) => pad(i))} value={h} onPick={(v) => set(v, m || "00")} />
              <Wheel label="Minute" values={minutes} value={m} onPick={(v) => set(h || "09", v)} />
            </div>
            <button type="button" onClick={() => setOpen(false)} style={{ width: "100%", marginTop: 10, border: "none", borderRadius: 10, padding: 11, cursor: "pointer", background: C.royal, color: "#fff", font: "700 14px 'Inter', sans-serif" }}>Done</button>
          </div>
        </Popup>
      )}
    </>
  );
}

// ---- dialogs: confirmDialog() resolves true or false, notify() shows a short message ----
let host = null;
export function confirmDialog(options) {
  return new Promise((resolve) => (host ? host.ask({ ...options, resolve }) : resolve(false)));
}
export function notify(text) { host?.toast(text); }

export function DialogHost() {
  const [ask, setAsk] = useState(null);
  const [toast, setToast] = useState("");
  const timer = useRef(null);
  useEffect(() => {
    host = { ask: setAsk, toast: (text) => { setToast(text); clearTimeout(timer.current); timer.current = setTimeout(() => setToast(""), 4000); } };
    return () => { host = null; };
  }, []);
  const answer = (yes) => { ask.resolve(yes); setAsk(null); };
  useEffect(() => {
    if (!ask) return;
    const onKey = (e) => { if (e.key === "Escape") answer(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [ask]); // eslint-disable-line react-hooks/exhaustive-deps
  const button = { flex: 1, border: "none", borderRadius: 10, padding: 12, cursor: "pointer", font: "700 14px 'Inter', sans-serif" };
  return (
    <>
      {ask && (
        <div role="presentation" onClick={(e) => e.target === e.currentTarget && answer(false)} style={{ position: "fixed", inset: 0, zIndex: 600, background: "rgba(16,42,114,0.45)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div role="alertdialog" aria-modal="true" aria-label={ask.title} className="pop" style={{ background: "#fff", borderRadius: 18, padding: 22, width: "100%", maxWidth: 380 }}>
            <div style={{ fontWeight: 800, fontSize: 16.5, color: C.navy, marginBottom: 8 }}>{ask.title}</div>
            {ask.body && <div style={{ fontSize: 13.5, color: "#6B7695", marginBottom: 18, lineHeight: 1.5 }}>{ask.body}</div>}
            <div style={{ display: "flex", gap: 10 }}>
              <button type="button" autoFocus onClick={() => answer(false)} style={{ ...button, background: "#EEF2F7", color: C.navy }}>Cancel</button>
              <button type="button" onClick={() => answer(true)} style={{ ...button, background: ask.danger ? "#B23131" : C.royal, color: "#fff" }}>{ask.confirm || "Yes"}</button>
            </div>
          </div>
        </div>
      )}
      {toast && <div role="status" className="pop" onClick={() => setToast("")} style={{ position: "fixed", zIndex: 610, left: 16, right: 16, bottom: 20, margin: "0 auto", maxWidth: 420, background: C.navy, color: "#fff", borderRadius: 12, padding: "13px 16px", fontSize: 13.5, fontWeight: 600, textAlign: "center", boxShadow: "0 10px 30px rgba(16,42,114,0.35)" }}>{toast}</div>}
    </>
  );
}
