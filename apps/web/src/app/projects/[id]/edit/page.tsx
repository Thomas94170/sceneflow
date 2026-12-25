"use client";

import Link from "next/link";
import { use, useEffect, useMemo, useRef, useState } from "react";
import { VideoUploadInput } from "@/components/VideoUploadInput";
import { WorkspaceSelector, type SelectedWorkspace } from "@/components/WorkspaceSelector";
import type {
  AvatarOverlay,
  BackgroundAudioMode,
  BackgroundFit,
  SceneGraph,
  SceneSegment,
} from "@sceneflow/timeline-schema";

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

interface ClaimRecord {
  id: string;
  claimText: string;
  sourceTitle?: string;
  sourceUrl: string | null;
  verificationStatus: "verified" | "unverified";
  overlayEnabled: boolean;
  timecodeStartMs: number;
  timecodeEndMs: number;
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
  const [characters, setCharacters] = useState<Array<{ id: string; name: string; baseImageUrl: string }>>([]);
  const [sceneGraph, setSceneGraph] = useState<SceneGraph | null>(null);
  const [playing, setPlaying] = useState(false);
  const [playheadMs, setPlayheadMs] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [factChecking, setFactChecking] = useState(false);
  const [claims, setClaims] = useState<ClaimRecord[]>([]);
  const [reviewPath, setReviewPath] = useState<string | null>(null);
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

    fetch(`/api/projects/${encodeURIComponent(projectId)}/fact-check?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { claims?: ClaimRecord[] } | null) => {
        setClaims(data?.claims ?? []);
      })
      .catch(() => setClaims([]));

    fetch(`/api/library/characters?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { characters?: Array<{ id: string; name: string; baseImageUrl: string }> } | null) => {
        setCharacters(data?.characters ?? []);
      })
      .catch(() => setCharacters([]));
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

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !activeSegment?.brollMediaUrl) return;
    if (playing) {
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [playing, activeSegment?.brollMediaUrl]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !activeSegment?.brollMediaUrl || playing) return;
    const targetSec =
      Math.max(0, (playheadMs - activeSegment.startMs) / 1000) +
      (activeSegment.startOffsetSec ?? 0);
    if (Number.isFinite(el.duration) && el.duration > 0) {
      el.currentTime = targetSec % el.duration;
    }
  }, [playheadMs, playing, activeSegment]);

  const avatarImageUrl = useMemo(() => {
    if (!characters.length) return null;
    const match = sceneGraph?.characterId
      ? characters.find((c) => c.id === sceneGraph.characterId)
      : undefined;
    const realFallback = characters.find((c) => !c.baseImageUrl.includes("sceneflow.local"));
    return (match ?? realFallback ?? characters[0])?.baseImageUrl ?? null;
  }, [characters, sceneGraph?.characterId]);

  useEffect(() => {
    const audioEl = audioRef.current;
    if (!audioEl || !activeSegment?.audioUrl || activeSegment.audioUrl.includes("sceneflow.local")) return;
    if (playing) {
      void audioEl.play().catch(() => {});
    } else {
      audioEl.pause();
    }
  }, [playing, activeSegment?.audioUrl]);

  const activeCaptionChunk = useMemo(() => {
    if (!activeSegment) return { words: [] as string[], activeIndex: -1 };
    const timedWords = activeSegment.words?.length ? activeSegment.words : null;
    const rawWords = timedWords
      ? timedWords.map((w) => w.word)
      : activeSegment.scriptText.split(/\s+/).filter(Boolean);
    if (rawWords.length === 0) return { words: [] as string[], activeIndex: -1 };

    let currentWordIdx = 0;
    if (timedWords) {
      const idx = timedWords.findIndex((w) => playheadMs >= w.startMs && playheadMs < w.endMs);
      currentWordIdx = idx >= 0 ? idx : Math.min(rawWords.length - 1, Math.floor(((playheadMs - activeSegment.startMs) / Math.max(1, activeSegment.endMs - activeSegment.startMs)) * rawWords.length));
    } else {
      const progress = Math.max(
        0,
        Math.min(0.999, (playheadMs - activeSegment.startMs) / Math.max(1, activeSegment.endMs - activeSegment.startMs)),
      );
      currentWordIdx = Math.floor(progress * rawWords.length);
    }

    const CHUNK_SIZE = 4;
    const chunkStart = Math.floor(currentWordIdx / CHUNK_SIZE) * CHUNK_SIZE;
    return {
      words: rawWords.slice(chunkStart, chunkStart + CHUNK_SIZE),
      activeIndex: currentWordIdx - chunkStart,
    };
  }, [activeSegment, playheadMs]);

  function updateSegment(segmentId: string, patch: Partial<SceneSegment>) {
    setSceneGraph((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        segments: prev.segments.map((s) =>
          s.id === segmentId
            ? {
                ...s,
                ...patch,
                ...(patch.scriptText !== undefined ? { words: [] } : {}),
              }
            : s,
        ),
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
        durationWarnings?: string[];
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
      const warnSuffix =
        data.durationWarnings && data.durationWarnings.length > 0
          ? ` ⚠️ ${data.durationWarnings.join(" ")}`
          : "";
      setStatus({
        type: "ok",
        text: `Render complete! Skipped GPU lip-sync on ${data.lipSyncSkippedCount ?? 0} B-roll segment(s).${warnSuffix}`,
      });
    } catch {
      setStatus({ type: "error", text: "Network error while rendering." });
    } finally {
      setRendering(false);
    }
  }

  async function onRunFactCheck() {
    if (!selected || factChecking) return;
    setFactChecking(true);
    setStatus(null);
    try {
      if (sceneGraph) {
        await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            workspaceId: selected.workspaceId,
            userId: selected.userId,
            sceneGraph,
          }),
        });
      }
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/fact-check`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: selected.workspaceId,
          userId: selected.userId,
          idempotencyKey: `fc-${projectId}-${Date.now()}`,
        }),
      });
      const data = (await res.json()) as {
        claims?: ClaimRecord[];
        sceneGraph?: SceneGraph;
        error?: string;
      };
      if (!res.ok || !data.claims) {
        setStatus({ type: "error", text: data.error ?? "Fact-check failed" });
        return;
      }
      setClaims(data.claims);
      if (data.sceneGraph) setSceneGraph(data.sceneGraph);
      setStatus({ type: "ok", text: `Fact-check complete (${data.claims.length} claims checked).` });
    } catch {
      setStatus({ type: "error", text: "Network error during fact-check." });
    } finally {
      setFactChecking(false);
    }
  }

  function updateClaimLocal(
    claimId: string,
    patch: Partial<ClaimRecord>,
  ) {
    setClaims((prev) => prev.map((item) => (item.id === claimId ? { ...item, ...patch } : item)));
    setSceneGraph((prev) =>
      prev
        ? {
            ...prev,
            segments: prev.segments.map((seg) => ({
              ...seg,
              citations: seg.citations.map((cit) =>
                cit.id === claimId
                  ? {
                      ...cit,
                      ...(patch.sourceTitle !== undefined ? { sourceTitle: patch.sourceTitle } : {}),
                      ...(patch.sourceUrl !== undefined && patch.sourceUrl ? { sourceUrl: patch.sourceUrl } : {}),
                      ...(patch.timecodeStartMs !== undefined ? { startMs: patch.timecodeStartMs } : {}),
                      ...(patch.timecodeEndMs !== undefined ? { endMs: patch.timecodeEndMs } : {}),
                    }
                  : cit,
              ),
            })),
          }
        : prev,
    );
  }

  async function onUpdateCitation(claim: ClaimRecord, patch: Record<string, unknown>) {
    if (!selected) return;
    try {
      const res = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/citations/${encodeURIComponent(claim.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            workspaceId: selected.workspaceId,
            userId: selected.userId,
            ...patch,
          }),
        },
      );
      const data = (await res.json()) as { citation?: ClaimRecord; error?: string };
      if (!res.ok || !data.citation) {
        setStatus({ type: "error", text: data.error ?? "Failed to update citation" });
        return;
      }
      const nextSourceTitle =
        (typeof patch.sourceTitle === "string" && patch.sourceTitle.trim()) ||
        claim.sourceTitle ||
        "Verified Source";
      const updatedClaim = { ...data.citation, sourceTitle: nextSourceTitle };
      setClaims((prev) => prev.map((c) => (c.id === claim.id ? updatedClaim : c)));
      setSceneGraph((prev) =>
        prev
          ? {
              ...prev,
              segments: prev.segments.map((seg) => ({
                ...seg,
                citations: seg.citations.map((cit) =>
                  cit.id === claim.id
                    ? {
                        ...cit,
                        enabled: updatedClaim.overlayEnabled,
                        sourceTitle: nextSourceTitle,
                        sourceUrl: updatedClaim.sourceUrl ?? cit.sourceUrl,
                        verified: updatedClaim.verificationStatus === "verified",
                        startMs: updatedClaim.timecodeStartMs,
                        endMs: updatedClaim.timecodeEndMs,
                      }
                    : cit,
                ),
              })),
            }
          : prev,
      );
      setStatus({ type: "ok", text: "Citation source & timing saved." });
    } catch {
      setStatus({ type: "error", text: "Network error updating citation." });
    }
  }

  async function onCreateReviewLink() {
    if (!selected) return;
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/review-link`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: selected.workspaceId, userId: selected.userId }),
      });
      const data = (await res.json()) as { reviewPath?: string; error?: string };
      if (res.ok && data.reviewPath) {
        setReviewPath(data.reviewPath);
        setStatus({ type: "ok", text: `Review link ready: ${data.reviewPath}` });
      }
    } catch {
      setStatus({ type: "error", text: "Failed to create review link." });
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
          <Link
            href={`/projects/${encodeURIComponent(projectId)}/repurpose`}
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
            Repurpose Pack →
          </Link>
          <button
            type="button"
            data-testid="share-review-btn"
            onClick={onCreateReviewLink}
            style={{
              background: "#18181b",
              border: "1px solid #3f3f46",
              color: "#34d399",
              padding: "7px 12px",
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Share Review Link
          </button>
          {reviewPath && (
            <Link
              href={reviewPath}
              data-testid="open-review-link"
              style={{ color: "#34d399", fontSize: 13, fontWeight: 700 }}
            >
              Open Review →
            </Link>
          )}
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
                    onChange={(e) =>
                      updateSegment(seg.id, {
                        skipLipSyncOnFullBroll: e.target.checked,
                        avatarOverlay: {
                          enabled: !e.target.checked,
                          shape: seg.avatarOverlay?.shape ?? "circle",
                          position: seg.avatarOverlay?.position ?? "bottom-right",
                          size: seg.avatarOverlay?.size ?? "M",
                        },
                      })
                    }
                  />
                  Full-screen B-Roll (hide medallion &amp; skip GPU lip-sync)
                </label>

                {selected && (
                  <div style={{ borderTop: "1px solid #27272a", paddingTop: 10, display: "grid", gap: 10 }}>
                    <VideoUploadInput
                      workspaceId={selected.workspaceId}
                      userId={selected.userId}
                      currentUrl={seg.brollMediaUrl}
                      label="Background Video (optional · .mp4/.mov/.webm)"
                      onUploaded={(url) =>
                        updateSegment(seg.id, {
                          brollMediaUrl: url,
                          avatarOverlay: seg.avatarOverlay ?? {
                            enabled: !seg.skipLipSyncOnFullBroll,
                            shape: "circle",
                            position: "bottom-right",
                            size: "M",
                          },
                        })
                      }
                      onClear={() => updateSegment(seg.id, { brollMediaUrl: undefined })}
                    />

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 8 }}>
                      <label style={{ fontSize: 11, color: "#a1a1aa" }}>
                        Medallion Shape
                        <select
                          data-testid={`medallion-shape-${seg.id}`}
                          value={seg.avatarOverlay?.shape ?? "circle"}
                          onChange={(e) =>
                            updateSegment(seg.id, {
                              avatarOverlay: {
                                enabled: !seg.skipLipSyncOnFullBroll,
                                shape: e.target.value as AvatarOverlay["shape"],
                                position: seg.avatarOverlay?.position ?? "bottom-right",
                                size: seg.avatarOverlay?.size ?? "M",
                              },
                            })
                          }
                          style={{ width: "100%", marginTop: 4, padding: 6, borderRadius: 6, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
                        >
                          <option value="circle">Circle</option>
                          <option value="rounded_rect">Rounded Rect</option>
                        </select>
                      </label>

                      <label style={{ fontSize: 11, color: "#a1a1aa" }}>
                        Position
                        <select
                          data-testid={`medallion-pos-${seg.id}`}
                          value={seg.avatarOverlay?.position ?? "bottom-right"}
                          onChange={(e) =>
                            updateSegment(seg.id, {
                              avatarOverlay: {
                                enabled: !seg.skipLipSyncOnFullBroll,
                                shape: seg.avatarOverlay?.shape ?? "circle",
                                position: e.target.value as AvatarOverlay["position"],
                                size: seg.avatarOverlay?.size ?? "M",
                              },
                            })
                          }
                          style={{ width: "100%", marginTop: 4, padding: 6, borderRadius: 6, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
                        >
                          <option value="bottom-right">Bottom Right</option>
                          <option value="bottom-left">Bottom Left</option>
                          <option value="top-right">Top Right</option>
                          <option value="top-left">Top Left</option>
                        </select>
                      </label>

                      <label style={{ fontSize: 11, color: "#a1a1aa" }}>
                        Size
                        <select
                          data-testid={`medallion-size-${seg.id}`}
                          value={seg.avatarOverlay?.size ?? "M"}
                          onChange={(e) =>
                            updateSegment(seg.id, {
                              avatarOverlay: {
                                enabled: !seg.skipLipSyncOnFullBroll,
                                shape: seg.avatarOverlay?.shape ?? "circle",
                                position: seg.avatarOverlay?.position ?? "bottom-right",
                                size: e.target.value as AvatarOverlay["size"],
                              },
                            })
                          }
                          style={{ width: "100%", marginTop: 4, padding: 6, borderRadius: 6, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
                        >
                          <option value="S">Small (S)</option>
                          <option value="M">Medium (M)</option>
                          <option value="L">Large (L)</option>
                        </select>
                      </label>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 8 }}>
                      <label style={{ fontSize: 11, color: "#a1a1aa" }}>
                        Background Audio
                        <select
                          value={seg.backgroundAudioMode ?? "duck_20db"}
                          onChange={(e) =>
                            updateSegment(seg.id, {
                              backgroundAudioMode: e.target.value as BackgroundAudioMode,
                            })
                          }
                          style={{ width: "100%", marginTop: 4, padding: 6, borderRadius: 6, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
                        >
                          <option value="duck_20db">Duck -20 dB (Default)</option>
                          <option value="mute">Mute Background</option>
                          <option value="original_only">Original Audio Only</option>
                        </select>
                      </label>

                      <label style={{ fontSize: 11, color: "#a1a1aa" }}>
                        Ratio Fit
                        <select
                          value={seg.backgroundFit ?? "contain"}
                          onChange={(e) =>
                            updateSegment(seg.id, {
                              backgroundFit: e.target.value as BackgroundFit,
                            })
                          }
                          style={{ width: "100%", marginTop: 4, padding: 6, borderRadius: 6, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
                        >
                          <option value="contain">Contain (Blur Fill)</option>
                          <option value="cover">Cover (Crop)</option>
                        </select>
                      </label>

                      <label style={{ fontSize: 11, color: "#a1a1aa" }}>
                        Start Offset (s)
                        <input
                          type="number"
                          min={0}
                          step={1}
                          value={seg.startOffsetSec ?? 0}
                          onChange={(e) =>
                            updateSegment(seg.id, {
                              startOffsetSec: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          style={{ width: "100%", marginTop: 4, padding: 6, borderRadius: 6, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            ))}

            <div
              style={{
                background: "#111115",
                border: "1px solid #27272a",
                borderRadius: 12,
                padding: 14,
                display: "grid",
                gap: 10,
              }}
            >
              <strong style={{ fontSize: 12, color: "#a5b4fc" }}>DURATION &amp; END-OF-SPEECH CONTROLS</strong>
              <label style={{ fontSize: 11, color: "#d4d4d8", display: "grid", gap: 4 }}>
                Duration Mode
                <select
                  value={sceneGraph.durationMode ?? "auto"}
                  onChange={(e) =>
                    setSceneGraph((prev) =>
                      prev
                        ? { ...prev, durationMode: e.target.value as "auto" | "manual" }
                        : prev,
                    )
                  }
                  style={{ padding: 7, borderRadius: 6, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
                >
                  <option value="auto">Auto — Adapt Intro &amp; Body to speech (End when avatar finishes)</option>
                  <option value="manual">Manual — Custom Intro &amp; Target Video Duration</option>
                </select>
              </label>

              {(sceneGraph.durationMode ?? "auto") === "manual" && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <label style={{ fontSize: 11, color: "#a1a1aa" }}>
                    Intro (sec)
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={sceneGraph.introDurationSec ?? 3}
                      onChange={(e) =>
                        setSceneGraph((prev) =>
                          prev
                            ? { ...prev, introDurationSec: Math.max(1, Number(e.target.value) || 3) }
                            : prev,
                        )
                      }
                      style={{ width: "100%", marginTop: 4, padding: 6, borderRadius: 6, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
                    />
                  </label>
                  <label style={{ fontSize: 11, color: "#a1a1aa" }}>
                    Target Total (sec)
                    <input
                      type="number"
                      min={3}
                      max={180}
                      value={sceneGraph.targetDurationSec ?? 15}
                      onChange={(e) =>
                        setSceneGraph((prev) =>
                          prev
                            ? { ...prev, targetDurationSec: Math.max(3, Number(e.target.value) || 15) }
                            : prev,
                        )
                      }
                      style={{ width: "100%", marginTop: 4, padding: 6, borderRadius: 6, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
                    />
                  </label>
                  <label style={{ fontSize: 11, color: "#a1a1aa", gridColumn: (sceneGraph.endBehavior ?? "stop_on_speech_end") === "cut_at_sec" ? "span 1" : "span 2" }}>
                    If speech finishes early
                    <select
                      value={sceneGraph.endBehavior ?? "stop_on_speech_end"}
                      onChange={(e) =>
                        setSceneGraph((prev) =>
                          prev
                            ? {
                                ...prev,
                                endBehavior: e.target.value as
                                  | "stop_on_speech_end"
                                  | "hold_until_target"
                                  | "cut_at_sec",
                              }
                            : prev,
                        )
                      }
                      style={{ width: "100%", marginTop: 4, padding: 6, borderRadius: 6, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
                    >
                      <option value="stop_on_speech_end">Cut right when avatar stops speaking</option>
                      <option value="hold_until_target">Hold visual until target duration</option>
                      <option value="cut_at_sec">Cut at exact second</option>
                    </select>
                  </label>
                  {(sceneGraph.endBehavior ?? "stop_on_speech_end") === "cut_at_sec" && (
                    <label style={{ fontSize: 11, color: "#a1a1aa" }}>
                      Cut at (sec)
                      <input
                        type="number"
                        min={2}
                        max={180}
                        value={sceneGraph.cutAtSec ?? 12}
                        onChange={(e) =>
                          setSceneGraph((prev) =>
                            prev
                              ? { ...prev, cutAtSec: Math.max(2, Number(e.target.value) || 12) }
                              : prev,
                          )
                        }
                        style={{ width: "100%", marginTop: 4, padding: 6, borderRadius: 6, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
                      />
                    </label>
                  )}
                </div>
              )}
            </div>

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
                position: "relative",
                overflow: "hidden",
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
              {activeSegment?.audioUrl && !activeSegment.audioUrl.includes("sceneflow.local") && (
                <audio ref={audioRef} src={activeSegment.audioUrl} preload="auto" />
              )}
              {activeSegment?.brollMediaUrl && (
                <video
                  ref={videoRef}
                  src={activeSegment.brollMediaUrl}
                  preload="auto"
                  muted
                  loop
                  playsInline
                  style={{
                    position: "absolute",
                    inset: 0,
                    width: "100%",
                    height: "100%",
                    objectFit: activeSegment.backgroundFit === "cover" ? "cover" : "contain",
                    opacity: 0.85,
                    zIndex: 1,
                    pointerEvents: "none",
                  }}
                />
              )}

              {activeSegment &&
                !activeSegment.skipLipSyncOnFullBroll &&
                activeSegment.avatarOverlay?.enabled !== false &&
                (() => {
                  const pos = activeSegment.avatarOverlay?.position ?? "bottom-right";
                  const sizeKey = activeSegment.avatarOverlay?.size ?? "M";
                  const px = sizeKey === "S" ? 56 : sizeKey === "L" ? 104 : 78;
                  const shape = activeSegment.avatarOverlay?.shape ?? "circle";
                  return (
                    <div
                      data-testid="preview-avatar-medallion"
                      style={{
                        position: "absolute",
                        width: px,
                        height: px,
                        borderRadius: shape === "circle" ? "999px" : "12px",
                        border: "2px solid #818cf8",
                        background: "linear-gradient(135deg, #4f46e5, #18181b)",
                        overflow: "hidden",
                        display: "grid",
                        placeItems: "center",
                        fontSize: 10,
                        fontWeight: 700,
                        color: "#ffffff",
                        zIndex: 2,
                        top: pos.startsWith("top") ? 44 : undefined,
                        bottom: pos.startsWith("bottom") ? 56 : undefined,
                        left: pos.endsWith("left") ? 14 : undefined,
                        right: pos.endsWith("right") ? 14 : undefined,
                      }}
                    >
                      {avatarImageUrl ? (
                        <img
                          src={avatarImageUrl}
                          alt="Avatar medallion"
                          style={{ width: "100%", height: "100%", objectFit: "cover" }}
                        />
                      ) : (
                        "Avatar"
                      )}
                    </div>
                  );
                })()}

              <div style={{ position: "relative", zIndex: 3, display: "flex", justifyContent: "space-between", fontSize: 11, color: "#d4d4d8" }}>
                <span>{sceneGraph.aspectRatio} · {sceneGraph.fps}fps</span>
                <span>
                  {activeSegment?.skipLipSyncOnFullBroll
                    ? "B-Roll (No Lip-Sync)"
                    : activeSegment?.brollMediaUrl
                      ? "PiP Medallion"
                      : "Avatar Talking-Head"}
                </span>
              </div>

              <div style={{ position: "relative", zIndex: 3, textAlign: "center", padding: "16px 8px" }}>
                <div
                  dir={sceneGraph.rtl ? "rtl" : "ltr"}
                  data-testid="preview-caption-chunk"
                  style={{
                    display: "inline-flex",
                    flexWrap: "wrap",
                    justifyContent: "center",
                    gap: "6px",
                    background: "rgba(9, 9, 11, 0.85)",
                    padding: "8px 14px",
                    borderRadius: 10,
                    fontSize: 18,
                    fontWeight: 800,
                    lineHeight: 1.3,
                  }}
                >
                  {activeCaptionChunk.words.length > 0 ? (
                    activeCaptionChunk.words.map((w, idx) => (
                      <span
                        key={`${w}-${idx}`}
                        style={{
                          color: idx === activeCaptionChunk.activeIndex ? "#facc15" : "#ffffff",
                        }}
                      >
                        {w}
                      </span>
                    ))
                  ) : (
                    <span style={{ color: "#a1a1aa" }}>...</span>
                  )}
                </div>
                {activeSegment?.citations
                  ?.filter((c) => c.enabled && playheadMs >= c.startMs && playheadMs <= c.endMs)
                  .slice(0, 1)
                  .map((c) => (
                    <div
                      key={c.id}
                      data-testid="preview-citation-overlay"
                      style={{
                        marginTop: 10,
                        display: "inline-block",
                        fontSize: 10,
                        padding: "3px 8px",
                        borderRadius: 6,
                        background: c.verified ? "rgba(16, 185, 129, 0.2)" : "rgba(251, 191, 36, 0.2)",
                        border: c.verified ? "1px solid #10b981" : "1px solid #fbbf24",
                        color: c.verified ? "#34d399" : "#fbbf24",
                      }}
                    >
                      {c.verified ? `Source: ${c.sourceTitle}` : `⚠️ ${c.sourceTitle}`}
                    </div>
                  ))}
              </div>

              <div style={{ position: "relative", zIndex: 3, display: "flex", alignItems: "center", gap: 10 }}>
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
                  gap: 8,
                }}
              >
                <div style={{ fontWeight: 700, color: "#34d399" }}>Latest Render Output</div>
                {!latestRenderUrl.includes("sceneflow.local") && (
                  <video
                    src={latestRenderUrl}
                    controls
                    playsInline
                    style={{ width: "100%", maxHeight: 320, borderRadius: 8, background: "#000" }}
                  />
                )}
                <div style={{ wordBreak: "break-all", color: "#d4d4d8", fontSize: 11 }}>{latestRenderUrl}</div>
                {renderMeta && (
                  <div style={{ fontSize: 12, color: "#a1a1aa" }}>
                    Avatar GPU calls: {renderMeta.avatarCallsMade} · Lip-sync skipped: {renderMeta.lipSyncSkippedCount} · Remaining credits: {renderMeta.creditBalance}
                  </div>
                )}
              </div>
            )}

            <div
              style={{
                background: "#111115",
                border: "1px solid #27272a",
                borderRadius: 12,
                padding: 16,
                display: "grid",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: 13 }}>Fact-Check &amp; Citations ({claims.length})</strong>
                <button
                  type="button"
                  disabled={factChecking}
                  data-testid="run-fact-check-btn"
                  onClick={onRunFactCheck}
                  style={{
                    fontSize: 12,
                    padding: "6px 12px",
                    borderRadius: 6,
                    border: "1px solid #3f3f46",
                    background: factChecking ? "#27272a" : "#18181b",
                    color: "#fafafa",
                    fontWeight: 600,
                    cursor: factChecking ? "not-allowed" : "pointer",
                  }}
                >
                  {factChecking ? "Checking..." : "Run Fact-Check"}
                </button>
              </div>
              {claims.map((c) => (
                <div
                  key={c.id}
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    background: "#18181b",
                    border: "1px solid #27272a",
                    fontSize: 12,
                    display: "grid",
                    gap: 4,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ color: c.verificationStatus === "verified" ? "#34d399" : "#fbbf24", fontWeight: 700 }}>
                      {c.verificationStatus.toUpperCase()}
                    </span>
                    <button
                      type="button"
                      onClick={() => void onUpdateCitation(c, { overlayEnabled: !c.overlayEnabled })}
                      style={{
                        fontSize: 11,
                        padding: "3px 8px",
                        borderRadius: 6,
                        border: "1px solid #3f3f46",
                        background: "#09090b",
                        color: c.overlayEnabled ? "#34d399" : "#a1a1aa",
                        cursor: "pointer",
                      }}
                    >
                      {c.overlayEnabled ? "Overlay On" : "Overlay Off"}
                    </button>
                  </div>
                  <div style={{ color: "#fafafa" }}>{c.claimText}</div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginTop: 4 }}>
                    <input
                      placeholder="Source label (e.g. YouTube 2026 Study)"
                      value={c.sourceTitle ?? ""}
                      onChange={(e) => updateClaimLocal(c.id, { sourceTitle: e.target.value })}
                      style={{ padding: 6, borderRadius: 6, border: "1px solid #3f3f46", background: "#09090b", color: "#fafafa", fontSize: 11 }}
                    />
                    <input
                      placeholder="Source URL (https://...)"
                      value={c.sourceUrl ?? ""}
                      onChange={(e) => updateClaimLocal(c.id, { sourceUrl: e.target.value })}
                      style={{ padding: 6, borderRadius: 6, border: "1px solid #3f3f46", background: "#09090b", color: "#fafafa", fontSize: 11 }}
                    />
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <label style={{ fontSize: 11, color: "#a1a1aa" }}>
                      Start (s):
                      <input
                        type="number"
                        min={0}
                        step={0.5}
                        value={Number((c.timecodeStartMs / 1000).toFixed(1))}
                        onChange={(e) =>
                          updateClaimLocal(c.id, {
                            timecodeStartMs: Math.max(0, Number(e.target.value) * 1000),
                          })
                        }
                        style={{ width: 56, marginLeft: 4, padding: 4, borderRadius: 4, border: "1px solid #3f3f46", background: "#09090b", color: "#fafafa", fontSize: 11 }}
                      />
                    </label>
                    <label style={{ fontSize: 11, color: "#a1a1aa" }}>
                      End (s):
                      <input
                        type="number"
                        min={0.5}
                        step={0.5}
                        value={Number((c.timecodeEndMs / 1000).toFixed(1))}
                        onChange={(e) =>
                          updateClaimLocal(c.id, {
                            timecodeEndMs: Math.max(500, Number(e.target.value) * 1000),
                          })
                        }
                        style={{ width: 56, marginLeft: 4, padding: 4, borderRadius: 4, border: "1px solid #3f3f46", background: "#09090b", color: "#fafafa", fontSize: 11 }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        void onUpdateCitation(c, {
                          sourceTitle: c.sourceTitle ?? "",
                          sourceUrl: c.sourceUrl ?? "",
                          timecodeStartMs: c.timecodeStartMs,
                          timecodeEndMs: c.timecodeEndMs,
                        })
                      }
                      style={{
                        marginLeft: "auto",
                        fontSize: 11,
                        padding: "4px 10px",
                        borderRadius: 6,
                        border: "none",
                        background: "#6366f1",
                        color: "#ffffff",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      Save Source
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
