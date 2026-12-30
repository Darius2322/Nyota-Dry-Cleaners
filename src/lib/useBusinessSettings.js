import { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";
import { BRAND, normalizeKenyanPhone } from "./constants";

const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const DAY_LABELS = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };

// Sensible fallback so the site still renders correctly before the
// business_settings row loads, or if it's ever missing.
const FALLBACK = {
  business_name: `${BRAND} & Laundry`,
  tagline: "Fresh. Clean. Perfect.",
  phone: "",
  whatsapp_number: "",
  address: "Kisii, Nyanchwa, near Kisii Eye Hospital",
  maps_url: null,
  email: null,
  business_hours: null,
};

// Turns the numbers typed in Admin -> Business Profile (07.., +254.., 254..)
// into call / WhatsApp links. Empty values give null so buttons can hide.
export function contactLinks(settings) {
  const call = normalizeKenyanPhone(settings.phone);
  const wa = normalizeKenyanPhone(settings.whatsapp_number || settings.phone);
  return {
    phone: (settings.phone || "").trim(),
    telHref: call ? `tel:+${call}` : null,
    waHref: (message) => (wa ? `https://wa.me/${wa}${message ? `?text=${encodeURIComponent(message)}` : ""}` : null),
  };
}

export function useBusinessSettings() {
  const [settings, setSettings] = useState(FALLBACK);
  const [socials, setSocials] = useState([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    (async () => {
      const [{ data: bs }, { data: sl }] = await Promise.all([
        supabase.from("business_settings").select("*").eq("id", 1).single(),
        supabase.from("social_links").select("*").eq("is_active", true),
      ]);
      if (bs) setSettings(bs);
      if (sl) setSocials(sl);
      setLoaded(true);
    })();
  }, []);

  return { settings, socials, loaded, ...contactLinks(settings), DAY_KEYS, DAY_LABELS };
}

export function formatHoursLine(hours, dayKey) {
  const d = hours?.[dayKey];
  if (!d || d.closed) return "Closed";
  if (!d.open || !d.close) return "—";
  return `${d.open} – ${d.close}`;
}
