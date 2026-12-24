"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { WorkspaceSelector, type SelectedWorkspace } from "@/components/WorkspaceSelector";

interface AutomatedProject {
  id: string;
  title: string;
  status: string;
  sourceTrigger: string;
  externalId: string | null;
}

export default function AutomationsPage() {
  const [selected, setSelected] = useState<SelectedWorkspace | null>(null);
  const [sourceTrigger, setSourceTrigger] = useState<"rss" | "notion" | "slack" | "webhook">("rss");
  const [externalId, setExternalId] = useState("");
  const [title, setTitle] = useState("");
  const [briefText, setBriefText] = useState("");
  const [monthlyCap, setMonthlyCap] = useState(10);
  const [monthlyCount, setMonthlyCount] = useState(0);
  const [projects, setProjects] = useState<AutomatedProject[]>([]);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!selected) return;
    const qs = new URLSearchParams({ workspaceId: selected.workspaceId, userId: selected.userId });
    fetch(`/api/automations?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            autoRenderMonthlyCap?: number;
            monthlyAutoCount?: number;
            automatedProjects?: AutomatedProject[];
          } | null,
        ) => {
          if (!data) return;
          setMonthlyCap(data.autoRenderMonthlyCap ?? 10);
          setMonthlyCount(data.monthlyAutoCount ?? 0);
          setProjects(data.automatedProjects ?? []);
        },
      )
      .catch(() => setProjects([]));
  }, [selected]);

  async function onTrigger(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || loading) return;
    setLoading(true);
    setStatus(null);
    try {
      const res = await fetch("/api/automations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: selected.workspaceId,
          userId: selected.userId,
          sourceTrigger,
          externalId: externalId || `auto-${Date.now()}`,
          title,
          briefText,
        }),
      });
      const data = (await res.json()) as {
        project?: AutomatedProject;
        deduplicated?: boolean;
        monthlyAutoCount?: number;
        error?: string;
      };
      if (!res.ok || !data.project) {
        setStatus({ type: "error", text: data.error ?? "Trigger failed" });
        return;
      }
      if (!data.deduplicated) {
        setProjects((prev) => [data.project!, ...prev]);
        setMonthlyCount(data.monthlyAutoCount ?? monthlyCount + 1);
      }
      setTitle("");
      setBriefText("");
      setExternalId("");
      setStatus({
        type: "ok",
        text: data.deduplicated
          ? "Duplicate external_id ignored (idempotent)."
          : `Draft project created via ${sourceTrigger} (0 GPU credits spent).`,
      });
    } catch {
      setStatus({ type: "error", text: "Network error triggering automation." });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", padding: 32 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>Automations — Zero-Friction Ingestion</h1>
          <p style={{ fontSize: 14, color: "#a1a1aa" }}>
            RSS, Notion, Slack &amp; Webhook triggers run Draft-first within your monthly cap ({monthlyCount}/{monthlyCap}).
          </p>
        </div>
        <Link href="/dashboard" style={{ color: "#a1a1aa", fontSize: 14, textDecoration: "none" }}>
          ← Back to Studio
        </Link>
      </header>

      <WorkspaceSelector onSelect={setSelected} />

      {selected && (
        <div
          style={{
            maxWidth: 640,
            marginBottom: 16,
            padding: 12,
            borderRadius: 8,
            background: "#111115",
            border: "1px solid #27272a",
            fontSize: 12,
            color: "#a1a1aa",
          }}
        >
          Webhook Endpoint: <code style={{ color: "#818cf8" }}>/api/webhooks/ingest/{selected.workspaceId}</code>
        </div>
      )}

      <form
        onSubmit={onTrigger}
        style={{
          maxWidth: 640,
          background: "#111115",
          border: "1px solid #27272a",
          borderRadius: 12,
          padding: 20,
          marginBottom: 24,
          display: "grid",
          gap: 10,
        }}
      >
        <select
          data-testid="automation-source-select"
          value={sourceTrigger}
          onChange={(e) => setSourceTrigger(e.target.value as typeof sourceTrigger)}
          style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
        >
          <option value="rss">RSS Feed Item</option>
          <option value="notion">Notion Database Trigger</option>
          <option value="slack">Slack Slash Command</option>
          <option value="webhook">Inbound Webhook (n8n / Zapier / Make)</option>
        </select>

        <input
          placeholder="External ID (optional, for idempotency)"
          value={externalId}
          onChange={(e) => setExternalId(e.target.value)}
          data-testid="automation-external-id"
          style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
        />

        <input
          placeholder="Ingested Title (e.g. Weekly AI Digest)"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          data-testid="automation-title"
          style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
        />

        <textarea
          placeholder="Ingested content / article summary..."
          value={briefText}
          onChange={(e) => setBriefText(e.target.value)}
          required
          rows={3}
          data-testid="automation-brief"
          style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
        />

        <button
          type="submit"
          disabled={!selected || loading}
          data-testid="trigger-automation-btn"
          style={{
            background: selected && !loading ? "#6366f1" : "#3f3f46",
            color: "#ffffff",
            padding: "10px 14px",
            borderRadius: 8,
            fontWeight: 600,
            border: "none",
            cursor: selected && !loading ? "pointer" : "not-allowed",
          }}
        >
          {loading ? "Ingesting..." : "Ingest as Draft Project"}
        </button>

        {status && (
          <p style={{ fontSize: 13, color: status.type === "ok" ? "#34d399" : "#fda4af", margin: 0 }}>{status.text}</p>
        )}
      </form>

      <div style={{ maxWidth: 640, display: "grid", gap: 8 }}>
        <strong style={{ fontSize: 14 }}>Ingested Draft Projects ({projects.length})</strong>
        {projects.map((p) => (
          <div
            key={p.id}
            data-testid="automated-project-item"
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
              <strong>{p.title}</strong>
              <div style={{ fontSize: 11, color: "#a1a1aa" }}>
                Trigger: {p.sourceTrigger} · External ID: {p.externalId ?? "n/a"}
              </div>
            </div>
            <Link href={`/projects/${encodeURIComponent(p.id)}/edit`} style={{ color: "#818cf8", fontSize: 12 }}>
              Open Studio →
            </Link>
          </div>
        ))}
      </div>
    </div>
  );
}
