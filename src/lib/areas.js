import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabaseClient";

// County → constituency → wards (public/kenya-areas.json, from the
// davidamunga/kenya-locations dataset, CC BY 4.0).
let cache;
const loadAreas = () => {
  cache = cache || fetch("/kenya-areas.json").then((r) => { if (!r.ok) throw new Error("areas"); return r.json(); }).catch((e) => { cache = null; throw e; });
  return cache;
};

export const isBlocked = (blocked, county, constituency = "") =>
  blocked.some((b) => b.county === county && (b.constituency === "" || b.constituency === constituency));

export function useAreas() {
  const [areas, setAreas] = useState(null);
  const [blocked, setBlocked] = useState([]);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    const { data } = await supabase.from("blocked_areas").select("county,constituency");
    setBlocked(data || []);
  }, []);
  useEffect(() => {
    loadAreas().then(setAreas).catch(() => setFailed(true));
    reload();
  }, [reload]);
  return { areas, blocked, failed, reload };
}
