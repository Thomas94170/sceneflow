"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { WorkspaceSelector, type SelectedWorkspace } from "@/components/WorkspaceSelector";

interface LedgerEntry {
  id: string;
  delta: number;
  reason: string;
  stripeEventId: string | null;
  createdAt: string;
}

const PLANS = [
  { id: "starter" as const, name: "Starter", price: "$49/mo", credits: 20 },
  { id: "growth" as const, name: "Growth", price: "$129/mo", credits: 45 },
  { id: "agency" as const, name: "Agency", price: "$299/mo", credits: 130 },
];

export default function BillingSettingsPage() {
  const [selected, setSelected] = useState<SelectedWorkspace | null>(null);
  const [creditBalance, setCreditBalance] = useState<number>(0);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [status, setStatus] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!selected) return;
    const qs = new URLSearchParams({ workspaceId: selected.workspaceId, userId: selected.userId });
    fetch(`/api/billing?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { creditBalance?: number; ledger?: LedgerEntry[] } | null) => {
        if (!data) return;
        setCreditBalance(data.creditBalance ?? 0);
        setLedger(data.ledger ?? []);
      })
      .catch(() => setLedger([]));
  }, [selected]);

  async function onSubscribe(plan: "starter" | "growth" | "agency") {
    if (!selected || loadingPlan) return;
    setLoadingPlan(plan);
    setStatus(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: selected.workspaceId,
          userId: selected.userId,
          plan,
          idempotencyKey: `checkout-${plan}-${Date.now()}`,
        }),
      });
      const data = (await res.json()) as { checkoutUrl?: string; error?: string };
      if (!res.ok || !data.checkoutUrl) {
        setStatus({ type: "error", text: data.error ?? "Checkout creation failed" });
        return;
      }
      if (!data.checkoutUrl.includes("cs_test_starter") && !data.checkoutUrl.includes("cs_test_growth") && !data.checkoutUrl.includes("cs_test_agency")) {
        window.location.href = data.checkoutUrl;
        return;
      }
      setStatus({ type: "ok", text: `Stripe Checkout session ready: ${data.checkoutUrl}` });
    } catch {
      setStatus({ type: "error", text: "Network error creating checkout session." });
    } finally {
      setLoadingPlan(null);
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", padding: 32 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>Settings — Billing &amp; Credit Ledger</h1>
          <p style={{ fontSize: 14, color: "#a1a1aa" }}>
            Current balance: <strong style={{ color: "#34d399" }}>{creditBalance} credits</strong>
          </p>
        </div>
        <Link href="/dashboard" style={{ color: "#a1a1aa", fontSize: 14, textDecoration: "none" }}>
          ← Back to Studio
        </Link>
      </header>

      <WorkspaceSelector onSelect={setSelected} />

      <div style={{ maxWidth: 880, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 16, marginBottom: 24 }}>
        {PLANS.map((p) => (
          <div
            key={p.id}
            style={{
              background: "#111115",
              border: "1px solid #27272a",
              borderRadius: 12,
              padding: 20,
              display: "grid",
              gap: 10,
            }}
          >
            <div style={{ fontSize: 16, fontWeight: 700 }}>{p.name}</div>
            <div style={{ fontSize: 24, fontWeight: 800, color: "#818cf8" }}>{p.price}</div>
            <div style={{ fontSize: 13, color: "#a1a1aa" }}>{p.credits} render credits / month</div>
            <button
              type="button"
              disabled={!selected || loadingPlan !== null}
              onClick={() => void onSubscribe(p.id)}
              style={{
                background: selected && !loadingPlan ? "#6366f1" : "#3f3f46",
                color: "#ffffff",
                padding: "9px 14px",
                borderRadius: 8,
                fontWeight: 600,
                border: "none",
                cursor: selected && !loadingPlan ? "pointer" : "not-allowed",
              }}
            >
              {loadingPlan === p.id ? "Creating Checkout..." : `Subscribe ${p.name}`}
            </button>
          </div>
        ))}
      </div>

      {status && (
        <p style={{ maxWidth: 880, fontSize: 13, color: status.type === "ok" ? "#34d399" : "#fda4af", marginBottom: 20 }}>
          {status.text}
        </p>
      )}

      <div style={{ maxWidth: 880, background: "#111115", border: "1px solid #27272a", borderRadius: 12, padding: 20, display: "grid", gap: 8 }}>
        <strong style={{ fontSize: 14 }}>Credit Ledger Audit ({ledger.length})</strong>
        {ledger.map((entry) => (
          <div
            key={entry.id}
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: 13,
              padding: "8px 10px",
              borderRadius: 8,
              background: "#18181b",
            }}
          >
            <span>{entry.reason}</span>
            <strong style={{ color: entry.delta >= 0 ? "#34d399" : "#fda4af" }}>
              {entry.delta >= 0 ? `+${entry.delta}` : entry.delta}
            </strong>
          </div>
        ))}
      </div>
    </div>
  );
}
