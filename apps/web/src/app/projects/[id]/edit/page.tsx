"use client";

import Link from "next/link";
import { use, useEffect, useMemo, useState } from "react";
import { FunnelStepper } from "@/components/FunnelStepper";
import { WorkspaceSelector, type SelectedWorkspace } from "@/components/WorkspaceSelector";
import { EditorPreviewPlayer } from "@/components/editor/EditorPreviewPlayer";
import { EditorTopBar } from "@/components/editor/EditorTopBar";
import { MediaBinPanel } from "@/components/editor/MediaBinPanel";
import { MultiTrackTimeline } from "@/components/editor/MultiTrackTimeline";
import {
  getFunnelStepHref,
  getNextRequiredStep,
  isStepUnlocked,
  readFunnelProgress,
} from "@/lib/funnel-state";
import {
  insertImageClipAtPlayhead,
  splitBrollClipAtPlayhead,
  splitSegmentAtPlayhead,
} from "@/lib/nle-timeline-ops";
import type {
  AspectRatio,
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
  format: string;
  renderUrl: string | null;
}

interface CharacterSummary {
  id: string;
  name: string;
  baseImageUrl: string;
  referenceVideoUrl?: string | null;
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

interface BrandKitState {
  primaryColor?: string;
  accentColor?: string;
  fontFamily?: string;
  logoUrl?: string;
}

export default function ProjectStudioEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: projectId } = use(params);
  const [selected, setSelected] = useState<SelectedWorkspace | null>(null);
  const [project, setProject] = useState<ProjectRecord | null>(null);
  const [sceneGraph, setSceneGraph] = useState<SceneGraph | null>(null);
  const [variants, setVariants] = useState<VariantRecord[]>([]);
  const [characters, setCharacters] = useState<CharacterSummary[]>([]);
  const [claims, setClaims] = useState<ClaimRecord[]>([]);
  const [brandKit, setBrandKit] = useState<BrandKitState>({});

  const [playing, setPlaying] = useState(false);
  const [playheadMs, setPlayheadMs] = useState(0);
  const [saving, setSaving] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [factChecking, setFactChecking] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [reviewPath, setReviewPath] = useState<string | null>(null);
  const [status, setStatus] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!selected) return;
    const qs = new URLSearchParams({
      workspaceId: selected.workspaceId,
      userId: selected.userId,
    });

    fetch(`/api/projects/${encodeURIComponent(projectId)}?${qs.toString()}`)
      .then((r) => r.json())
      .then((data: { project?: ProjectRecord; variants?: VariantRecord[]; error?: string }) => {
        if (!data.project) {
          setStatus({ type: "error", text: data.error ?? "Projet introuvable" });
          return;
        }
        setProject(data.project);
        setSceneGraph(data.project.sceneGraphJson);
        setVariants(data.variants ?? []);
      })
      .catch(() => setStatus({ type: "error", text: "Erreur réseau lors du chargement." }));

    fetch(`/api/library/characters?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { characters?: CharacterSummary[] } | null) => {
        setCharacters(d?.characters ?? []);
      })
      .catch(() => {});

    fetch(`/api/workspaces/brand?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { brandKit?: BrandKitState } | null) => {
        if (d?.brandKit) setBrandKit(d.brandKit);
      })
      .catch(() => {});
  }, [selected, projectId]);

  const totalDurationMs = useMemo(() => {
    const segEnd = sceneGraph?.segments[sceneGraph.segments.length - 1]?.endMs ?? 10_000;
    const brollEnd = (sceneGraph?.brollTracks ?? []).reduce(
      (max, c) => Math.max(max, c.endMs),
      0,
    );
    return Math.max(segEnd, brollEnd, 5000);
  }, [sceneGraph]);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      setPlayheadMs((prev) => {
        const next = prev + 100;
        return next >= totalDurationMs ? 0 : next;
      });
    }, 100);
    return () => clearInterval(id);
  }, [playing, totalDurationMs]);

  const funnelProgress = selected ? readFunnelProgress(selected.workspaceId) : null;
  const funnelUnlocked = funnelProgress ? isStepUnlocked(funnelProgress, "editor") : true;
  const missingStep = funnelProgress ? getNextRequiredStep(funnelProgress) : "workspace";

  function updateSceneGraph(updater: (prev: SceneGraph) => SceneGraph) {
    setSceneGraph((prev) => {
      if (!prev) return prev;
      setHasUnsavedChanges(true);
      return updater(prev);
    });
  }

  async function handleSave() {
    if (!selected || !sceneGraph) return;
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
      if (res.ok) {
        setHasUnsavedChanges(false);
        setStatus({ type: "ok", text: "Montage enregistré." });
      } else {
        setStatus({ type: "error", text: "Échec de l'enregistrement." });
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleExport() {
    if (!selected) return;
    if (hasUnsavedChanges) await handleSave();
    setRendering(true);
    setStatus(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/render`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: selected.workspaceId,
          userId: selected.userId,
        }),
      });
      const data = (await res.json()) as { renderUrl?: string; error?: string };
      if (!res.ok) {
        setStatus({ type: "error", text: data.error ?? "Échec de l'export." });
        return;
      }
      if (data.renderUrl) {
        setVariants((prev) => [
          { id: `render-${Date.now()}`, format: sceneGraph?.aspectRatio ?? "9:16", renderUrl: data.renderUrl! },
          ...prev,
        ]);
      }
      setStatus({ type: "ok", text: "Export terminé !" });
    } finally {
      setRendering(false);
    }
  }

  async function handleRunFactCheck() {
    if (!selected) return;
    setFactChecking(true);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/fact-check`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: selected.workspaceId,
          userId: selected.userId,
        }),
      });
      const data = (await res.json()) as { claims?: ClaimRecord[] };
      if (res.ok && data.claims) setClaims(data.claims);
    } finally {
      setFactChecking(false);
    }
  }

  async function handleCreateReviewLink() {
    if (!selected) return;
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/review-links`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workspaceId: selected.workspaceId,
        userId: selected.userId,
      }),
    });
    const data = (await res.json()) as { reviewUrl?: string };
    if (res.ok && data.reviewUrl) setReviewPath(data.reviewUrl);
  }

  const activeSegment = sceneGraph?.segments.find(
    (s) => playheadMs >= s.startMs && playheadMs <= s.endMs,
  ) ?? sceneGraph?.segments[0];

  const activeBroll = (sceneGraph?.brollTracks ?? []).find(
    (c) => playheadMs >= c.startMs && playheadMs <= c.endMs,
  );

  const activeClaims = claims.filter(
    (c) => c.overlayEnabled && playheadMs >= c.timecodeStartMs && playheadMs <= c.timecodeEndMs,
  );

  const activeAvatar = characters.find(
    (c) => c.id === (funnelProgress?.avatarCharacterId ?? sceneGraph?.characterId),
  );

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#09090b",
        color: "#fafafa",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <div style={{ padding: "12px 16px 0" }}>
        <FunnelStepper currentStep="editor" workspaceId={selected?.workspaceId} />
        {!selected && <WorkspaceSelector onSelect={setSelected} />}
      </div>

      {selected && funnelProgress && !funnelUnlocked && (
        <div
          style={{
            margin: "0 16px 12px",
            padding: "12px 16px",
            borderRadius: 10,
            background: "#2e1065",
            border: "1px solid #6366f1",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <span style={{ fontSize: 13 }}>
            🔒 Étape amont non validée dans le funnel ({missingStep}). Complétez-la pour un montage complet.
          </span>
          <Link
            href={getFunnelStepHref(missingStep, funnelProgress)}
            style={{
              padding: "6px 12px",
              borderRadius: 8,
              background: "#6366f1",
              color: "#fff",
              fontSize: 12,
              fontWeight: 700,
              textDecoration: "none",
            }}
          >
            Aller à l&apos;étape requise →
          </Link>
        </div>
      )}

      <EditorTopBar
        projectId={projectId}
        projectTitle={project?.title ?? "Projet sans titre"}
        aspectRatio={sceneGraph?.aspectRatio ?? "9:16"}
        onChangeAspectRatio={(ratio: AspectRatio) =>
          updateSceneGraph((prev) => ({ ...prev, aspectRatio: ratio }))
        }
        saving={saving}
        rendering={rendering}
        hasUnsavedChanges={hasUnsavedChanges}
        renderUrl={variants.find((v) => v.renderUrl)?.renderUrl ?? null}
        reviewPath={reviewPath}
        onSave={handleSave}
        onExport={handleExport}
        onCreateReviewLink={handleCreateReviewLink}
      />

      {status && (
        <div
          style={{
            padding: "6px 16px",
            fontSize: 12,
            background: status.type === "ok" ? "#064e3b" : "#450a0a",
            color: status.type === "ok" ? "#34d399" : "#fca5a5",
          }}
        >
          {status.text}
        </div>
      )}

      <div
        style={{
          flex: 1,
          display: "grid",
          gridTemplateColumns: "320px 1fr",
          minHeight: 440,
        }}
      >
        <MediaBinPanel
          workspaceId={selected?.workspaceId}
          userId={selected?.userId}
          brollTracks={sceneGraph?.brollTracks ?? []}
          segments={sceneGraph?.segments ?? []}
          captionSize={sceneGraph?.captionStyle?.size ?? "M"}
          claims={claims}
          factChecking={factChecking}
          onAddBrollClip={(clip: Omit<BrollTrackClip, "id">) =>
            updateSceneGraph((prev) => ({
              ...prev,
              brollTracks: [
                ...(prev.brollTracks ?? []),
                { ...clip, id: `clip-${Date.now()}` },
              ],
            }))
          }
          onInsertImageAtPlayhead={(input) =>
            updateSceneGraph((prev) => ({
              ...prev,
              brollTracks: insertImageClipAtPlayhead(prev.brollTracks ?? [], {
                ...input,
                playheadMs,
              }),
            }))
          }
          onRemoveBrollClip={(id) =>
            updateSceneGraph((prev) => ({
              ...prev,
              brollTracks: (prev.brollTracks ?? []).filter((c) => c.id !== id),
            }))
          }
          onChangeCaptionSize={(size: CaptionSize) =>
            updateSceneGraph((prev) => ({
              ...prev,
              captionStyle: {
                size,
                xPct: prev.captionStyle?.xPct ?? 50,
                yPct: prev.captionStyle?.yPct ?? 72,
              },
            }))
          }
          onAddAvatarAppearance={() =>
            updateSceneGraph((prev) => {
              const lastEnd = prev.segments[prev.segments.length - 1]?.endMs ?? 0;
              const newSeg: SceneSegment = {
                id: `app-${Date.now()}`,
                role: "body",
                startMs: lastEnd,
                endMs: lastEnd + 4000,
                scriptText: "Nouvelle apparition de l'avatar...",
                language: prev.language ?? "fr",
                avatarDisplayMode: "medallion",
                skipLipSyncOnFullBroll: false,
                words: [],
                citations: [],
              };
              return { ...prev, segments: [...prev.segments, newSeg] };
            })
          }
          onUpdateSegment={(id, patch) =>
            updateSceneGraph((prev) => ({
              ...prev,
              segments: prev.segments.map((s) => (s.id === id ? { ...s, ...patch } : s)),
            }))
          }
          onRemoveSegment={(id) =>
            updateSceneGraph((prev) => ({
              ...prev,
              segments: prev.segments.filter((s) => s.id !== id),
            }))
          }
          onRunFactCheck={handleRunFactCheck}
          onToggleClaimOverlay={(claimId, enabled) =>
            setClaims((prev) =>
              prev.map((c) => (c.id === claimId ? { ...c, overlayEnabled: enabled } : c)),
            )
          }
        />

        <EditorPreviewPlayer
          aspectRatio={sceneGraph?.aspectRatio ?? "9:16"}
          playheadMs={playheadMs}
          totalDurationMs={totalDurationMs}
          playing={playing}
          activeSegment={activeSegment}
          activeBroll={activeBroll}
          activeClaims={activeClaims}
          avatarMediaUrl={activeAvatar?.baseImageUrl ?? null}
          captionStyle={sceneGraph?.captionStyle}
          brandKit={brandKit}
          onTogglePlay={() => setPlaying((p) => !p)}
          onSeek={(ms) => {
            setPlaying(false);
            setPlayheadMs(ms);
          }}
          onChangeCaptionPosition={(xPct, yPct) =>
            updateSceneGraph((prev) => ({
              ...prev,
              captionStyle: {
                size: prev.captionStyle?.size ?? "M",
                xPct,
                yPct,
              },
            }))
          }
        />
      </div>

      <MultiTrackTimeline
        playheadMs={playheadMs}
        totalDurationMs={totalDurationMs}
        brollTracks={sceneGraph?.brollTracks ?? []}
        segments={sceneGraph?.segments ?? []}
        claims={claims}
        onSeek={(ms) => {
          setPlaying(false);
          setPlayheadMs(ms);
        }}
        onSplitAtPlayhead={() =>
          updateSceneGraph((prev) => ({
            ...prev,
            brollTracks: splitBrollClipAtPlayhead(prev.brollTracks ?? [], playheadMs),
            segments: splitSegmentAtPlayhead(prev.segments, playheadMs),
          }))
        }
        onAddAvatarAppearance={() =>
          updateSceneGraph((prev) => {
            const lastEnd = prev.segments[prev.segments.length - 1]?.endMs ?? 0;
            return {
              ...prev,
              segments: [
                ...prev.segments,
                {
                  id: `app-${Date.now()}`,
                  role: "body",
                  startMs: lastEnd,
                  endMs: lastEnd + 4000,
                  scriptText: "Nouvelle apparition de l'avatar...",
                  language: prev.language ?? "fr",
                  avatarDisplayMode: "medallion",
                  skipLipSyncOnFullBroll: false,
                  words: [],
                  citations: [],
                },
              ],
            };
          })
        }
      />
    </div>
  );
}
