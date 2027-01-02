// What a manager or worker may be allowed to do. The database enforces the same keys.
export const ACCESS = [
  ["requests.view_all", "See all requests", "Dashboard, Requests, Pickup & Delivery"],
  ["requests.update_status", "Edit any request", "Status, amount and payment"],
  ["requests.assign_worker", "Give jobs to workers", ""],
  ["staff.manage", "Team", "See attendance, set days off"],
  ["customers.manage", "Customers", "View, edit, reset passwords"],
  ["messages.send", "Messages", ""],
  ["payments.view", "Payments", "Amounts and marking paid"],
  ["analytics.view", "Analytics", ""],
  ["services.manage", "Services", ""],
  ["gallery.manage", "Gallery", ""],
  ["reviews.moderate", "Reviews", ""],
  ["feedback.manage", "Feedback", ""],
  ["settings.manage", "Business Profile and legal pages", ""],
];

export const can = (profile, key) => profile?.role === "admin" || !!profile?.permissions?.includes(key);
