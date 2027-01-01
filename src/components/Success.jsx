import React, { useEffect, useRef } from "react";
import { C } from "../lib/constants";

// A tick that draws itself, then closes after a moment.
export function Success({ title, detail, onDone }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => { const t = setTimeout(() => done.current(), 3500); return () => clearTimeout(t); }, []);
  return (
    <div role="status" onClick={() => done.current()} style={{ position: "fixed", inset: 0, background: "rgba(16,42,114,0.4)", zIndex: 220, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div className="ok-card">
        <svg width="84" height="84" viewBox="0 0 84 84" aria-hidden="true">
          <circle className="ok-ring" cx="42" cy="42" r="38" fill="none" stroke="#0C7A3D" strokeWidth="5" />
          <path className="ok-tick" d="M25 43 l12 12 l23 -25" fill="none" stroke="#0C7A3D" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <div style={{ fontWeight: 800, fontSize: 19, color: C.navy, marginTop: 12 }}>{title}</div>
        {detail && <div style={{ fontSize: 13.5, color: "#4A5578", marginTop: 8, overflowWrap: "anywhere", whiteSpace: "pre-line" }}>{detail}</div>}
      </div>
      <style>{`
        .ok-card { background: #fff; border-radius: 20px; padding: 28px 30px; text-align: center; max-width: 340px; animation: ok-pop .45s ease both; }
        .ok-ring { stroke-dasharray: 240; stroke-dashoffset: 240; animation: ok-draw .6s ease forwards; }
        .ok-tick { stroke-dasharray: 60; stroke-dashoffset: 60; animation: ok-draw .35s ease .5s forwards; }
        @keyframes ok-draw { to { stroke-dashoffset: 0; } }
        @keyframes ok-pop { from { transform: scale(.6); opacity: 0; } 70% { transform: scale(1.05); opacity: 1; } to { transform: scale(1); } }
      `}</style>
    </div>
  );
}
