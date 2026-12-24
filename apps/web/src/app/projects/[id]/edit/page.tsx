"use client";

import Link from "next/link";
import { use, useEffect, useMemo, useState } from "react";
import { WorkspaceSelector, type SelectedWorkspace } from "@/components/WorkspaceSelector";
import type { SceneGraph, SceneSegment } from "@sceneflow/timeline-schema";

interface ProjectRecord {
  id: string;
  title: string;
  status: string;
  sceneGraphJson: SceneGraph;
}

interface VariantRecord {
  id: string;
  variantLabel: string | null;
  format: string;
  renderUrl: string | null;
}

export default function ProjectStudioEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: projectId } = use(params);
  const [selected, setSelected] = useState<SelectedWorkspace | null>(null);
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [variants, setVariants] = useState<VariantRecord[]>([]);
  const [sceneGraph, setSceneGraph] = useState<SceneGraph | null>(null);
  const [playing, setPlaying] = useState(false);
  const [playheadMs, setPlayheadMs] = useState(0);
  const [saving, setSaving] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [renderMeta, setRenderMeta] = useState<{
    renderUrl: string;
    lipSyncSkippedCount: number;
    avatarCallsMade: number;
    creditBalance: number;
  } | null>(null);
  const [status, setStatus] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!selected) return;
    setStatus(null);
    const qs = new URLSearchParams({
      workspaceId: selected.workspaceId,
      userId: selected.userId,
    });
    fetch(`/api/projects/${encodeURIComponent(projectId)}?${qs.toString()}`)
      .then(async (res) => {
        const data = (await res.json()) as {
          project?: ProjectRecord;
          variants?: VariantRecord[];
          error?: string;
        };
        if (!res.ok || !data.project) {
          setStatus({ type: "error", text: data.error ?? "Unable to load project" });
          return;
        }
        setProject(data.project);
        setVariants(data.variants ?? []);
        setSceneGraph(data.project.sceneGraphJson);
      })
      .catch(() => {
        setStatus({ type: "error", text: "Network error while loading project." });
      });
  }, [projectId, selected]);

  const totalDurationMs = useMemo(() => {
    if (!sceneGraph?.segments?.length) return 15000;
    return Math.max(...sceneGraph.segments.map((s) => s.endMs));
  }, [sceneGraph]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setPlayheadMs((prev) => {
        const next = prev + 250;
        return next >= totalDurationMs ? 0 : next;
      });
    }, 250);
    return () => window.clearInterval(timer);
  }, [playing, totalDurationMs]);

  const activeSegment: SceneSegment | null = useMemo(() => {
    if (!sceneGraph?.segments?.length) return null;
    return (
      sceneGraph.segments.find((s) => playheadMs >= s.startMs && playheadMs < s.endMs) ??
      sceneGraph.segments[0]
    );
  }, [sceneGraph, playheadMs]);

  const activeWord = useMemo(() => {
    if (!activeSegment) return "";
    if (activeSegment.words?.length) {
      const found = activeSegment.words.find(
        (w) => playheadMs >= w.startMs && playheadMs < w.endMs,
      );
      if (found) return found.word;
    }
    const words = activeSegment.scriptText.split(/\s+/).filter(Boolean);
    if (words.length === 0) return "";
    const progress = Math.max(
      0,
      Math.min(0.99, (playheadMs - activeSegment.startMs) / Math.max(1, activeSegment.endMs - activeSegment.startMs)),
    );
    return words[Math.floor(progress * words.length)] ?? words[0];
  }, [activeSegment, playheadMs]);

  function updateSegment(segmentId: string, patch: Partial<SceneSegment>) {
    setSceneGraph((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        segments: prev.segments.map((s) => (s.id === segmentId ? { ...s, ...patch } : s)),
      };
    });
  }

  async function onSaveTimeline() {
    if (!selected || !sceneGraph || saving) return;
    setSaving(true);
    setStatus(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: selected.workspaceId,
          userId: selected.userId,
          sceneGraph,
        }),
      });
      const data = (await res.json()) as { project?: ProjectRecord; error?: string };
      if (!res.ok || !data.project) {
        setStatus({ type: "error", text: data.error ?? "Failed to save timeline" });
        return;
      }
      setProject(data.project);
      setStatus({ type: "ok", text: "Timeline saved." });
    } catch {
      setStatus({ type: "error", text: "Network error while saving timeline." });
    } finally {
      setSaving(false);
    }
  }

  async function onRender() {
    if (!selected || !sceneGraph || rendering) return;
    setRendering(true);
    setStatus(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/render`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: selected.workspaceId,
          userId: selected.userId,
          sceneGraph,
        }),
      });
      const data = (await res.json()) as {
        renderUrl?: string;
        lipSyncSkippedCount?: number;
        avatarCallsMade?: number;
        creditBalance?: number;
        sceneGraph?: SceneGraph;
        variant?: VariantRecord;
        error?: string;
      };
      if (!res.ok || !data.renderUrl) {
        setStatus({ type: "error", text: data.error ?? "Render failed" });
        return;
      }
      if (data.sceneGraph) setSceneGraph(data.sceneGraph);
      if (data.variant) setVariants([data.variant]);
      setRenderMeta({
        renderUrl: data.renderUrl,
        lipSyncSkippedCount: data.lipSyncSkippedCount ?? 0,
        avatarCallsMade: data.avatarCallsMade ?? 0,
        creditBalance: data.creditBalance ?? 0,
      });
      setStatus({
        type: "ok",
        text: `Render complete! Skipped GPU lip-sync on ${data.lipSyncSkippedCount ?? 0} B-roll segment(s).`,
      });
    } catch {
      setStatus({ type: "error", text: "Network error while rendering." });
    } finally {
      setRendering(false);
    }
  }

  const latestRenderUrl = renderMeta?.renderUrl ?? variants[0]?.renderUrl ?? null;

  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", padding: 32 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>
            Studio Editor — {project?.title ?? "Loading..."}
          </h1>
          <p style={{ fontSize: 14, color: "#a1a1aa" }}>
            Remotion 9:16 Preview, WhisperX word captions &amp; B-Roll GPU lip-sync skip.
          </p>
        </div>
        <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
          <Link
            href={`/projects/${encodeURIComponent(projectId)}/ab-hooks`}
            style={{
              background: "#18181b",
              border: "1px solid #3f3f46",
              color: "#fafafa",
              padding: "7px 12px",
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            A/B Hooks Lab →
          </Link>
          <Link href="/projects/new" style={{ color: "#a1a1aa", fontSize: 14, textDecoration: "none" }}>
            ← All Projects
          </Link>
          <Link href="/dashboard" style={{ color: "#a1a1aa", fontSize: 14, textDecoration: "none" }}>
            Studio Home
          </Link>
        </div>
      </header>

      <WorkspaceSelector onSelect={setSelected} />

      {status && (
        <div
          role="status"
          style={{
            maxWidth: 960,
            marginBottom: 16,
            padding: "10px 14px",
            borderRadius: 8,
            background: status.type === "ok" ? "#064e3b" : "#4c0519",
            color: status.type === "ok" ? "#34d399" : "#fda4af",
            fontSize: 13,
          }}
        >
          {status.text}
        </div>
      )}

      {sceneGraph && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 24, maxWidth: 1120 }}>
          <section style={{ display: "grid", gap: 14, alignContent: "start" }}>
            {sceneGraph.segments.map((seg) => (
              <div
                key={seg.id}
                data-testid={`segment-${seg.id}`}
                style={{
                  background: "#111115",
                  border: activeSegment?.id === seg.id ? "1px solid #6366f1" : "1px solid #27272a",
                  borderRadius: 12,
                  padding: 16,
                  display: "grid",
                  gap: 10,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: "#818cf8" }}>
                    {seg.role.toUpperCase()} ({seg.startMs / 1000}s – {seg.endMs / 1000}s)
                  </span>
                  <button
                    type="button"
                    onClick={() => setPlayheadMs(seg.startMs)}
                    style={{
                      fontSize: 11,
                      padding: "4px 8px",
                      borderRadius: 6,
                      border: "1px solid #3f3f46",
                      background: "#18181b",
                      color: "#d4d4d8",
                      cursor: "pointer",
                    }}
                  >
                    Jump to {seg.startMs / 1000}s
                  </button>
                </div>

                <textarea
                  aria-label={`Script for ${seg.role}`}
                  value={seg.scriptText}
                  onChange={(e) => updateSegment(seg.id, { scriptText: e.target.value })}
                  rows={3}
                  dir={sceneGraph.rtl ? "rtl" : "ltr"}
                  style={{
                    width: "100%",
                    padding: 10,
                    borderRadius: 8,
                    border: "1px solid #3f3f46",
                    background: "#18181b",
                    color: "#fafafa",
                    resize: "vertical",
                  }}
                />

                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "#d4d4d8" }}>
                  <input
                    type="checkbox"
                    checked={seg.skipLipSyncOnFullBroll}
                    onChange={(e) => updateSegment(seg.id, { skipLipSyncOnFullBroll: e.target.checked })}
                  />
                  Full-screen B-Roll (skip GPU lip-sync)
                </label>
              </div>
            ))}

            <div style={{ display: "flex", gap: 12 }}>
              <button
                type="button"
                onClick={onSaveTimeline}
                disabled={saving}
                style={{
                  flex: 1,
                  padding: "11px 16px",
                  borderRadius: 8,
                  border: "1px solid #3f3f46",
                  background: "#18181b",
                  color: "#fafafa",
                  fontWeight: 600,
                  cursor: saving ? "not-allowed" : "pointer",
                }}
              >
                {saving ? "Saving..." : "Save Timeline"}
              </button>
              <button
                type="button"
                onClick={onRender}
                disabled={rendering}
                data-testid="render-button"
                style={{
                  flex: 1,
                  padding: "11px 16px",
                  borderRadius: 8,
                  border: "none",
                  background: rendering ? "#3f3f46" : "#6366f1",
                  color: "#ffffff",
                  fontWeight: 700,
                  cursor: rendering ? "not-allowed" : "pointer",
                }}
              >
                {rendering ? "Rendering..." : "Render MP4"}
              </button>
            </div>
          </section>

          <aside style={{ display: "grid", gap: 16, alignContent: "start" }}>
            <div
              data-testid="remotion-preview"
              style={{
                width: "100%",
                maxWidth: 340,
                aspectRatio: sceneGraph.aspectRatio === "16:9" ? "16 / 9" : sceneGraph.aspectRatio === "4:5" ? "4 / 5" : "9 / 16",
                margin: "0 auto",
                background: activeSegment?.skipLipSyncOnFullBroll
                  ? "linear-gradient(160deg, #064e3b, #09090b 70%)"
                  : "linear-gradient(160deg, #312e81, #09090b 70%)",
                border: "1px solid #3f3f46",
                borderRadius: 16,
                padding: 20,
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#d4d4d8" }}>
                <span>{sceneGraph.aspectRatio} · {sceneGraph.fps}fps</span>
                <span>
                  {activeSegment?.skipLipSyncOnFullBroll ? "B-Roll (No Lip-Sync)" : "Avatar Talking-Head"}
                </span>
              </div>

              <div style={{ textAlign: "center", padding: "16px 8px" }}>
                <div
                  dir={sceneGraph.rtl ? "rtl" : "ltr"}
                  style={{
                    display: "inline-block",
                    background: "rgba(9, 9, 11, 0.85)",
                    padding: "8px 14px",
                    borderRadius: 8,
                    fontSize: 20,
                    fontWeight: 800,
                    color: "#facc15",
                  }}
                >
                  {activeWord || "..."}
                </div>
                <p
                  dir={sceneGraph.rtl ? "rtl" : "ltr"}
                  style={{ fontSize: 13, color: "#e4e4e7", marginTop: 12 }}
                >
                  {activeSegment?.scriptText}
                </p>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  style={{
                    padding: "6px 12px",
                    borderRadius: 6,
                    border: "none",
                    background: "#fafafa",
                    color: "#09090b",
                    fontWeight: 700,
                    fontSize: 12,
                    cursor: "pointer",
                  }}
                >
                  {playing ? "Pause" : "Play"}
                </button>
                <input
                  type="range"
                  min={0}
                  max={totalDurationMs}
                  step={250}
                  value={playheadMs}
                  onChange={(e) => setPlayheadMs(Number(e.target.value))}
                  style={{ flex: 1 }}
                />
                <span style={{ fontSize: 11, color: "#a1a1aa" }}>
                  {(playheadMs / 1000).toFixed(1)}s
                </span>
              </div>
            </div>

            {latestRenderUrl && (
              <div
                data-testid="render-output"
                style={{
                  background: "#111115",
                  border: "1px solid #27272a",
                  borderRadius: 12,
                  padding: 16,
                  fontSize: 13,
                  display: "grid",
                  gap: 6,
                }}
              >
                <div style={{ fontWeight: 700, color: "#34d399" }}>Latest Render Output</div>
                <div style={{ wordBreak: "break-all", color: "#d4d4d8" }}>{latestRenderUrl}</div>
                {renderMeta && (
                  <div style={{ fontSize: 12, color: "#a1a1aa" }}>
                    Avatar GPU calls: {renderMeta.avatarCallsMade} · Lip-sync skipped: {renderMeta.lipSyncSkippedCount} · Remaining credits: {renderMeta.creditBalance}
                  </div>
                )}
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
