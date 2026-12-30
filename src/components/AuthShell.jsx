import React from "react";
import { BRAND } from "../lib/constants";

// Glassmorphism background + frosted card shared by the admin and worker
// login screens. To change the photo, edit the url() below.
export function AuthShell({ icon: Icon, title, subtitle, children }) {
  return (
    <div className="auth-page">
      <span className="auth-orb auth-orb-a" />
      <span className="auth-orb auth-orb-b" />
      <div className="auth-glass nyota-fade-in">
        <div className="auth-logo"><img src="/logo-lockup.png" alt={BRAND} /></div>
        <div className="auth-icon"><Icon size={26} color="#FFD83D" /></div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
        <div className="auth-form">{children}</div>
      </div>
      <style>{`
        .auth-page { position: relative; overflow: hidden; min-height: 100vh; min-height: 100dvh; display: flex; align-items: center; justify-content: center; padding: 28px 18px;
          background: linear-gradient(150deg, rgba(9,20,56,0.72), rgba(6,56,184,0.42)), url(/images/laundromat-wide.jpg) center / cover no-repeat #102A72; }
        .auth-orb { position: absolute; border-radius: 50%; filter: blur(6px); opacity: 0.75; }
        .auth-orb-a { width: 230px; height: 230px; background: linear-gradient(135deg, #3B9BFF, #0638B8); top: 7%; left: calc(50% - 250px); }
        .auth-orb-b { width: 170px; height: 170px; background: linear-gradient(135deg, #FFD83D, #FF9F43); bottom: 8%; right: calc(50% - 220px); }
        .auth-glass { position: relative; width: 100%; max-width: 400px; padding: 28px 24px; text-align: center; color: #fff; border-radius: 26px;
          background: rgba(255,255,255,0.14); border: 1px solid rgba(255,255,255,0.35);
          -webkit-backdrop-filter: blur(20px) saturate(150%); backdrop-filter: blur(20px) saturate(150%);
          box-shadow: 0 24px 60px rgba(4,12,40,0.45), inset 0 1px 0 rgba(255,255,255,0.35); }
        .auth-logo { display: inline-block; background: rgba(255,255,255,0.94); border-radius: 14px; padding: 8px 14px; margin-bottom: 18px; }
        .auth-logo img { height: 52px; display: block; }
        .auth-icon { width: 52px; height: 52px; margin: 0 auto 10px; border-radius: 16px; display: flex; align-items: center; justify-content: center; background: rgba(9,20,56,0.45); border: 1px solid rgba(255,255,255,0.25); }
        .auth-glass h1 { font-family: 'Plus Jakarta Sans', sans-serif; font-weight: 800; font-size: 28px; margin: 0 0 6px; }
        .auth-glass p { font-size: 13.5px; line-height: 1.5; margin: 0 0 20px; color: #E3EAFF; }
        .auth-form { text-align: left; }
        .auth-glass label { color: #fff !important; }
        .auth-glass input { background: rgba(255,255,255,0.92) !important; }
        .auth-error { background: rgba(255,236,236,0.95); color: #9C2323; font-size: 13px; padding: 9px 12px; border-radius: 10px; margin-bottom: 12px; }
        .auth-link { display: block; text-align: center; margin-top: 16px; color: #fff; font-size: 13.5px; font-weight: 600; text-decoration: none; }
      `}</style>
    </div>
  );
}
