"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { WorkspaceSelector, type SelectedWorkspace } from "@/components/WorkspaceSelector";

type Provider = "youtube" | "tiktok" | "instagram" | "linkedin";

interface IntegrationItem {
  id: string;
  provider: Provider;
  externalAccountName: string | null;
}

const PROVIDERS: Array<{ id: Provider; label: string }> = [
  { id: "youtube", label: "YouTube (Shorts & 16:9)" },
  { id: "tiktok", label: "TikTok" },
  { id: "instagram", label: "Instagram (Reels & Carousels)" },
  { id: "linkedin", label: "LinkedIn" },
];

export default function IntegrationsSettingsPage() {
  const [selected, setSelected] = useState<SelectedWorkspace | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationItem[]>([]);
  const [provider, setProvider] = useState<Provider>("youtube");
  const [accountName, setAccountName] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [status, setStatus] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!selected) return;
    const qs = new URLSearchParams({ workspaceId: selected.workspaceId, userId: selected.userId });
    fetch(`/api/integrations?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { integrations?: IntegrationItem[] } | null) => setIntegrations(data?.integrations ?? []))
      .catch(() => setIntegrations([]));
  }, [selected]);

  async function onConnect(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setStatus(null);
    try {
      const res = await fetch("/api/integrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: selected.workspaceId,
          userId: selected.userId,
          provider,
          externalAccountName: accountName,
          accessToken,
        }),
      });
      const data = (await res.json()) as { integration?: IntegrationItem; error?: string };
      if (!res.ok || !data.integration) {
        setStatus({ type: "error", text: data.error ?? "Failed to connect" });
        return;
      }
      setIntegrations((prev) => [...prev.filter((i) => i.provider !== provider), data.integration!]);
      setAccountName("");
      setAccessToken("");
      setStatus({ type: "ok", text: `${provider} connected with AES-256-GCM encrypted token.` });
    } catch {
      setStatus({ type: "error", text: "Network error connecting provider." });
    }
  }

  async function onDisconnect(p: Provider) {
    if (!selected) return;
    const qs = new URLSearchParams({
      workspaceId: selected.workspaceId,
      userId: selected.userId,
      provider: p,
    });
    const res = await fetch(`/api/integrations?${qs.toString()}`, { method: "DELETE" });
    if (res.ok) {
      setIntegrations((prev) => prev.filter((i) => i.provider !== p));
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", padding: 32 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>Settings — Social OAuth Integrations</h1>
          <p style={{ fontSize: 14, color: "#a1a1aa" }}>
            Connect YouTube, TikTok, Instagram, and LinkedIn per workspace (encrypted AES-256-GCM).
          </p>
        </div>
        <Link href="/dashboard" style={{ color: "#a1a1aa", fontSize: 14, textDecoration: "none" }}>
          ← Back to Studio
        </Link>
      </header>

      <WorkspaceSelector onSelect={setSelected} />

      <form
        onSubmit={onConnect}
        style={{
          maxWidth: 560,
          background: "#111115",
          border: "1px solid #27272a",
          borderRadius: 12,
          padding: 20,
          marginBottom: 20,
          display: "grid",
          gap: 10,
        }}
      >
        <select
          value={provider}
          onChange={(e) => setProvider(e.target.value as Provider)}
          style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
        >
          {PROVIDERS.map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </select>
        <input
          placeholder="Channel / Account Handle (e.g. @sceneflow_official)"
          value={accountName}
          onChange={(e) => setAccountName(e.target.value)}
          style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
        />
        <input
          placeholder="OAuth Access Token (encrypted in DB)"
          value={accessToken}
          onChange={(e) => setAccessToken(e.target.value)}
          required
          style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
        />
        <button
          type="submit"
          disabled={!selected}
          style={{
            background: selected ? "#6366f1" : "#3f3f46",
            color: "#ffffff",
            padding: "10px 14px",
            borderRadius: 8,
            fontWeight: 600,
            border: "none",
            cursor: selected ? "pointer" : "not-allowed",
          }}
        >
          Connect Social Account
        </button>
        {status && (
          <p style={{ fontSize: 13, color: status.type === "ok" ? "#34d399" : "#fda4af", margin: 0 }}>{status.text}</p>
        )}
      </form>

      <div style={{ maxWidth: 560, display: "grid", gap: 8 }}>
        {integrations.map((i) => (
          <div
            key={i.id}
            style={{
              background: "#111115",
              border: "1px solid #27272a",
              borderRadius: 8,
              padding: 12,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              fontSize: 13,
            }}
          >
            <div>
              <strong style={{ color: "#818cf8" }}>{i.provider.toUpperCase()}</strong> · {i.externalAccountName}
            </div>
            <button
              type="button"
              onClick={() => void onDisconnect(i.provider)}
              style={{ fontSize: 11, padding: "4px 8px", borderRadius: 6, border: "1px solid #3f3f46", background: "#18181b", color: "#fda4af", cursor: "pointer" }}
            >
              Disconnect
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
