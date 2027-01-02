import React, { useState } from "react";
import { C } from "../lib/constants";

// Categorical colours in fixed order (validated colour-blind safe); grey is "Other".
export const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac"];
export const OTHER = "#9aa3b8";
const card = { background: "#fff", border: "1px solid #E7ECF6", borderRadius: 14, padding: 16, marginBottom: 14, minWidth: 0 };
const title = (t, note) => (
  <div style={{ marginBottom: 10 }}>
    <div style={{ fontWeight: 800, color: C.navy }}>{t}</div>
    {note && <div style={{ fontSize: 12, color: "#8792A8" }}>{note}</div>}
  </div>
);
const empty = <div style={{ fontSize: 13, color: "#8792A8" }}>No data yet.</div>;

export function Stats({ items }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 10, marginBottom: 14 }}>
      {items.map(([label, value, note]) => (
        <div key={label} style={{ ...card, marginBottom: 0, padding: 14 }}>
          <div style={{ fontSize: 12, color: "#8792A8", fontWeight: 600 }}>{label}</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: C.navy, overflowWrap: "anywhere" }}>{value}</div>
          {note && <div style={{ fontSize: 11.5, color: "#6B7695" }}>{note}</div>}
        </div>
      ))}
    </div>
  );
}

// rows: [label, value, colour?]. Up to five slices; the rest become "Other".
export function Donut({ title: heading, note, rows, format = (v) => v }) {
  const [active, setActive] = useState(null);
  let slices = rows.filter((r) => r[1] > 0);
  if (slices.length > 5) {
    const sorted = [...slices].sort((a, b) => b[1] - a[1]);
    slices = [...sorted.slice(0, 4), ["Other", sorted.slice(4).reduce((s, r) => s + r[1], 0), OTHER]];
  }
  const total = slices.reduce((s, r) => s + r[1], 0);
  // colour follows the entry's place in the full list, so a filter doesn't repaint it
  const colour = (r) => r[2] || SERIES[Math.max(0, rows.findIndex((x) => x[0] === r[0])) % SERIES.length];
  const R = 52, length = 2 * Math.PI * R;
  let start = 0;
  return (
    <div style={card}>
      {title(heading, note)}
      {!total ? empty : (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 16, justifyContent: "center" }}>
          <svg width="150" height="150" viewBox="0 0 140 140" role="img" aria-label={`${heading}: ${slices.map((r) => `${r[0]} ${format(r[1])}`).join(", ")}`}>
            {slices.map((r, i) => {
              const size = (r[1] / total) * length;
              const gap = slices.length > 1 ? 2 : 0;
              const dash = <circle key={r[0]} cx="70" cy="70" r={R} fill="none" stroke={colour(r)} strokeWidth={active === i ? 28 : 22} strokeDasharray={`${Math.max(0.5, size - gap)} ${length}`} strokeDashoffset={-start} transform="rotate(-90 70 70)" onClick={() => setActive(active === i ? null : i)} onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)} />;
              start += size;
              return dash;
            })}
            <text x="70" y="70" textAnchor="middle" fontSize="17" fontWeight="800" fill="#102a72">{active === null ? format(total) : `${Math.round((slices[active][1] / total) * 100)}%`}</text>
            <text x="70" y="86" textAnchor="middle" fontSize="10" fill="#8792A8">{active === null ? "total" : String(slices[active][0]).slice(0, 14)}</text>
          </svg>
          <div style={{ flex: "1 1 150px", minWidth: 0 }}>
            {slices.map((r, i) => (
              <div key={r[0]} onClick={() => setActive(active === i ? null : i)} style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 0", fontSize: 12.5, color: C.navy, fontWeight: active === i ? 800 : 500, cursor: "pointer" }}>
                <span style={{ width: 10, height: 10, borderRadius: 3, background: colour(r), flexShrink: 0 }} />
                <span style={{ flex: 1 }}>{r[0]}</span>
                <b>{format(r[1])}</b>
                <span style={{ color: "#8792A8", width: 34, textAlign: "right" }}>{Math.round((r[1] / total) * 100)}%</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const compact = (n) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${+(n / 1000).toFixed(1)}k` : String(Math.round(n)));
const niceMax = (v) => { if (v <= 4) return 4; const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 4, 5, 8, 10].map((m) => m * p).find((m) => m >= v); };

// A single series over time (kind "line") or over categories (kind "column"). Tap a point for its value.
export function Graph({ title: heading, note, rows, kind = "line", format = (v) => v }) {
  const [active, setActive] = useState(null);
  const n = rows.length;
  const max = niceMax(Math.max(0, ...rows.map((r) => r[1])));
  const W = 320, H = 150, left = 34, right = 8, top = 10, bottom = 22;
  const step = (W - left - right) / Math.max(1, kind === "line" ? n - 1 : n);
  const x = (i) => (kind === "line" ? (n === 1 ? (W + left) / 2 : left + i * step) : left + i * step + step / 2);
  const y = (v) => top + (1 - v / max) * (H - top - bottom);
  const line = rows.map((r, i) => `${i ? "L" : "M"}${x(i)},${y(r[1])}`).join("");
  const ticks = n <= 7 ? rows.map((_, i) => i) : [0, Math.floor((n - 1) / 2), n - 1];
  const shown = active !== null && rows[active];
  return (
    <div style={card}>
      {title(heading, note)}
      {!n || !rows.some((r) => r[1]) ? empty : (
        <>
          <div style={{ fontSize: 12.5, color: C.navy, minHeight: 18 }} aria-live="polite">{shown ? <><b>{format(shown[1])}</b> · {shown[0]}</> : <span style={{ color: "#8792A8" }}>Tap the chart for exact values</span>}</div>
          <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${heading}: ${rows.map((r) => `${r[0]} ${format(r[1])}`).join(", ")}`} style={{ display: "block" }} onMouseLeave={() => setActive(null)}>
            {[0, 0.5, 1].map((f) => (
              <g key={f}>
                <line x1={left} x2={W - right} y1={y(max * f)} y2={y(max * f)} stroke="#E7ECF6" />
                <text x={left - 5} y={y(max * f) + 3} textAnchor="end" fontSize="9" fill="#8792A8">{compact(max * f)}</text>
              </g>
            ))}
            {kind === "line" ? (
              <>
                {n > 1 && <path d={`${line}L${x(n - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill={SERIES[0]} opacity="0.12" />}
                {n > 1 && <path d={line} fill="none" stroke={SERIES[0]} strokeWidth="2" strokeLinejoin="round" />}
                {shown && <line x1={x(active)} x2={x(active)} y1={top} y2={y(0)} stroke="#8792A8" strokeDasharray="3 3" />}
                {rows.map((r, i) => (n <= 15 || i === active) && <circle key={i} cx={x(i)} cy={y(r[1])} r={i === active ? 5 : 3.5} fill={SERIES[0]} stroke="#fff" strokeWidth="1.5" />)}
              </>
            ) : rows.map((r, i) => r[1] > 0 && <rect key={i} x={x(i) - Math.min(24, step - 2) / 2} y={y(r[1])} width={Math.max(1, Math.min(24, step - 2))} height={y(0) - y(r[1])} rx="3" fill={SERIES[0]} opacity={active === null || active === i ? 1 : 0.5} />)}
            {ticks.map((i) => <text key={i} x={x(i)} y={H - 7} textAnchor={kind === "line" && i === 0 ? "start" : kind === "line" && i === n - 1 ? "end" : "middle"} fontSize="9" fill="#8792A8">{rows[i][2] || rows[i][0]}</text>)}
            {rows.map((r, i) => <rect key={i} x={x(i) - step / 2} y="0" width={step} height={H} fill="transparent" onClick={() => setActive(i)} onMouseEnter={() => setActive(i)} />)}
          </svg>
        </>
      )}
    </div>
  );
}

export function Bars({ title: heading, note, rows, format = (v) => v }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <div style={card}>
      {title(heading, note)}
      {rows.length === 0 && empty}
      {rows.map(([label, value]) => (
        <div key={label} style={{ marginBottom: 9 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 12.5, color: C.navy }}><span>{label}</span><b>{format(value)}</b></div>
          <div style={{ height: 8, background: "#EEF2F7", borderRadius: 4, marginTop: 3 }}>
            <div style={{ width: `${(value / max) * 100}%`, height: 8, borderRadius: 4, background: SERIES[0] }} />
          </div>
        </div>
      ))}
    </div>
  );
}
