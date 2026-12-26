"use client";

import Link from "next/link";
import { use, useEffect, useMemo, useRef, useState } from "react";
import { StudioAssetsPanel, type SessionAssetItem } from "@/components/StudioAssetsPanel";
import { VideoUploadInput } from "@/components/VideoUploadInput";
import { WorkspaceSelector, type SelectedWorkspace } from "@/components/WorkspaceSelector";
import type {
  AvatarOverlay,
  BackgroundAudioMode,
  BackgroundFit,
  BrollTrackClip,
  CaptionSize,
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
  const [characters, setCharacters] = useState<
    Array<{
      id: string;
      name: string;
      avatarType?: "video_twin" | "synthetic_photo";
      baseImageUrl: string;
      referenceVideoUrl?: string | null;
    }>
  >([]);
  const [sceneGraph, setSceneGraph] = useState<SceneGraph | null>(null);
  const [playing, setPlaying] = useState(false);
  const [playheadMs, setPlayheadMs] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const [draggingCaption, setDraggingCaption] = useState(false);
  const [stockQuery, setStockQuery] = useState("");
  const [stockResults, setStockResults] = useState<
    Array<{ id: string; title: string; url: string; durationSec: number; source: "pexels" | "pixabay" | "unsplash" }>
  >([]);
  const [searchingStock, setSearchingStock] = useState(false);
  const [showAddSource, setShowAddSource] = useState(false);
  const [newSourceTitle, setNewSourceTitle] = useState("");
  const [newSourceUrl, setNewSourceUrl] = useState("");
  const [newSourceStartSec, setNewSourceStartSec] = useState(2);
  const [newSourceEndSec, setNewSourceEndSec] = useState(7);
  const [centerMode, setCenterMode] = useState<"preview" | "editor">("preview");
  const [selectedAsset, setSelectedAsset] = useState<SessionAssetItem | null>(null);
  const [voiceLoading, setVoiceLoading] = useState(false);
  const [voicePreview, setVoicePreview] = useState<{
    audioUrl: string;
    totalDurationMs: number;
    wordCount: number;
    approved: boolean;
  } | null>(null);
  const [directorPrompt, setDirectorPrompt] = useState("");
  const [directorLoading, setDirectorLoading] = useState(false);
  const [taskLog, setTaskLog] = useState<string[]>([]);
  const [showTasks, setShowTasks] = useState(true);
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

  async function onSearchStockMedia() {
    if (!selected || searchingStock) return;
    setSearchingStock(true);
    try {
      const qs = new URLSearchParams({
        workspaceId: selected.workspaceId,
        userId: selected.userId,
        q: stockQuery.trim() || "technology",
      });
      const res = await fetch(`/api/media/search?${qs.toString()}`);
      const data = (await res.json()) as {
        items?: Array<{ id: string; title: string; url: string; durationSec: number; source: "pexels" | "pixabay" | "unsplash" }>;
      };
      setStockResults(data.items ?? []);
    } catch {
      setStockResults([]);
    } finally {
      setSearchingStock(false);
    }
  }

  function addBrollTrackClip(input: {
    url: string;
    title: string;
    source: "upload" | "pexels" | "pixabay" | "unsplash";
    mediaType?: "video" | "image";
    durationSec?: number;
  }) {
    setSceneGraph((prev) => {
      if (!prev) return prev;
      const existing = prev.brollTracks ?? [];
      const lastEndMs = existing.length > 0 ? Math.max(...existing.map((c) => c.endMs)) : 3000;
      const clipDurationMs = Math.min(8000, Math.max(3000, (input.durationSec ?? 5) * 1000));
      const isImage =
        input.mediaType === "image" ||
        input.source === "unsplash" ||
        /\.(png|jpe?g|webp)(\?|$)/i.test(input.url);
      const nextClip: BrollTrackClip = {
        id: `broll-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        url: input.url,
        title: input.title,
        source: input.source,
        mediaType: isImage ? "image" : "video",
        startMs: lastEndMs,
        endMs: lastEndMs + clipDurationMs,
        fit: "cover",
        audioMode: "mute",
        showAvatarMedallion: true,
        startOffsetSec: 0,
      };
      return { ...prev, brollTracks: [...existing, nextClip] };
    });
  }

  async function onGenerateVoicePreview() {
    if (!selected || !sceneGraph || voiceLoading) return;
    setVoiceLoading(true);
    setStatus(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/voice-preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: selected.workspaceId,
          userId: selected.userId,
          sceneGraph,
        }),
      });
      const data = (await res.json()) as {
        audioTracks?: Array<{ audioUrl: string }>;
        totalDurationMs?: number;
        wordCount?: number;
        sceneGraph?: SceneGraph;
        error?: string;
      };
      if (!res.ok || !data.audioTracks?.length) {
        setStatus({ type: "error", text: data.error ?? "Voice preview failed" });
        return;
      }
      if (data.sceneGraph) setSceneGraph(data.sceneGraph);
      setVoicePreview({
        audioUrl: data.audioTracks[0].audioUrl,
        totalDurationMs: data.totalDurationMs ?? 0,
        wordCount: data.wordCount ?? 0,
        approved: false,
      });
      setTaskLog((prev) => [
        `Voice aligned: ${data.wordCount ?? 0} words · ${((data.totalDurationMs ?? 0) / 1000).toFixed(1)}s`,
        ...prev,
      ]);
    } catch {
      setStatus({ type: "error", text: "Network error during voice preview." });
    } finally {
      setVoiceLoading(false);
    }
  }

  async function onRunDirectorPrompt() {
    if (!selected || !sceneGraph || !directorPrompt.trim() || directorLoading) return;
    setDirectorLoading(true);
    setStatus(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/director-chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: selected.workspaceId,
          userId: selected.userId,
          prompt: directorPrompt.trim(),
          sceneGraph,
        }),
      });
      const data = (await res.json()) as {
        summary?: string;
        tasks?: string[];
        sceneGraph?: SceneGraph;
        error?: string;
      };
      if (!res.ok || !data.sceneGraph) {
        setStatus({ type: "error", text: data.error ?? "Director update failed" });
        return;
      }
      setSceneGraph(data.sceneGraph);
      setTaskLog((prev) => [...(data.tasks ?? []), ...prev]);
      setDirectorPrompt("");
      setStatus({ type: "ok", text: data.summary ?? "Director applied your edit." });
    } catch {
      setStatus({ type: "error", text: "Network error calling Director." });
    } finally {
      setDirectorLoading(false);
    }
  }

  function updateBrollClip(clipId: string, patch: Partial<BrollTrackClip>) {
    setSceneGraph((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        brollTracks: (prev.brollTracks ?? []).map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
      };
    });
  }

  function removeBrollClip(clipId: string) {
    setSceneGraph((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        brollTracks: (prev.brollTracks ?? []).filter((c) => c.id !== clipId),
      };
    });
  }

  function onAddCustomSource() {
    if (!newSourceTitle.trim() || !newSourceUrl.trim()) return;
    const startMs = Math.max(0, Math.round(newSourceStartSec * 1000));
    const endMs = Math.max(startMs + 500, Math.round(newSourceEndSec * 1000));
    const citId = `cit-${Date.now()}`;
    setSceneGraph((prev) => {
      if (!prev || !prev.segments.length) return prev;
      const targetSeg = prev.segments.find((s) => startMs >= s.startMs && startMs < s.endMs) ?? prev.segments[0];
      return {
        ...prev,
        segments: prev.segments.map((seg) =>
          seg.id === targetSeg.id
            ? {
                ...seg,
                citations: [
                  ...(seg.citations ?? []),
                  {
                    id: citId,
                    claimText: newSourceTitle.trim(),
                    sourceTitle: newSourceTitle.trim(),
                    sourceUrl: newSourceUrl.trim(),
                    verified: true,
                    enabled: true,
                    startMs,
                    endMs,
                  },
                ],
              }
            : seg,
        ),
      };
    });
    setClaims((prev) => [
      ...prev,
      {
        id: citId,
        claimText: newSourceTitle.trim(),
        sourceTitle: newSourceTitle.trim(),
        sourceUrl: newSourceUrl.trim(),
        verificationStatus: "verified",
        overlayEnabled: true,
        timecodeStartMs: startMs,
        timecodeEndMs: endMs,
      },
    ]);
    setNewSourceTitle("");
    setNewSourceUrl("");
    setShowAddSource(false);
  }

  function handlePreviewPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!draggingCaption || !previewRef.current) return;
    const rect = previewRef.current.getBoundingClientRect();
    const rawX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
    const rawY = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
    const clampedX = Math.max(10, Math.min(90, rawX));
    const snappedX = clampedX >= 46 && clampedX <= 54 ? 50 : Math.round(clampedX);
    const clampedY = Math.round(Math.max(12, Math.min(88, rawY)));
    setSceneGraph((prev) =>
      prev
        ? {
            ...prev,
            captionStyle: {
              size: prev.captionStyle?.size ?? "M",
              xPct: snappedX,
              yPct: clampedY,
            },
          }
        : prev,
    );
  }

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

  const activeBrollClip = useMemo(() => {
    const tracks = sceneGraph?.brollTracks ?? [];
    return tracks.find((c) => playheadMs >= c.startMs && playheadMs < c.endMs) ?? null;
  }, [sceneGraph?.brollTracks, playheadMs]);

  const activeBrollUrl = activeBrollClip?.url ?? activeSegment?.brollMediaUrl;

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !activeBrollUrl) return;
    if (playing) {
      void el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, [playing, activeBrollUrl]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !activeBrollUrl || playing) return;
    const baseStartMs = activeBrollClip ? activeBrollClip.startMs : activeSegment?.startMs ?? 0;
    const offsetSec = activeBrollClip ? activeBrollClip.startOffsetSec : activeSegment?.startOffsetSec ?? 0;
    const targetSec = Math.max(0, (playheadMs - baseStartMs) / 1000) + offsetSec;
    if (Number.isFinite(el.duration) && el.duration > 0) {
      el.currentTime = targetSec % el.duration;
    }
  }, [playheadMs, playing, activeBrollUrl, activeBrollClip, activeSegment]);

  const activeCharacter = useMemo(() => {
    if (!characters.length) return null;
    const match = sceneGraph?.characterId
      ? characters.find((c) => c.id === sceneGraph.characterId)
      : undefined;
    if (match) return match;
    return (
      characters.find((c) => Boolean(c.referenceVideoUrl)) ??
      characters.find((c) => !c.baseImageUrl.includes("sceneflow.local")) ??
      characters[0] ??
      null
    );
  }, [characters, sceneGraph?.characterId]);

  const avatarImageUrl = useMemo(() => {
    if (!activeCharacter) return null;
    return activeCharacter.baseImageUrl;
  }, [activeCharacter]);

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
        <div style={{ display: "grid", gridTemplateColumns: "minmax(320px, 1.15fr) minmax(350px, 420px) minmax(260px, 320px)", gap: 20, maxWidth: 1380 }}>
          <section style={{ display: "grid", gap: 14, alignContent: "start" }}>
            <div
              data-testid="director-brief-summary"
              style={{
                background: "#111115",
                border: "1px solid #27272a",
                borderRadius: 12,
                padding: 14,
                display: "grid",
                gap: 10,
              }}
            >
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, fontSize: 11 }}>
                <div style={{ padding: 8, borderRadius: 8, background: "#18181b", border: "1px solid #27272a" }}>
                  <div style={{ color: "#71717a" }}>Character</div>
                  <div style={{ fontWeight: 600, marginTop: 2 }}>{characters[0]?.name ?? "Avatar"}</div>
                </div>
                <div style={{ padding: 8, borderRadius: 8, background: "#18181b", border: "1px solid #27272a" }}>
                  <div style={{ color: "#71717a" }}>Language</div>
                  <div style={{ fontWeight: 600, marginTop: 2 }}>{sceneGraph.language.toUpperCase()}</div>
                </div>
                <div style={{ padding: 8, borderRadius: 8, background: "#18181b", border: "1px solid #27272a" }}>
                  <div style={{ color: "#71717a" }}>Format</div>
                  <div style={{ fontWeight: 600, marginTop: 2 }}>{sceneGraph.aspectRatio}</div>
                </div>
                <div style={{ padding: 8, borderRadius: 8, background: "#18181b", border: "1px solid #27272a" }}>
                  <div style={{ color: "#71717a" }}>Duration</div>
                  <div style={{ fontWeight: 600, marginTop: 2 }}>{(sceneGraph.durationMode ?? "auto").toUpperCase()}</div>
                </div>
              </div>

              {taskLog.length > 0 && (
                <div style={{ borderTop: "1px solid #27272a", paddingTop: 8 }}>
                  <button
                    type="button"
                    onClick={() => setShowTasks((s) => !s)}
                    style={{ fontSize: 11, color: "#a5b4fc", background: "transparent", border: "none", cursor: "pointer", padding: 0, fontWeight: 600 }}
                  >
                    ✓ {taskLog.length} task(s) completed {showTasks ? "▾" : "▸"}
                  </button>
                  {showTasks && (
                    <ul style={{ margin: "6px 0 0", paddingLeft: 16, fontSize: 11, color: "#d4d4d8", display: "grid", gap: 3 }}>
                      {taskLog.slice(0, 5).map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  data-testid="listen-voice-btn"
                  onClick={() => void onGenerateVoicePreview()}
                  disabled={voiceLoading}
                  style={{
                    padding: "7px 12px",
                    borderRadius: 8,
                    border: "1px solid #6366f1",
                    background: "#1e1b4b",
                    color: "#fafafa",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: voiceLoading ? "not-allowed" : "pointer",
                  }}
                >
                  {voiceLoading ? "Synthesizing Voice..." : "1. Generate & Listen Voice"}
                </button>
                {voicePreview && (
                  <button
                    type="button"
                    data-testid="approve-voice-btn"
                    onClick={() => setVoicePreview((v) => (v ? { ...v, approved: true } : v))}
                    style={{
                      padding: "7px 12px",
                      borderRadius: 8,
                      border: "1px solid #10b981",
                      background: voicePreview.approved ? "#064e3b" : "#18181b",
                      color: "#34d399",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {voicePreview.approved ? "✓ Voice Approved" : "Approve Voice"}
                  </button>
                )}
              </div>

              {voicePreview && !voicePreview.audioUrl.includes("sceneflow.local") && (
                <div style={{ padding: 8, borderRadius: 8, background: "#18181b", border: "1px solid #27272a", display: "grid", gap: 4 }}>
                  <div style={{ fontSize: 11, color: "#a1a1aa" }}>
                    Listen to the voice · {voicePreview.wordCount} words · {(voicePreview.totalDurationMs / 1000).toFixed(1)}s
                  </div>
                  <audio controls src={voicePreview.audioUrl} style={{ width: "100%", height: 32 }} />
                </div>
              )}

              <div style={{ display: "flex", gap: 6 }}>
                <input
                  data-testid="director-chat-input"
                  placeholder="Describe the next step (e.g. Set captions to XL, shorten intro to 2.5s)..."
                  value={directorPrompt}
                  onChange={(e) => setDirectorPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void onRunDirectorPrompt();
                    }
                  }}
                  style={{ flex: 1, padding: 8, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa", fontSize: 12 }}
                />
                <button
                  type="button"
                  data-testid="director-chat-send"
                  disabled={directorLoading || !directorPrompt.trim()}
                  onClick={() => void onRunDirectorPrompt()}
                  style={{
                    padding: "8px 12px",
                    borderRadius: 8,
                    border: "none",
                    background: directorPrompt.trim() ? "#6366f1" : "#27272a",
                    color: "#fff",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: directorPrompt.trim() ? "pointer" : "not-allowed",
                  }}
                >
                  {directorLoading ? "..." : "Apply"}
                </button>
              </div>
            </div>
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
                    {seg.brollMediaUrl &&
                      (seg.brollMediaUrl.startsWith("data:image/") ||
                        /\.(png|jpe?g|webp|gif)(\?.*)?$/i.test(seg.brollMediaUrl)) && (
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <img
                            src={seg.brollMediaUrl}
                            alt={`AI B-Roll for ${seg.id}`}
                            style={{
                              width: 72,
                              height: 72,
                              borderRadius: 8,
                              objectFit: "cover",
                              border: "1px solid #3f3f46",
                            }}
                          />
                          <span style={{ fontSize: 11, color: "#a1a1aa" }}>
                            AI Illustration Image (Ken Burns zoom/pan enabled on render)
                          </span>
                        </div>
                      )}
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
              <strong style={{ fontSize: 12, color: "#a5b4fc" }}>
                MULTI-CLIP B-ROLL TRACK &amp; STOCK SEARCH (PEXELS / PIXABAY)
              </strong>
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  data-testid="stock-search-input"
                  placeholder="Search free stock videos (e.g. studio, city, code)..."
                  value={stockQuery}
                  onChange={(e) => setStockQuery(e.target.value)}
                  style={{ flex: 1, padding: 8, borderRadius: 6, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa", fontSize: 12 }}
                />
                <button
                  type="button"
                  data-testid="stock-search-btn"
                  onClick={() => void onSearchStockMedia()}
                  disabled={searchingStock}
                  style={{ padding: "8px 12px", borderRadius: 6, border: "1px solid #6366f1", background: "#1e1b4b", color: "#fafafa", fontSize: 12, fontWeight: 600, cursor: "pointer" }}
                >
                  {searchingStock ? "..." : "Search"}
                </button>
              </div>

              {stockResults.length > 0 && (
                <div style={{ display: "grid", gap: 6, maxHeight: 160, overflowY: "auto" }}>
                  {stockResults.map((item) => (
                    <div
                      key={item.id}
                      style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: 8, borderRadius: 6, background: "#18181b", border: "1px solid #27272a", fontSize: 11 }}
                    >
                      <span style={{ color: "#e4e4e7" }}>
                        [{item.source.toUpperCase()}] {item.title} ({item.durationSec}s)
                      </span>
                      <button
                        type="button"
                        data-testid={`add-stock-${item.id}`}
                        onClick={() =>
                          addBrollTrackClip({
                            url: item.url,
                            title: item.title,
                            source: item.source,
                            mediaType: item.source === "unsplash" ? "image" : "video",
                            durationSec: item.durationSec,
                          })
                        }
                        style={{ padding: "4px 8px", borderRadius: 6, border: "none", background: "#4f46e5", color: "#fff", fontSize: 11, fontWeight: 600, cursor: "pointer", flexShrink: 0 }}
                      >
                        + Add Clip
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {selected && (
                <VideoUploadInput
                  workspaceId={selected.workspaceId}
                  userId={selected.userId}
                  currentUrl=""
                  onUploaded={(url) =>
                    addBrollTrackClip({
                      url,
                      title: "Uploaded B-Roll",
                      source: "upload",
                      durationSec: 5,
                    })
                  }
                  onClear={() => {}}
                />
              )}

              {(sceneGraph.brollTracks ?? []).map((clip, cIdx) => (
                <div
                  key={clip.id}
                  data-testid={`broll-track-item-${cIdx}`}
                  style={{ padding: 10, borderRadius: 8, background: "#18181b", border: "1px solid #27272a", display: "grid", gap: 6, fontSize: 11 }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong style={{ color: "#fafafa" }}>
                      Clip {cIdx + 1}: {clip.title}
                    </strong>
                    <button
                      type="button"
                      onClick={() => removeBrollClip(clip.id)}
                      style={{ fontSize: 11, background: "transparent", border: "none", color: "#f87171", cursor: "pointer" }}
                    >
                      Remove
                    </button>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
                    <label style={{ color: "#a1a1aa" }}>
                      Start (s)
                      <input
                        type="number"
                        min={0}
                        step={0.5}
                        value={clip.startMs / 1000}
                        onChange={(e) =>
                          updateBrollClip(clip.id, {
                            startMs: Math.max(0, Math.round((Number(e.target.value) || 0) * 1000)),
                          })
                        }
                        style={{ width: "100%", marginTop: 2, padding: 5, borderRadius: 5, border: "1px solid #3f3f46", background: "#09090b", color: "#fafafa" }}
                      />
                    </label>
                    <label style={{ color: "#a1a1aa" }}>
                      End (s)
                      <input
                        type="number"
                        min={0.5}
                        step={0.5}
                        value={clip.endMs / 1000}
                        onChange={(e) =>
                          updateBrollClip(clip.id, {
                            endMs: Math.max(clip.startMs + 500, Math.round((Number(e.target.value) || 1) * 1000)),
                          })
                        }
                        style={{ width: "100%", marginTop: 2, padding: 5, borderRadius: 5, border: "1px solid #3f3f46", background: "#09090b", color: "#fafafa" }}
                      />
                    </label>
                    <label style={{ color: "#a1a1aa", display: "flex", alignItems: "center", gap: 4, paddingTop: 14 }}>
                      <input
                        type="checkbox"
                        checked={clip.showAvatarMedallion}
                        onChange={(e) =>
                          updateBrollClip(clip.id, { showAvatarMedallion: e.target.checked })
                        }
                      />
                      Medallion
                    </label>
                  </div>
                </div>
              ))}
            </div>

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
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <div style={{ display: "flex", gap: 6, background: "#111115", border: "1px solid #27272a", borderRadius: 8, padding: 4 }}>
                <button
                  type="button"
                  onClick={() => {
                    setCenterMode("preview");
                    setSelectedAsset(null);
                  }}
                  style={{
                    padding: "5px 10px",
                    borderRadius: 6,
                    border: "none",
                    background: centerMode === "preview" && !selectedAsset ? "#27272a" : "transparent",
                    color: "#fafafa",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Preview
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCenterMode("editor");
                    setSelectedAsset(null);
                  }}
                  style={{
                    padding: "5px 10px",
                    borderRadius: 6,
                    border: "none",
                    background: centerMode === "editor" && !selectedAsset ? "#27272a" : "transparent",
                    color: "#fafafa",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  Editor
                </button>
              </div>
              {latestRenderUrl && !latestRenderUrl.includes("sceneflow.local") && (
                <a
                  href={latestRenderUrl}
                  download="sceneflow-render.mp4"
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    padding: "6px 10px",
                    borderRadius: 8,
                    border: "1px solid #3f3f46",
                    background: "#18181b",
                    color: "#fafafa",
                    fontSize: 12,
                    fontWeight: 600,
                    textDecoration: "none",
                  }}
                >
                  ↓ Download
                </a>
              )}
            </div>

            {selectedAsset ? (
              <div
                data-testid="isolated-asset-viewer"
                style={{
                  background: "#111115",
                  border: "1px solid #3f3f46",
                  borderRadius: 16,
                  padding: 16,
                  display: "grid",
                  gap: 12,
                  textAlign: "center",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 11, color: "#a5b4fc", fontWeight: 600 }}>
                    {selectedAsset.kind.toUpperCase()} PREVIEW
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedAsset(null)}
                    style={{ fontSize: 11, color: "#fafafa", background: "#27272a", border: "none", borderRadius: 6, padding: "4px 8px", cursor: "pointer" }}
                  >
                    ← Back to Film
                  </button>
                </div>
                {selectedAsset.kind === "image" && (
                  <img
                    src={selectedAsset.url}
                    alt={selectedAsset.title}
                    style={{ width: "100%", maxHeight: 420, objectFit: "contain", borderRadius: 10, background: "#000" }}
                  />
                )}
                {selectedAsset.kind === "video" && (
                  <video
                    src={selectedAsset.url}
                    controls
                    playsInline
                    style={{ width: "100%", maxHeight: 420, borderRadius: 10, background: "#000" }}
                  />
                )}
                {selectedAsset.kind === "audio" && (
                  <audio src={selectedAsset.url} controls style={{ width: "100%" }} />
                )}
                <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.06em", color: "#d4d4d8" }}>
                  {selectedAsset.title.toUpperCase()}
                </div>
              </div>
            ) : (
            <div
              ref={previewRef}
              onPointerMove={handlePreviewPointerMove}
              onPointerUp={() => setDraggingCaption(false)}
              onPointerLeave={() => setDraggingCaption(false)}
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
              {activeBrollUrl &&
                (activeBrollClip?.mediaType === "image" ||
                /\.(png|jpe?g|webp)(\?|$)/i.test(activeBrollUrl) ? (
                  <img
                    src={activeBrollUrl}
                    alt={activeBrollClip?.title ?? "B-Roll"}
                    style={{
                      position: "absolute",
                      inset: 0,
                      width: "100%",
                      height: "100%",
                      objectFit: (activeBrollClip?.fit ?? activeSegment?.backgroundFit) === "cover" ? "cover" : "contain",
                      opacity: 0.9,
                      zIndex: 1,
                      pointerEvents: "none",
                    }}
                  />
                ) : (
                  <video
                    ref={videoRef}
                    src={activeBrollUrl}
                    preload="auto"
                    muted
                    loop
                    playsInline
                    style={{
                      position: "absolute",
                      inset: 0,
                      width: "100%",
                      height: "100%",
                      objectFit: (activeBrollClip?.fit ?? activeSegment?.backgroundFit) === "cover" ? "cover" : "contain",
                      opacity: 0.85,
                      zIndex: 1,
                      pointerEvents: "none",
                    }}
                  />
                ))}

              {activeSegment &&
                !activeSegment.skipLipSyncOnFullBroll &&
                activeSegment.avatarOverlay?.enabled !== false &&
                (activeBrollClip ? activeBrollClip.showAvatarMedallion : true) &&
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
                      {activeCharacter?.referenceVideoUrl ? (
                        <video
                          data-testid="preview-avatar-video"
                          src={activeCharacter.referenceVideoUrl}
                          autoPlay
                          loop
                          muted
                          playsInline
                          style={{ width: "100%", height: "100%", objectFit: "cover" }}
                        />
                      ) : avatarImageUrl ? (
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

              <div
                dir={sceneGraph.rtl ? "rtl" : "ltr"}
                data-testid="preview-caption-chunk"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setDraggingCaption(true);
                }}
                title="Drag to move captions"
                style={{
                  position: "absolute",
                  left: `${sceneGraph.captionStyle?.xPct ?? 50}%`,
                  top: `${sceneGraph.captionStyle?.yPct ?? 72}%`,
                  transform: "translate(-50%, -50%)",
                  zIndex: 4,
                  maxWidth: "90%",
                  display: "inline-flex",
                  flexWrap: "wrap",
                  justifyContent: "center",
                  gap: "6px",
                  background: "rgba(9, 9, 11, 0.85)",
                  padding: "8px 14px",
                  borderRadius: 10,
                  border: draggingCaption ? "1.5px solid #818cf8" : "1px solid transparent",
                  fontSize:
                    sceneGraph.captionStyle?.size === "S"
                      ? 13
                      : sceneGraph.captionStyle?.size === "L"
                        ? 22
                        : sceneGraph.captionStyle?.size === "XL"
                          ? 27
                          : 17,
                  fontWeight: 800,
                  lineHeight: 1.3,
                  cursor: "grab",
                  userSelect: "none",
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

              <div style={{ position: "relative", zIndex: 3, textAlign: "center", padding: "16px 8px" }}>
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
            )}

            <div
              style={{
                background: "#111115",
                border: "1px solid #27272a",
                borderRadius: 10,
                padding: 10,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                fontSize: 11,
              }}
            >
              <span style={{ color: "#d4d4d8" }}>
                Captions (drag on video · {sceneGraph.captionStyle?.xPct ?? 50}%, {sceneGraph.captionStyle?.yPct ?? 72}%)
              </span>
              <div style={{ display: "flex", gap: 4 }}>
                {(["S", "M", "L", "XL"] as CaptionSize[]).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    data-testid={`caption-size-${sz}`}
                    onClick={() =>
                      setSceneGraph((prev) =>
                        prev
                          ? {
                              ...prev,
                              captionStyle: {
                                size: sz,
                                xPct: prev.captionStyle?.xPct ?? 50,
                                yPct: prev.captionStyle?.yPct ?? 72,
                              },
                            }
                          : prev,
                      )
                    }
                    style={{
                      padding: "4px 8px",
                      borderRadius: 6,
                      border: (sceneGraph.captionStyle?.size ?? "M") === sz ? "1px solid #6366f1" : "1px solid #3f3f46",
                      background: (sceneGraph.captionStyle?.size ?? "M") === sz ? "#1e1b4b" : "#18181b",
                      color: "#fafafa",
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {sz}
                  </button>
                ))}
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
                    autoPlay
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
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", paddingTop: 4 }}>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!selected) return;
                      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/approve`, {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          workspaceId: selected.workspaceId,
                          userId: selected.userId,
                        }),
                      });
                      if (res.ok) {
                        setProject((p) => (p ? { ...p, status: "approved" } : p));
                        setStatus({
                          type: "ok",
                          text: "Video approved! You can continue editing cuts, images, avatar timing, and sources.",
                        });
                      }
                    }}
                    style={{
                      padding: "7px 14px",
                      borderRadius: 999,
                      border: "none",
                      background: project?.status === "approved" ? "#065f46" : "#10b981",
                      color: project?.status === "approved" ? "#d1fae5" : "#09090b",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {project?.status === "approved" ? "✓ Video Approved" : "✓ Approve Video"}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!selected) return;
                      const qs = new URLSearchParams({
                        workspaceId: selected.workspaceId,
                        userId: selected.userId,
                      });
                      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}?${qs.toString()}`, {
                        method: "DELETE",
                      });
                      if (res.ok) {
                        window.location.href = "/dashboard";
                      }
                    }}
                    style={{
                      padding: "7px 14px",
                      borderRadius: 999,
                      border: "1px solid #7f1d1d",
                      background: "transparent",
                      color: "#fca5a5",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    ✕ Discard Draft
                  </button>
                </div>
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
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                <strong style={{ fontSize: 13 }}>Fact-Check &amp; Citations ({claims.length})</strong>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    data-testid="add-source-toggle-btn"
                    onClick={() => setShowAddSource((s) => !s)}
                    style={{
                      fontSize: 12,
                      padding: "6px 10px",
                      borderRadius: 6,
                      border: "1px solid #6366f1",
                      background: "#1e1b4b",
                      color: "#fafafa",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    + Add Source
                  </button>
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
              </div>

              {showAddSource && (
                <div style={{ padding: 10, borderRadius: 8, background: "#18181b", border: "1px solid #3f3f46", display: "grid", gap: 6, fontSize: 11 }}>
                  <input
                    placeholder="Source Title (e.g. MIT AI Report 2026)"
                    value={newSourceTitle}
                    onChange={(e) => setNewSourceTitle(e.target.value)}
                    style={{ padding: 6, borderRadius: 6, border: "1px solid #3f3f46", background: "#09090b", color: "#fafafa" }}
                  />
                  <input
                    placeholder="Source URL (https://...)"
                    value={newSourceUrl}
                    onChange={(e) => setNewSourceUrl(e.target.value)}
                    style={{ padding: 6, borderRadius: 6, border: "1px solid #3f3f46", background: "#09090b", color: "#fafafa" }}
                  />
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                    <label style={{ color: "#a1a1aa" }}>
                      Show From (sec)
                      <input
                        type="number"
                        min={0}
                        step={0.5}
                        value={newSourceStartSec}
                        onChange={(e) => setNewSourceStartSec(Math.max(0, Number(e.target.value) || 0))}
                        style={{ width: "100%", marginTop: 2, padding: 5, borderRadius: 5, border: "1px solid #3f3f46", background: "#09090b", color: "#fafafa" }}
                      />
                    </label>
                    <label style={{ color: "#a1a1aa" }}>
                      Until (sec)
                      <input
                        type="number"
                        min={0.5}
                        step={0.5}
                        value={newSourceEndSec}
                        onChange={(e) => setNewSourceEndSec(Math.max(0.5, Number(e.target.value) || 1))}
                        style={{ width: "100%", marginTop: 2, padding: 5, borderRadius: 5, border: "1px solid #3f3f46", background: "#09090b", color: "#fafafa" }}
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    data-testid="confirm-add-source-btn"
                    onClick={onAddCustomSource}
                    style={{ padding: "6px 10px", borderRadius: 6, border: "none", background: "#4f46e5", color: "#fff", fontWeight: 600, cursor: "pointer" }}
                  >
                    Save Source to Timeline
                  </button>
                </div>
              )}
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

          <StudioAssetsPanel
            characterName={characters[0]?.name ?? "Avatar"}
            characterImageUrl={avatarImageUrl}
            language={sceneGraph.language}
            aspectRatio={sceneGraph.aspectRatio}
            assets={[
              ...(avatarImageUrl
                ? [{ id: "char-avatar", title: characters[0]?.name ?? "Avatar Portrait", url: avatarImageUrl, kind: "image" as const }]
                : []),
              ...(sceneGraph.brollTracks ?? []).map((b) => ({
                id: b.id,
                title: b.title,
                url: b.url,
                kind: (b.mediaType === "image" ? "image" : "video") as "image" | "video",
              })),
              ...sceneGraph.segments
                .filter((s) => Boolean(s.audioUrl && !s.audioUrl.includes("sceneflow.local")))
                .map((s) => ({
                  id: `aud-${s.id}`,
                  title: `${s.role.toUpperCase()} Narration`,
                  url: s.audioUrl!,
                  kind: "audio" as const,
                })),
            ]}
            variants={variants}
            onSelectAsset={(asset) => setSelectedAsset(asset)}
          />
        </div>
      )}
    </div>
  );
}
