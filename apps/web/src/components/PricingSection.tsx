"use client";

import Link from "next/link";
import { useState } from "react";

const PLANS = [
  {
    name: "Starter",
    monthly: 49,
    desc: "For solo creators testing multilingual A/B hooks.",
    features: [
      "15 generated video minutes / mo",
      "1 consistent synthetic avatar + multilingual voice",
      "3x A/B intro hooks (segmented render)",
      "9:16 vertical export + dynamic captions",
    ],
    highlighted: false,
  },
  {
    name: "Pro",
    monthly: 129,
    desc: "For growth teams & newsrooms scaling retention.",
    features: [
      "50 generated video minutes / mo",
      "YouTube OAuth + Vision screenshot retention loop",
      "Multi-repurposing (9:16, 16:9, 4:5 Carousel, Thumbnail)",
      "Brave Search fact-checking & source overlays",
    ],
    highlighted: true,
  },
  {
    name: "Agency",
    monthly: 299,
    desc: "For agencies & automated media pipelines.",
    features: [
      "150 generated video minutes / mo",
      "Frame.io-like review links + RBAC approval gates",
      "RSS, Notion, Slack & n8n/Zapier webhooks (Draft-first)",
      "Priority GPU routing + premium API fallback",
    ],
    highlighted: false,
  },
];

export function PricingSection() {
  const [annual, setAnnual] = useState(false);

  return (
    <section id="pricing" style={{ maxWidth: 1080, margin: "0 auto", padding: "72px 24px" }}>
      <div style={{ textAlign: "center", marginBottom: 40 }}>
        <h2 style={{ fontSize: 32, fontWeight: 700, letterSpacing: "-0.02em", marginBottom: 10 }}>
          Predictable Pricing Built for Growth
        </h2>
        <p style={{ fontSize: 16, color: "#52525b", marginBottom: 20 }}>
          Start free, pay only for generated minutes—never for timeline edits or full-screen B-roll.
        </p>

        <div style={{ display: "inline-flex", gap: 6, padding: 4, borderRadius: 999, background: "#f4f4f5" }}>
          <button
            type="button"
            onClick={() => setAnnual(false)}
            style={{
              padding: "7px 16px",
              borderRadius: 999,
              fontSize: 13,
              fontWeight: 600,
              border: "none",
              cursor: "pointer",
              background: !annual ? "#09090b" : "transparent",
              color: !annual ? "#ffffff" : "#52525b",
            }}
          >
            Monthly
          </button>
          <button
            type="button"
            data-testid="billing-annual-toggle"
            onClick={() => setAnnual(true)}
            style={{
              padding: "7px 16px",
              borderRadius: 999,
              fontSize: 13,
              fontWeight: 600,
              border: "none",
              cursor: "pointer",
              background: annual ? "#09090b" : "transparent",
              color: annual ? "#ffffff" : "#52525b",
            }}
          >
            Annual (Save 20%)
          </button>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 20 }}>
        {PLANS.map((plan) => {
          const price = annual ? Math.round(plan.monthly * 0.8) : plan.monthly;
          return (
            <div
              key={plan.name}
              style={{
                borderRadius: 14,
                border: plan.highlighted ? "2px solid #6366f1" : "1px solid #e4e4e7",
                background: "#ffffff",
                padding: 28,
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
              }}
            >
              <div>
                <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 6 }}>{plan.name}</div>
                <p style={{ fontSize: 13, color: "#52525b", marginBottom: 18 }}>{plan.desc}</p>
                <div style={{ fontSize: 36, fontWeight: 700, marginBottom: 20 }} data-testid={`price-${plan.name.toLowerCase()}`}>
                  ${price}
                  <span style={{ fontSize: 14, fontWeight: 500, color: "#71717a" }}>/mo</span>
                </div>
                <ul style={{ listStyle: "none", display: "grid", gap: 10, fontSize: 13, color: "#27272a", marginBottom: 24 }}>
                  {plan.features.map((f) => (
                    <li key={f}>✓ {f}</li>
                  ))}
                </ul>
              </div>
              <Link
                href="/signup"
                style={{
                  display: "block",
                  textAlign: "center",
                  padding: "11px 16px",
                  borderRadius: 8,
                  fontWeight: 600,
                  fontSize: 14,
                  textDecoration: "none",
                  background: plan.highlighted ? "#6366f1" : "#09090b",
                  color: "#ffffff",
                }}
              >
                Start Free Trial
              </Link>
            </div>
          );
        })}
      </div>
    </section>
  );
}
