"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { saveClientSession } from "@/lib/client-session";

const PLAYBOOKS = [
  { id: "creator", title: "Creator Growth", desc: "A/B hooks, retention loop & 9:16 shorts" },
  { id: "agency", title: "Agency & Team", desc: "Client review links, RBAC & approval gates" },
  { id: "newsroom", title: "Newsroom & Media", desc: "Fact-check citations & source overlays" },
  { id: "business", title: "Business & Automation", desc: "RSS/Notion/Slack Draft-first pipelines" },
] as const;

function OnboardingForm() {
  const router = useRouter();
  const params = useSearchParams();
  const userId = params.get("userId") ?? "demo_user";

  const [name, setName] = useState("My Workspace");
  const [playbook, setPlaybook] = useState<(typeof PLAYBOOKS)[number]["id"]>("creator");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, playbookType: playbook, ownerUserId: userId }),
      });
      const data = (await res.json()) as { workspace?: { id: string; name: string }; error?: string };
      if (!res.ok || !data.workspace) {
        setError(data.error ?? "Failed to create workspace");
        return;
      }
      saveClientSession({
        userId,
        workspaceId: data.workspace.id,
        workspaceName: data.workspace.name,
      });
      router.push("/dashboard");
    } catch {
      setError("Network error while creating workspace");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", display: "grid", placeItems: "center", padding: 24 }}>
      <form
        onSubmit={onSubmit}
        style={{
          width: "100%",
          maxWidth: 560,
          background: "#111115",
          border: "1px solid #27272a",
          borderRadius: 16,
          padding: 32,
        }}
      >
        <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 8 }}>Choose your SceneFlow Playbook</h1>
        <p style={{ fontSize: 14, color: "#a1a1aa", marginBottom: 22 }}>
          This configures your default Director rules and workspace presets.
        </p>

        {error && (
          <div style={{ color: "#f43f5e", fontSize: 13, marginBottom: 14 }} role="alert">
            {error}
          </div>
        )}

        <label style={{ display: "block", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Workspace Name</label>
        <input
          type="text"
          name="workspaceName"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          style={{
            width: "100%",
            padding: "10px 12px",
            borderRadius: 8,
            border: "1px solid #3f3f46",
            background: "#18181b",
            color: "#fafafa",
            marginBottom: 18,
          }}
        />

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 24 }}>
          {PLAYBOOKS.map((item) => {
            const active = playbook === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPlaybook(item.id)}
                style={{
                  textAlign: "left",
                  padding: 14,
                  borderRadius: 10,
                  border: active ? "1.5px solid #6366f1" : "1px solid #27272a",
                  background: active ? "#1e1b4b" : "#18181b",
                  color: "#fafafa",
                  cursor: "pointer",
                }}
              >
                <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 4 }}>{item.title}</div>
                <div style={{ fontSize: 12, color: "#a1a1aa" }}>{item.desc}</div>
              </button>
            );
          })}
        </div>

        <button
          type="submit"
          disabled={loading}
          style={{
            width: "100%",
            background: "#6366f1",
            color: "#ffffff",
            padding: "12px 16px",
            borderRadius: 8,
            fontWeight: 600,
            border: "none",
            cursor: "pointer",
          }}
        >
          {loading ? "Setting up workspace..." : "Launch Studio"}
        </button>
      </form>
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: "100vh", background: "#09090b" }} />}>
      <OnboardingForm />
    </Suspense>
  );
}
