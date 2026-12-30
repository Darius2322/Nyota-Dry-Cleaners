import React, { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { ShieldCheck, Lock } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import { Field, TextInput, PasswordInput, Button } from "../components/UI";
import { AuthShell } from "../components/AuthShell";

export default function AdminLogin() {
  const nav = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  async function login() {
    setLoading(true);
    setErr("");
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) { setErr(error.message); setLoading(false); return; }

    const { data: profile } = await supabase.from("profiles").select("role,is_active").eq("id", data.user.id).single();
    if (!profile || !profile.is_active) {
      setErr("This account isn't set up for admin access.");
      await supabase.auth.signOut();
      setLoading(false);
      return;
    }
    if (profile.role !== "admin") {
      setErr("This account doesn't have admin access. Managers and workers should use Worker login instead.");
      await supabase.auth.signOut();
      setLoading(false);
      return;
    }
    await supabase.from("profiles").update({ last_login_at: new Date().toISOString() }).eq("id", data.user.id);
    nav("/admin/dashboard");
  }

  return (
    <AuthShell icon={ShieldCheck} title="Admin Login" subtitle="Sign in with the email and password set up for your staff account.">
        <Field label="Email" required><TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Password" required><PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.key === "Enter" && login()} /></Field>
        {err && <div className="auth-error">{err}</div>}
        <Button variant="primary" full disabled={loading} onClick={login}><Lock size={16} /> {loading ? "Signing in…" : "Log In"}</Button>
        <Link to="/worker/login" className="auth-link">Staff member? Worker login →</Link>
    </AuthShell>
  );
}
