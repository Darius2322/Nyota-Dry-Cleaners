import React, { useCallback, useEffect, useState } from "react";
import { Image as ImageIcon, Loader2, Upload, Star, Eye, EyeOff, Trash2, RefreshCw, X, ArrowLeft, ArrowRight, CheckSquare, Check as CheckIcon } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { C, fmtDate } from "../lib/constants";
import { Button, Section, H2, Select, TextInput, Spinner, EmptyState, Field, Chip } from "./UI";
import { confirmDialog, notify } from "./controls";

const CATEGORIES = ["Laundry", "Dry Cleaning", "Washing", "Ironing", "Folding", "Pickup & Delivery", "Location", "Behind the Scenes"];
const urlOf = (img) => supabase.storage.from("gallery").getPublicUrl(img.storage_path).data.publicUrl;
const okImage = (file) => file.type.startsWith("image/") && file.size <= 8 * 1024 * 1024;
const pathFor = (category, file) => `${category.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}/${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${file.name}`;

export function GalleryTab({ profile }) {
  const [images, setImages] = useState(null);
  const [category, setCategory] = useState("Laundry"); // for new uploads
  const [caption, setCaption] = useState("");
  const [progress, setProgress] = useState("");
  const [show, setShow] = useState("all");
  const [cat, setCat] = useState("All");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState(null);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState([]);

  const load = useCallback(async () => {
    const { data } = await supabase.from("gallery").select("*").order("sort_order").order("created_at", { ascending: false });
    setImages(data || []);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function upload(e) {
    const files = [...e.target.files];
    e.target.value = ""; // lets the same files be chosen again
    const good = files.filter(okImage);
    let done = 0;
    for (const file of good) {
      setProgress(`${done + 1} of ${good.length}`);
      const path = pathFor(category, file);
      const { error } = await supabase.storage.from("gallery").upload(path, file);
      if (error) continue;
      const saved = await supabase.from("gallery").insert({ storage_path: path, category, caption: caption.trim() || null, uploaded_by: profile.id });
      if (!saved.error) done += 1;
    }
    setProgress("");
    if (files.length) notify(done === files.length ? `${done} photo${done === 1 ? "" : "s"} uploaded` : `${done} of ${files.length} uploaded. Photos must be under 8MB.`);
    if (done) setCaption("");
    load();
  }

  async function patch(ids, values) {
    const results = await Promise.all(ids.map((id) => supabase.from("gallery").update(values).eq("id", id)));
    if (results.some((r) => r.error)) notify("Couldn't save every change.");
    load();
  }

  async function remove(list) {
    const yes = await confirmDialog({ title: `Delete ${list.length} photo${list.length === 1 ? "" : "s"}?`, body: "This can't be undone.", confirm: "Delete", danger: true });
    if (!yes) return;
    await supabase.storage.from("gallery").remove(list.map((i) => i.storage_path));
    await Promise.all(list.map((i) => supabase.from("gallery").delete().eq("id", i.id)));
    setOpenId(null);
    setPicked([]);
    load();
  }

  if (!images) return <Spinner />;
  const shown = images.filter((i) => (cat === "All" || i.category === cat)
    && (show === "all" || (show === "published" && i.is_published) || (show === "hidden" && !i.is_published) || (show === "featured" && i.is_featured))
    && `${i.caption || ""} ${i.category}`.toLowerCase().includes(search.trim().toLowerCase()));
  const open = images.find((i) => i.id === openId);
  const chosen = images.filter((i) => picked.includes(i.id));
  const stats = [["all", "All", images.length], ["published", "Live", images.filter((i) => i.is_published).length],
    ["hidden", "Hidden", images.filter((i) => !i.is_published).length], ["featured", "Featured", images.filter((i) => i.is_featured).length]];

  // Moving swaps places with the neighbour, then numbers everything in order.
  async function move(step) {
    const order = [...images];
    const from = order.findIndex((i) => i.id === openId);
    const next = shown[shown.findIndex((i) => i.id === openId) + step];
    if (!next) return;
    const to = order.findIndex((i) => i.id === next.id);
    [order[from], order[to]] = [order[to], order[from]];
    setImages(order);
    await Promise.all(order.map((img, n) => (img.sort_order === n ? null : supabase.from("gallery").update({ sort_order: n }).eq("id", img.id))));
    load();
  }

  return (
    <Section>
      <H2>Gallery</H2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 8, marginBottom: 14, maxWidth: 520 }}>
        {stats.map(([key, label, n]) => (
          <button key={key} type="button" aria-pressed={show === key} onClick={() => setShow(key)} style={{ background: show === key ? C.royal : "#fff", color: show === key ? "#fff" : C.navy, border: "1px solid #E7ECF6", borderRadius: 12, padding: "9px 4px", cursor: "pointer" }}>
            <div style={{ fontWeight: 800, fontSize: 18 }}>{n}</div>
            <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.75 }}>{label}</div>
          </button>
        ))}
      </div>

      <div style={{ background: C.paleBlue, borderRadius: 14, padding: 12, marginBottom: 14, display: "flex", gap: 8, flexWrap: "wrap" }}>
        <Select aria-label="Category for new photos" value={category} onChange={(e) => setCategory(e.target.value)} style={{ flex: "1 1 150px", width: "auto" }}>
          {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </Select>
        <TextInput value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Caption (optional)" style={{ flex: "2 1 170px", width: "auto" }} />
        <label style={{ flex: "1 1 150px", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, background: C.royal, color: "#fff", padding: "11px 16px", borderRadius: 10, fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
          {progress ? <><Loader2 size={15} className="spin" /> {progress}</> : <><Upload size={15} /> Upload photos</>}
          <input type="file" accept="image/*" multiple onChange={upload} style={{ display: "none" }} disabled={!!progress} />
        </label>
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
        <TextInput aria-label="Search photos" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search captions" style={{ maxWidth: 320 }} />
        <Button variant={picking ? "primary" : "subtle"} onClick={() => { setPicking(!picking); setPicked([]); }} style={{ padding: "9px 14px", fontSize: 13, flexShrink: 0 }}><CheckSquare size={15} /> {picking ? "Done" : "Select"}</Button>
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
        {["All", ...CATEGORIES].map((c) => <Chip key={c} active={cat === c} onClick={() => setCat(c)}>{c}</Chip>)}
      </div>

      {picking && (
        <div style={{ position: "sticky", top: 6, zIndex: 20, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", background: "#fff", border: "1px solid #E7ECF6", borderRadius: 12, padding: 8, marginBottom: 12, boxShadow: "0 6px 18px rgba(16,42,114,0.12)" }}>
          <b style={{ fontSize: 13, color: C.navy, marginRight: "auto", paddingLeft: 4 }}>{chosen.length} selected</b>
          <Button variant="subtle" onClick={() => setPicked(picked.length === shown.length ? [] : shown.map((i) => i.id))} style={{ padding: "7px 10px", fontSize: 12.5 }}>All</Button>
          <Button variant="subtle" disabled={!chosen.length} onClick={() => patch(picked, { is_published: true })} style={{ padding: "7px 10px", fontSize: 12.5 }}>Publish</Button>
          <Button variant="subtle" disabled={!chosen.length} onClick={() => patch(picked, { is_published: false })} style={{ padding: "7px 10px", fontSize: 12.5 }}>Hide</Button>
          <Button variant="danger" disabled={!chosen.length} onClick={() => remove(chosen)} style={{ padding: "7px 10px", fontSize: 12.5 }}>Delete</Button>
        </div>
      )}

      {shown.length === 0 ? <EmptyState icon={ImageIcon} title={images.length ? "No photos match" : "No photos uploaded yet"} /> : (
        <div className="thumb-grid">
          {shown.map((img) => (
            <button key={img.id} type="button" aria-label={img.caption || img.category} aria-pressed={picking ? picked.includes(img.id) : undefined}
              onClick={() => (picking ? setPicked((p) => (p.includes(img.id) ? p.filter((x) => x !== img.id) : [...p, img.id])) : setOpenId(img.id))}
              style={{ position: "relative", aspectRatio: "1/1", padding: 0, borderRadius: 10, overflow: "hidden", cursor: "pointer", border: picked.includes(img.id) ? `3px solid ${C.royal}` : "1px solid #E7ECF6", background: C.paleBlue }}>
              <img src={urlOf(img)} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block", opacity: img.is_published ? 1 : 0.45 }} />
              {img.is_featured && <Star size={15} fill="#FFD83D" color="#FFD83D" style={{ position: "absolute", top: 5, left: 5, filter: "drop-shadow(0 1px 2px rgba(0,0,0,.5))" }} />}
              {!img.is_published && <EyeOff size={15} color={C.navy} style={{ position: "absolute", bottom: 5, right: 5 }} />}
              {picked.includes(img.id) && <span style={{ position: "absolute", top: 4, right: 4, background: C.royal, borderRadius: 6, width: 20, height: 20, display: "flex", alignItems: "center", justifyContent: "center" }}><CheckIcon size={13} color="#fff" /></span>}
            </button>
          ))}
        </div>
      )}

      {open && <PhotoPanel key={open.id} img={open} onClose={() => setOpenId(null)} onPatch={(values) => patch([open.id], values)} onRemove={() => remove([open])} onMove={move} onReplaced={load} />}
    </Section>
  );
}

function PhotoPanel({ img, onClose, onPatch, onRemove, onMove, onReplaced }) {
  const [caption, setCaption] = useState(img.caption || "");
  const [busy, setBusy] = useState(false);

  async function replace(file) {
    if (!file) return;
    if (!okImage(file)) { notify("Choose an image under 8MB."); return; }
    setBusy(true);
    const path = pathFor(img.category, file);
    const { error } = await supabase.storage.from("gallery").upload(path, file);
    if (error) notify("Replace failed. Please try again.");
    else {
      const saved = await supabase.from("gallery").update({ storage_path: path }).eq("id", img.id);
      if (!saved.error) await supabase.storage.from("gallery").remove([img.storage_path]);
      onReplaced();
    }
    setBusy(false);
  }

  const small = { flex: "1 1 100px", padding: "9px 6px", fontSize: 13 };
  return (
    <div role="presentation" className="sheet-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="Photo" className="sheet pop">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <span style={{ fontSize: 12.5, color: "#8792A8" }}>{img.created_at ? `Added ${fmtDate(img.created_at)}` : "Photo"}</span>
          <button type="button" onClick={onClose} aria-label="Close" className="sheet-x"><X size={17} /></button>
        </div>
        <img src={urlOf(img)} alt={img.caption || img.category} style={{ display: "block", width: "100%", maxHeight: "32vh", objectFit: "contain", borderRadius: 12, background: C.paleBlue, marginBottom: 12 }} />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
          <Button variant={img.is_published ? "primary" : "subtle"} onClick={() => onPatch({ is_published: !img.is_published })} style={small}>{img.is_published ? <><Eye size={15} /> Live</> : <><EyeOff size={15} /> Hidden</>}</Button>
          <Button variant={img.is_featured ? "gold" : "subtle"} onClick={() => onPatch({ is_featured: !img.is_featured })} style={small}><Star size={15} /> {img.is_featured ? "Featured" : "Feature"}</Button>
          <Button variant="subtle" aria-label="Move earlier" onClick={() => onMove(-1)} style={{ padding: "9px 12px" }}><ArrowLeft size={16} /></Button>
          <Button variant="subtle" onClick={() => onMove(1)} style={{ padding: "9px 12px" }}><ArrowRight size={16} /></Button>
        </div>
        <Field label="Category">
          <Select aria-label="Photo category" value={img.category} onChange={(e) => onPatch({ category: e.target.value })}>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </Select>
        </Field>
        <Field label="Caption">
          <div style={{ display: "flex", gap: 8 }}>
            <TextInput value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="No caption" />
            <Button variant="secondary" disabled={caption === (img.caption || "")} onClick={() => onPatch({ caption: caption.trim() || null })}>Save</Button>
          </div>
        </Field>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <label style={{ ...small, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, border: `2px solid ${C.royal}`, color: C.royal, borderRadius: 10, fontWeight: 700, cursor: "pointer" }}>
            <RefreshCw size={15} /> {busy ? "Replacing…" : "Replace"}
            <input type="file" accept="image/*" style={{ display: "none" }} disabled={busy} onChange={(e) => replace(e.target.files[0])} />
          </label>
          <Button variant="secondary" onClick={() => window.open(urlOf(img), "_blank")} style={small}>Open</Button>
          <Button variant="danger" onClick={onRemove} style={small}><Trash2 size={15} /> Delete</Button>
        </div>
      </div>
    </div>
  );
}
