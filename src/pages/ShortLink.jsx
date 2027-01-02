import React, { useEffect, useState } from "react";
import { Navigate, useParams, Link } from "react-router-dom";
import { supabase } from "../lib/supabaseClient";
import { Section, Spinner, EmptyState, Button } from "../components/UI";

// A short share link: finds the request and opens its tracking sign-in.
export default function ShortLink() {
  const { code } = useParams();
  const [number, setNumber] = useState(undefined);
  useEffect(() => {
    supabase.rpc("resolve_share_code", { p_code: code }).then(({ data }) => setNumber(data || null), () => setNumber(null));
  }, [code]);
  if (number === undefined) return <Spinner label="Opening…" />;
  if (number) return <Navigate to={`/track?request=${encodeURIComponent(number)}`} replace />;
  return (
    <Section>
      <EmptyState title="This link doesn't work" desc="Check that you copied all of it." />
      <div style={{ textAlign: "center" }}><Link to="/track"><Button variant="primary">Track a request</Button></Link></div>
    </Section>
  );
}
