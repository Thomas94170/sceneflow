"use client";

import Link from "next/link";
import { useState } from "react";

export default function ResetPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    await fetch("/api/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    });
    setSent(true);
  }

  return (
    <div style={{ minHeight: "100vh", background: "#fafafa", display: "grid", placeItems: "center", padding: 24 }}>
      <form
        onSubmit={onSubmit}
        style={{
          width: "100%",
          maxWidth: 400,
          background: "#ffffff",
          border: "1px solid #e4e4e7",
          borderRadius: 12,
          padding: 28,
        }}
      >
        <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 6 }}>Reset your password</h1>
        <p style={{ fontSize: 14, color: "#52525b", marginBottom: 20 }}>
          We will send a password reset link via Resend.
        </p>

        {sent ? (
          <div style={{ fontSize: 14, color: "#10b981", marginBottom: 16 }}>
            If an account exists for {email}, a reset link has been sent.
          </div>
        ) : (
          <>
            <input
              type="email"
              name="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              style={{ width: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid #d4d4d8", marginBottom: 16 }}
            />
            <button
              type="submit"
              style={{
                width: "100%",
                background: "#09090b",
                color: "#ffffff",
                padding: "11px 16px",
                borderRadius: 8,
                fontWeight: 600,
                border: "none",
                cursor: "pointer",
              }}
            >
              Send Reset Link
            </button>
          </>
        )}

        <p style={{ fontSize: 13, color: "#52525b", marginTop: 16, textAlign: "center" }}>
          <Link href="/login" style={{ color: "#09090b" }}>
            ← Back to Sign In
          </Link>
        </p>
      </form>
    </div>
  );
}
