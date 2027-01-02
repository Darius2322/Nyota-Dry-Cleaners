// Pickup details a customer asked us to remember, kept on their own phone.
const KEY = "kings-saved-details";
export const CUSTOMER_SESSION = "kings-customer"; // sessionStorage token from the Track page

export const DETAIL_FIELDS = ["name", "phone", "email", "fulfillment", "pickupCounty", "pickupConstituency", "pickupWard",
  "pickupArea", "pickupLocation", "pickupDirections", "locationMode", "doorNumber", "place", "pickupLat", "pickupLng", "pickupAccuracy"];

export function readSaved() {
  try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; }
}
export function writeSaved(details) {
  try {
    if (details) localStorage.setItem(KEY, JSON.stringify(details));
    else localStorage.removeItem(KEY);
  } catch { /* storage blocked: nothing is remembered on this phone */ }
}
export function customerToken() {
  try { return sessionStorage.getItem(CUSTOMER_SESSION) || ""; } catch { return ""; }
}
export function pickDetails(data) {
  return Object.fromEntries(DETAIL_FIELDS.map((k) => [k, data[k] ?? ""]));
}
// Only known fields with a value, so a partial save never blanks the form.
export function usable(details) {
  if (!details) return {};
  return Object.fromEntries(DETAIL_FIELDS.filter((k) => details[k] !== undefined && details[k] !== "" && details[k] !== null).map((k) => [k, details[k]]));
}
