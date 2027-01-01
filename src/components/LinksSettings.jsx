import React, { useEffect, useState } from "react";
import { Copy, Check, ExternalLink } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { C } from "../lib/constants";
import { Button, Field, TextInput } from "./UI";

const LINKS = [["Website", "/"], ["Book a service", "/booking"], ["Customer tracking", "/track"], ["Staff login", "/staff"], ["Admin login", "/admin"]];
const PASSWORDS = [
  ["staff_default_password", "Default staff password", "Used when you add a worker or reset theirs. At least 8 characters.", 8],
  ["customer_default_password", "Default customer password", "Set when you reset a customer. At least 4 characters.", 4],
];

export function LinksSettings() {
  const [copied, setCopied] = useState("");
  const [values, setValues] = useState({});
  const [message, setMessage] = useState({});

  useEffect(() => {
    supabase.from("app_settings").select("key,value").then(({ data }) => setValues(Object.fromEntries((data || []).map((r) => [r.key, r.value]))));
  }, []);

  async function copy(url) {
    try { await navigator.clipboard.writeText(url); } catch { return; }
    setCopied(url);
    setTimeout(() => setCopied(""), 1500);
  }

  async function save(key, min) {
    const value = (values[key] || "").trim();
    if (value.length < min) { setMessage((m) => ({ ...m, [key]: `Use at least ${min} characters.` })); return; }
    const { error } = await supabase.from("app_settings").upsert({ key, value });
    setMessage((m) => ({ ...m, [key]: error ? error.message : "✓ Saved" }));
  }

  return (
    <div>
      {LINKS.map(([label, path]) => {
        const url = `${window.location.origin}${path}`;
        return (
          <div key={path} style={{ display: "flex", alignItems: "center", gap: 8, background: "#fff", border: "1px solid #E7ECF6", borderRadius: 12, padding: 12, marginBottom: 8 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 13.5, color: C.navy }}>{label}</div>
              <div style={{ fontSize: 12, color: "#8792A8", overflowWrap: "anywhere" }}>{url}</div>
            </div>
            <Button variant="subtle" onClick={() => copy(url)} style={{ padding: 9 }}>{copied === url ? <Check size={15} /> : <Copy size={15} />}</Button>
            <Button variant="subtle" onClick={() => window.open(url, "_blank")} style={{ padding: 9 }}><ExternalLink size={15} /></Button>
          </div>
        );
      })}
      <div style={{ fontWeight: 800, color: C.navy, margin: "18px 0 10px" }}>Default passwords</div>
      {PASSWORDS.map(([key, label, hint, min]) => (
        <div key={key} style={{ marginBottom: 14 }}>
          <Field label={label} hint={hint}>
            <div style={{ display: "flex", gap: 8 }}>
              <TextInput value={values[key] || ""} onChange={(e) => { setValues((v) => ({ ...v, [key]: e.target.value })); setMessage({}); }} />
              <Button variant="secondary" onClick={() => save(key, min)}>Save</Button>
            </div>
          </Field>
          {message[key] && <div role="status" style={{ fontSize: 13, color: message[key].startsWith("✓") ? "#0C7A3D" : "#B23131" }}>{message[key]}</div>}
        </div>
      ))}
    </div>
  );
}
