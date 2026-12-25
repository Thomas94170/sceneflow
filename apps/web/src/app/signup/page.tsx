"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type PlanId = "starter" | "growth" | "agency";
type PlaybookId = "creator" | "agency" | "newsroom" | "business";

const PLANS: Array<{ id: PlanId; name: string; price: string; credits: number; desc: string }> = [
  { id: "starter", name: "Starter", price: "$49/mo", credits: 20, desc: "Open-source studio, 20 credits/mo" },
  { id: "growth", name: "Growth", price: "$129/mo", credits: 45, desc: "ElevenLabs + HeyGen, 45 credits/mo" },
  { id: "agency", name: "Agency", price: "$299/mo", credits: 130, desc: "BYOK + Team, 130 credits/mo" },
];

export default function SignupPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [plan, setPlan] = useState<PlanId>("starter");
  const [playbookType, setPlaybookType] = useState<PlaybookId>("creator");
  const [canceled, setCanceled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get("canceled") === "1") {
        setCanceled(true);
      }
      const qpPlan = sp.get("plan");
      if (qpPlan === "starter" || qpPlan === "growth" || qpPlan === "agency") {
        setPlan(qpPlan);
      }
    }
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/billing/register-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          plan,
          workspaceName: workspaceName.trim() || undefined,
          playbookType,
        }),
      });
      const data = (await res.json()) as { checkoutUrl?: string; error?: string };
      if (!res.ok || !data.checkoutUrl) {
        setError(data.error ?? "Unable to start Stripe checkout");
        return;
      }
      window.location.href = data.checkoutUrl;
    } catch {
      setError("Network error while connecting to Stripe.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: "#f8fafc", color: "#09090b", display: "grid", placeItems: "center", padding: 24 }}>
      <form
        onSubmit={onSubmit}
        style={{ width: "100%", maxWidth: 460, background: "#ffffff", border: "1px solid #e4e4e7", borderRadius: 14, padding: 28, display: "grid", gap: 14 }}
      >
        <Link href="/" style={{ fontWeight: 700, fontSize: 16, textDecoration: "none", color: "#09090b" }}>
          SceneFlow
        </Link>
        <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0 }}>Create your account</h1>
        <p style={{ fontSize: 14, color: "#52525b", margin: 0 }}>
          Choose your plan and subscribe via Stripe to launch your studio. No free trial — your account is activated upon payment.
        </p>

        {canceled && (
          <div style={{ fontSize: 13, color: "#b45309", background: "#fef3c7", padding: 10, borderRadius: 8 }}>
            Payment was canceled — no account or workspace was created.
          </div>
        )}

        <div style={{ display: "grid", gap: 8 }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>Subscription Plan</span>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            {PLANS.map((p) => (
              <button
                key={p.id}
                type="button"
                data-testid={`signup-plan-${p.id}`}
                onClick={() => setPlan(p.id)}
                style={{
                  padding: "10px 8px",
                  borderRadius: 8,
                  border: plan === p.id ? "2px solid #4f46e5" : "1px solid #d4d4d8",
                  background: plan === p.id ? "#eef2ff" : "#ffffff",
                  color: "#09090b",
                  textAlign: "left",
                  cursor: "pointer",
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 13 }}>{p.name}</div>
                <div style={{ fontSize: 12, color: "#4f46e5", fontWeight: 700 }}>{p.price}</div>
                <div style={{ fontSize: 11, color: "#52525b", marginTop: 2 }}>{p.credits} credits</div>
              </button>
            ))}
          </div>
        </div>

        <label style={{ display: "grid", gap: 4, fontSize: 13, fontWeight: 500 }}>
          Email
          <input
            name="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            style={{ padding: "10px 12px", borderRadius: 8, border: "1px solid #d4d4d8" }}
          />
        </label>

        <label style={{ display: "grid", gap: 4, fontSize: 13, fontWeight: 500 }}>
          Password (min 8 chars)
          <input
            name="password"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            style={{ padding: "10px 12px", borderRadius: 8, border: "1px solid #d4d4d8" }}
          />
        </label>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <label style={{ display: "grid", gap: 4, fontSize: 13, fontWeight: 500 }}>
            Studio Name
            <input
              name="workspaceName"
              value={workspaceName}
              onChange={(e) => setWorkspaceName(e.target.value)}
              placeholder="My Studio"
              style={{ padding: "9px 10px", borderRadius: 8, border: "1px solid #d4d4d8" }}
            />
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 13, fontWeight: 500 }}>
            Playbook
            <select
              name="playbookType"
              value={playbookType}
              onChange={(e) => setPlaybookType(e.target.value as PlaybookId)}
              style={{ padding: "9px 10px", borderRadius: 8, border: "1px solid #d4d4d8", background: "#fff" }}
            >
              <option value="creator">Creator</option>
              <option value="agency">Agency</option>
              <option value="newsroom">Newsroom</option>
              <option value="business">Business</option>
            </select>
          </label>
        </div>

        {error && <div style={{ fontSize: 13, color: "#dc2626", background: "#fef2f2", padding: 10, borderRadius: 8 }}>{error}</div>}

        <button
          type="submit"
          disabled={loading}
          style={{ background: "#09090b", color: "#ffffff", border: "none", borderRadius: 8, padding: "11px 16px", fontWeight: 600, cursor: "pointer" }}
        >
          {loading ? "Redirecting to Stripe..." : `Continue to Stripe (${PLANS.find((p) => p.id === plan)?.price})`}
        </button>

        <p style={{ fontSize: 13, color: "#52525b", textAlign: "center", margin: 0 }}>
          Already have an account? <Link href="/login" style={{ color: "#4f46e5", fontWeight: 600 }}>Sign in</Link>
        </p>
      </form>
    </div>
  );
}
