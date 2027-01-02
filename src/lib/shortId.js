import { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";

// Staff addresses carry only the first 8 characters of an id.
export const shortId = (id) => String(id).slice(0, 8);

// undefined while looking it up, null when there is no such record
export function useFullId(kind, value) {
  const whole = value && value.length > 8 ? value : null;
  const [found, setFound] = useState({});
  useEffect(() => {
    if (!value || whole) return;
    let active = true;
    supabase.rpc("resolve_short_id", { p_kind: kind, p_short: value }).then(({ data }) => active && setFound({ value, id: data || null }), () => active && setFound({ value, id: null }));
    return () => { active = false; };
  }, [kind, value, whole]);
  if (!value) return null;
  return whole || (found.value === value ? found.id : undefined);
}
