-- Run only after the new sign-in screen is live: the old functions ignore passwords.
drop function if exists public.customer_update_profile(text, text, text, text);
drop function if exists public.customer_portal(text, text);
