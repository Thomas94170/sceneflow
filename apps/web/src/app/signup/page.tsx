"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { saveClientSession } from "@/lib/client-session";

export default function SignupPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as { user?: { id: string }; error?: string };
      if (!res.ok || !data.user) {
        setError(data.error ?? "Signup failed");
        return;
      }
      saveClientSession({ userId: data.user.id, email });
      router.push(`/onboarding?userId=${encodeURIComponent(data.user.id)}`);
    } catch {
      setError("Network error");
    } finally {
      setLoading(false);
    }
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
        <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 6 }}>Create your SceneFlow account</h1>
        <p style={{ fontSize: 14, color: "#52525b", marginBottom: 20 }}>
          Start your free trial in seconds.
        </p>

        {error && (
          <div style={{ color: "#e11d48", fontSize: 13, marginBottom: 12 }} role="alert">
            {error}
          </div>
        )}

        <label style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Work Email</label>
        <input
          type="email"
          name="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@company.com"
          style={{ width: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid #d4d4d8", marginBottom: 14 }}
        />

        <label style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Password (min 8 chars)</label>
        <input
          type="password"
          name="password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          style={{ width: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid #d4d4d8", marginBottom: 18 }}
        />

        <button
          type="submit"
          disabled={loading}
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
          {loading ? "Creating account..." : "Create Account"}
        </button>

        <p style={{ fontSize: 13, color: "#52525b", marginTop: 16, textAlign: "center" }}>
          Already have an account?{" "}
          <Link href="/login" style={{ color: "#09090b", fontWeight: 600 }}>
            Sign In
          </Link>
        </p>
      </form>
    </div>
  );
}
