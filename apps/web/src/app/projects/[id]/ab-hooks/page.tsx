"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { WorkspaceSelector, type SelectedWorkspace } from "@/components/WorkspaceSelector";
import type { SceneGraph } from "@sceneflow/timeline-schema";

interface HookVariantResult {
  label: "A" | "B" | "C";
  hookText: string;
  introRenderUrl: string;
  concatenatedRenderUrl: string;
}

export default function AbHooksLabPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: projectId } = use(params);
  const [selected, setSelected] = useState<SelectedWorkspace | null>(null);
  const [projectTitle, setProjectTitle] = useState("Loading...");
  const [hookA, setHookA] = useState("");
  const [hookB, setHookB] = useState("");
  const [hookC, setHookC] = useState("");
  const [loading, setLoading] = useState(false);
  const [renderedHooks, setRenderedHooks] = useState<HookVariantResult[]>([]);
  const [metrics, setMetrics] = useState<{
    introGpuCallsMade: number;
    bodyGpuCallsMade: number;
    creditBalance: number;
  } | null>(null);
  const [status, setStatus] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!selected) return;
    const qs = new URLSearchParams({
      workspaceId: selected.workspaceId,
      userId: selected.userId,
    });
    fetch(`/api/projects/${encodeURIComponent(projectId)}?${qs.toString()}`)
      .then(async (res) => {
        const data = (await res.json()) as {
          project?: { title: string; sceneGraphJson: SceneGraph };
          error?: string;
        };
        if (!res.ok || !data.project) {
          setStatus({ type: "error", text: data.error ?? "Unable to load project" });
          return;
        }
        setProjectTitle(data.project.title);
        const baseIntro =
          data.project.sceneGraphJson?.segments?.find((s) => s.role === "intro")?.scriptText ??
          data.project.title;
        setHookA((prev) => prev || baseIntro);
        setHookB((prev) => prev || `Stop scrolling: ${baseIntro}`);
        setHookC((prev) => prev || `3-second secret: ${baseIntro}`);
      })
      .catch(() => {
        setStatus({ type: "error", text: "Network error while loading project." });
      });
  }, [projectId, selected]);

  async function onGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || loading) return;
    setLoading(true);
    setStatus(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/ab-hooks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: selected.workspaceId,
          userId: selected.userId,
          idempotencyKey: typeof crypto !== "undefined" ? crypto.randomUUID() : `${Date.now()}`,
          hooks: [
            { label: "A", hookText: hookA },
            { label: "B", hookText: hookB },
            { label: "C", hookText: hookC },
          ],
        }),
      });
      const data = (await res.json()) as {
        renderedHooks?: HookVariantResult[];
        introGpuCallsMade?: number;
        bodyGpuCallsMade?: number;
        creditBalance?: number;
        error?: string;
      };
      if (!res.ok || !data.renderedHooks) {
        setStatus({ type: "error", text: data.error ?? "Failed to generate A/B hooks" });
        return;
      }
      setRenderedHooks(data.renderedHooks);
      setMetrics({
        introGpuCallsMade: data.introGpuCallsMade ?? 0,
        bodyGpuCallsMade: data.bodyGpuCallsMade ?? 0,
        creditBalance: data.creditBalance ?? 0,
      });
      setStatus({
        type: "ok",
        text: "3 A/B intro variants rendered and concatenated with cached body.",
      });
    } catch {
      setStatus({ type: "error", text: "Network error while generating A/B hooks." });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", padding: 32 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>A/B Hooks Lab — {projectTitle}</h1>
          <p style={{ fontSize: 14, color: "#a1a1aa" }}>
            Test 3 intro hooks (0–3s) without re-rendering the cached body segment.
          </p>
        </div>
        <div style={{ display: "flex", gap: 16 }}>
          <Link
            href={`/projects/${encodeURIComponent(projectId)}/edit`}
            style={{ color: "#a1a1aa", fontSize: 14, textDecoration: "none" }}
          >
            ← Back to Studio
          </Link>
        </div>
      </header>

      <WorkspaceSelector onSelect={setSelected} />

      <form
        onSubmit={onGenerate}
        style={{
          maxWidth: 960,
          background: "#111115",
          border: "1px solid #27272a",
          borderRadius: 12,
          padding: 24,
          display: "grid",
          gap: 14,
          marginBottom: 24,
        }}
      >
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
          <label style={{ fontSize: 13 }}>
            Hook Variant A (0–3s)
            <textarea
              data-testid="hook-input-A"
              value={hookA}
              onChange={(e) => setHookA(e.target.value)}
              required
              rows={3}
              style={{ width: "100%", marginTop: 6, padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
            />
          </label>
          <label style={{ fontSize: 13 }}>
            Hook Variant B (0–3s)
            <textarea
              data-testid="hook-input-B"
              value={hookB}
              onChange={(e) => setHookB(e.target.value)}
              required
              rows={3}
              style={{ width: "100%", marginTop: 6, padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
            />
          </label>
          <label style={{ fontSize: 13 }}>
            Hook Variant C (0–3s)
            <textarea
              data-testid="hook-input-C"
              value={hookC}
              onChange={(e) => setHookC(e.target.value)}
              required
              rows={3}
              style={{ width: "100%", marginTop: 6, padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={!selected || loading}
          data-testid="generate-ab-hooks-btn"
          style={{
            background: selected && !loading ? "#6366f1" : "#3f3f46",
            color: "#ffffff",
            padding: "11px 16px",
            borderRadius: 8,
            fontWeight: 700,
            border: "none",
            cursor: selected && !loading ? "pointer" : "not-allowed",
          }}
        >
          {loading ? "Rendering 3 Intro Hooks..." : "Generate 3 A/B Hook Variants (1 Credit)"}
        </button>

        {status && (
          <p style={{ fontSize: 13, color: status.type === "ok" ? "#34d399" : "#fda4af" }}>{status.text}</p>
        )}
      </form>

      {renderedHooks.length > 0 && (
        <section style={{ maxWidth: 960, display: "grid", gap: 16 }}>
          {metrics && (
            <div style={{ fontSize: 13, color: "#a1a1aa" }}>
              Intro GPU calls: <strong style={{ color: "#fafafa" }}>{metrics.introGpuCallsMade}</strong> ·
              Body GPU calls: <strong style={{ color: "#34d399" }}>{metrics.bodyGpuCallsMade}</strong> ·
              Remaining credits: <strong style={{ color: "#fafafa" }}>{metrics.creditBalance}</strong>
            </div>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14 }}>
            {renderedHooks.map((v) => (
              <div
                key={v.label}
                data-testid={`ab-variant-${v.label}`}
                style={{
                  background: "#111115",
                  border: "1px solid #27272a",
                  borderRadius: 12,
                  padding: 16,
                  display: "grid",
                  gap: 8,
                }}
              >
                <span style={{ fontSize: 12, fontWeight: 700, color: "#818cf8" }}>
                  Variant {v.label}
                </span>
                <div style={{ fontSize: 14, color: "#fafafa" }}>{v.hookText}</div>
                <div style={{ fontSize: 11, color: "#a1a1aa", wordBreak: "break-all" }}>
                  FFmpeg Concat: {v.concatenatedRenderUrl}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
