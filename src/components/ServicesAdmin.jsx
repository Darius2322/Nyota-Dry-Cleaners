import React, { useCallback, useEffect, useState } from "react";
import { Sparkles, ChevronRight, X, Trash2, ImagePlus, Power } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { C } from "../lib/constants";
import { Button, Section, H2, Badge, Select, TextInput, TextArea, Spinner, EmptyState, Field } from "./UI";
import { confirmDialog, notify } from "./controls";

const priceText = (s) => (s.price_type === "fixed" && s.price_amount ? `KES ${s.price_amount}` : "Price on request");
const slugify = (v) => v.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function ServicesTab() {
  const [services, setServices] = useState(null);
  const [counts, setCounts] = useState({});
  const [open, setOpen] = useState(null); // the service shown in the panel, {} for a new one

  const load = useCallback(async () => {
    const [list, orders] = await Promise.all([
      supabase.from("services").select("*").order("sort_order"),
      supabase.from("service_requests").select("service_id").limit(5000),
    ]);
    setServices(list.data || []);
    const c = {};
    (orders.data || []).forEach((r) => { c[r.service_id] = (c[r.service_id] || 0) + 1; });
    setCounts(c);
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!services) return <Spinner />;
  return (
    <Section>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 18, flexWrap: "wrap" }}>
        <H2>Services</H2>
        <Button variant="primary" onClick={() => setOpen({})}>+ Add Service</Button>
      </div>
      {services.length === 0 && <EmptyState icon={Sparkles} title="No services yet" />}
      <div className="row-list">
        {services.map((s) => (
          <button key={s.id} type="button" onClick={() => setOpen(s)} style={{ display: "flex", width: "100%", gap: 14, alignItems: "center", textAlign: "left", cursor: "pointer", background: "#fff", border: "1px solid #E7ECF6", borderRadius: 14, padding: 12 }}>
            <Thumb service={s} size={56} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", fontWeight: 700, color: C.navy, fontSize: 14.5 }}>{s.name}</span>
              <span style={{ display: "block", fontSize: 12, color: "#8792A8" }}>{priceText(s)}</span>
            </span>
            {!s.is_active && <Badge status="cancelled" label="Disabled" />}
            <ChevronRight size={18} color="#8792A8" style={{ flexShrink: 0 }} />
          </button>
        ))}
      </div>
      {open && <ServicePanel key={open.id || "new"} service={open} orders={counts[open.id] || 0} onClose={() => setOpen(null)} onChanged={load} />}
    </Section>
  );
}

function Thumb({ service, size }) {
  return service.image_url
    ? <img src={service.image_url} alt="" style={{ width: size, height: size, borderRadius: 12, objectFit: "cover", flexShrink: 0 }} />
    : <span style={{ width: size, height: size, borderRadius: 12, background: C.paleBlue, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Sparkles size={22} color={C.royal} /></span>;
}

// Everything about one service, with its actions.
function ServicePanel({ service, orders, onClose, onChanged }) {
  const [form, setForm] = useState({
    name: service.name || "", slug: service.slug || "", description: service.description || "",
    price_type: service.price_type || "on_request", price_amount: service.price_amount || "", image_url: service.image_url || "",
  });
  const [active, setActive] = useState(service.is_active !== false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setError(""); };

  async function save() {
    if (!form.name.trim()) { setError("Enter a name."); return; }
    setBusy("save");
    const payload = {
      name: form.name.trim(), slug: slugify(form.slug || form.name), description: form.description.trim() || null,
      price_type: form.price_type, price_amount: form.price_type === "fixed" ? Number(form.price_amount) || null : null,
      is_active: active, image_url: form.image_url || null,
    };
    const { error: failed } = service.id
      ? await supabase.from("services").update(payload).eq("id", service.id)
      : await supabase.from("services").insert(payload);
    setBusy("");
    if (failed) { setError("Couldn't save. Check that the link name isn't used by another service."); return; }
    notify(`${payload.name} saved`);
    onChanged();
    onClose();
  }

  async function toggle() {
    setBusy("toggle");
    const { error: failed } = await supabase.from("services").update({ is_active: !active }).eq("id", service.id);
    setBusy("");
    if (failed) { setError("Couldn't save. Please try again."); return; }
    setActive(!active);
    onChanged();
  }

  async function remove() {
    const yes = await confirmDialog({ title: `Delete ${service.name}?`, body: "This can't be undone. Past requests keep their history.", confirm: "Delete", danger: true });
    if (!yes) return;
    const { error: failed } = await supabase.from("services").delete().eq("id", service.id);
    if (failed) { setError("It can't be deleted because requests use it. Disable it instead."); return; }
    onChanged();
    onClose();
  }

  async function upload(file) {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 8 * 1024 * 1024) { setError("Choose an image under 8MB."); return; }
    setBusy("image");
    const path = `services/${Date.now()}-${file.name}`;
    const { error: failed } = await supabase.storage.from("gallery").upload(path, file);
    setBusy("");
    if (failed) { setError("Image upload failed. Please try again."); return; }
    setForm((f) => ({ ...f, image_url: supabase.storage.from("gallery").getPublicUrl(path).data.publicUrl }));
  }

  return (
    <div role="presentation" className="sheet-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={service.name || "New service"} className="sheet pop">
        <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 16 }}>
          <Thumb service={{ image_url: form.image_url }} size={64} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 800, fontSize: 18, color: C.navy }}>{service.name || "New service"}</div>
            {service.id && <div style={{ fontSize: 12.5, color: "#8792A8" }}>{orders} booking{orders === 1 ? "" : "s"} · {active ? "Active" : "Disabled"}</div>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="sheet-x"><X size={17} /></button>
        </div>
        <Field label="Name" required><TextInput value={form.name} onChange={set("name")} /></Field>
        <Field label="Description"><TextArea value={form.description} onChange={set("description")} /></Field>
        <Field label="Pricing">
          <Select aria-label="Pricing" value={form.price_type} onChange={set("price_type")}>
            <option value="on_request">Price on request</option>
            <option value="fixed">Fixed price (KES)</option>
          </Select>
        </Field>
        {form.price_type === "fixed" && <Field label="Price (KES)"><TextInput type="number" min="0" inputMode="numeric" value={form.price_amount} onChange={set("price_amount")} /></Field>}
        <Field label="Link name" hint="Used in web addresses, e.g. carpet-cleaning"><TextInput value={form.slug} onChange={set("slug")} placeholder={slugify(form.name)} /></Field>
        {error && <div role="status" style={{ color: "#B23131", fontSize: 13, marginBottom: 10 }}>{error}</div>}
        <Button variant="primary" full disabled={!!busy} onClick={save}>{busy === "save" ? "Saving…" : "Save"}</Button>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
          <label style={{ flex: "1 1 110px", display: "flex", alignItems: "center", justifyContent: "center", gap: 6, border: `2px solid ${C.royal}`, color: C.royal, borderRadius: 10, padding: "9px 8px", fontWeight: 700, fontSize: 13, cursor: "pointer" }}>
            <ImagePlus size={15} /> {busy === "image" ? "Uploading…" : "Photo"}
            <input type="file" accept="image/*" style={{ display: "none" }} disabled={!!busy} onChange={(e) => upload(e.target.files[0])} />
          </label>
          {service.id && <Button variant="subtle" disabled={!!busy} onClick={toggle} style={{ flex: "1 1 110px", padding: "9px 8px", fontSize: 13 }}><Power size={15} /> {active ? "Disable" : "Enable"}</Button>}
          {service.id && <Button variant="danger" disabled={!!busy} onClick={remove} style={{ flex: "1 1 110px", padding: "9px 8px", fontSize: 13 }}><Trash2 size={15} /> Delete</Button>}
        </div>
      </div>
    </div>
  );
}
