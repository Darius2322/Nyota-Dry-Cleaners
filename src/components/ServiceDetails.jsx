import React from "react";
import { C } from "../lib/constants";
import { Button, Chip, Field, TextInput } from "./UI";
import { detailsFor, emptyDetail } from "../lib/serviceDetails";

// The questions for one chosen service.
export function ServiceDetails({ service, value, onChange }) {
  const config = detailsFor(service);
  const v = { ...emptyDetail(), ...value };
  const toggleItem = (name) => onChange({ items: v.items.some((i) => i.name === name) ? v.items.filter((i) => i.name !== name) : [...v.items, { name, quantity: "", isCustom: false }] });
  const setQty = (idx, quantity) => onChange({ items: v.items.map((i, n) => (n === idx ? { ...i, quantity } : i)) });
  const addCustom = () => {
    const name = v.customItemText.trim();
    if (name) onChange({ items: [...v.items, { name, quantity: "", isCustom: true }], customItemText: "" });
  };
  const chips = { display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 10 };

  return (
    <section aria-label={service.name} style={{ border: "1px solid #E7ECF6", borderRadius: 14, padding: 16, marginBottom: 16 }}>
      <h3 style={{ margin: "0 0 14px", fontSize: 16, color: C.navy }}>{service.name}</h3>

      <Field label={config.itemsLabel || "Items"}>
        <div style={chips}>{config.items.map((t) => <Chip key={t} active={v.items.some((i) => i.name === t)} onClick={() => toggleItem(t)}>{t}</Chip>)}</div>
        <div style={{ display: "flex", gap: 8 }}>
          <TextInput value={v.customItemText} onChange={(e) => onChange({ customItemText: e.target.value })} placeholder="Other item" />
          <Button variant="subtle" onClick={addCustom}>Add</Button>
        </div>
        {v.items.map((item, idx) => (
          <div key={item.name + idx} style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
            <div style={{ flex: 1, fontSize: 13, color: C.navy, fontWeight: 600 }}>{item.name}</div>
            <TextInput aria-label={`Quantity of ${item.name}`} value={item.quantity} onChange={(e) => setQty(idx, e.target.value)} placeholder="qty" style={{ width: 80 }} />
            <button type="button" onClick={() => onChange({ items: v.items.filter((_, n) => n !== idx) })} style={{ background: "none", border: "none", color: "#B23131", cursor: "pointer", fontSize: 12 }}>Remove</button>
          </div>
        ))}
      </Field>

      <Field label={config.quantityLabel}>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <TextInput value={v.quantity} disabled={v.unsure} onChange={(e) => onChange({ quantity: e.target.value })} placeholder={config.quantityPlaceholder} />
          <Chip active={v.unsure} onClick={() => onChange({ unsure: !v.unsure })}>Not sure</Chip>
        </div>
      </Field>

      {config.materials && (
        <Field label={config.materialLabel || "Material"} hint="Optional">
          <div style={chips}>{[...config.materials, "Other"].map((m) => <Chip key={m} active={v.material === m} onClick={() => onChange({ material: v.material === m ? "" : m })}>{m}</Chip>)}</div>
          {v.material === "Other" && <TextInput value={v.customMaterial} onChange={(e) => onChange({ customMaterial: e.target.value })} placeholder="Describe it" />}
        </Field>
      )}

      {config.weight && (
        <Field label="Approximate weight" hint="Optional">
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <TextInput value={v.weight} disabled={v.weightUnsure} onChange={(e) => onChange({ weight: e.target.value })} placeholder="e.g. 4 kg" />
            <Chip active={v.weightUnsure} onClick={() => onChange({ weightUnsure: !v.weightUnsure })}>Not sure</Chip>
          </div>
        </Field>
      )}

      {config.stains && (
        <Field label="Stains" hint="Optional">
          <div style={chips}>{config.stains.map((s) => <Chip key={s} active={v.stains.includes(s)} onClick={() => onChange({ stains: v.stains.includes(s) ? v.stains.filter((x) => x !== s) : [...v.stains, s] })}>{s}</Chip>)}</div>
          <TextInput value={v.stainOther} onChange={(e) => onChange({ stainOther: e.target.value })} placeholder="Describe a stain" />
        </Field>
      )}

      {config.finish && (
        <Field label="Return them">
          <div style={chips}>{config.finish.map((f) => <Chip key={f} active={v.finish === f} onClick={() => onChange({ finish: v.finish === f ? "" : f })}>{f}</Chip>)}</div>
        </Field>
      )}
    </section>
  );
}
