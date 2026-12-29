"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import {
  SCENEFLOW_APPS,
  STARTER_TEMPLATES,
  getAppById,
  getStarterTemplateById,
  type StarterTemplate,
} from "@/lib/apps-catalog";
import { FunnelStepper } from "@/components/FunnelStepper";
import { VideoUploadInput } from "@/components/VideoUploadInput";
import { readClientSession } from "@/lib/client-session";
import { readFunnelProgress, saveFunnelProgress } from "@/lib/funnel-state";
import { applyEditedScriptToSegments, canProceedToAvatar } from "@/lib/base-video-approval";
import type { SceneGraph } from "@sceneflow/timeline-schema";
import type { HydratedTemplate } from "@/lib/templates-handlers";

function PromptHubContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const initialAppId = searchParams.get("app") || "script-to-video";
  const initialTemplateId = searchParams.get("template");

  const [selectedAppId, setSelectedAppId] = useState(
    getAppById(initialAppId)?.id ?? "script-to-video",
  );
  const [promptText, setPromptText] = useState("");
  const [backgroundVideoUrl, setBackgroundVideoUrl] = useState("");
  const [aspectRatio, setAspectRatio] = useState<"9:16" | "16:9">(
    getAppById(initialAppId)?.defaultAspectRatio ?? "9:16",
  );
  const [durationMode, setDurationMode] = useState<"auto" | "manual">("auto");
  const [targetDurationSec, setTargetDurationSec] = useState<number>(30);
  const [generateAbHooks, setGenerateAbHooks] = useState<boolean>(true);
  const [configOpen, setConfigOpen] = useState(false);

  const [workspaceId, setWorkspaceId] = useState("");
  const [userId, setUserId] = useState("");
  const [creditBalance, setCreditBalance] = useState<number | null>(null);
  const [liveTemplates, setLiveTemplates] = useState<HydratedTemplate[]>([]);
  const [selectedTemplates, setSelectedTemplates] = useState<
    Array<{ id: string; title: string; videoUrl?: string; aspectRatio: "9:16" | "16:9" | "4:5" }>
  >([]);
  const [brandValidated, setBrandValidated] = useState(true);
  const [userVideos, setUserVideos] = useState<
    Array<{ id: string; title: string; fileUrl: string; mediaType: string }>
  >([]);
  const [submitting, setSubmitting] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [draftPreview, setDraftPreview] = useState<{
    projectId: string;
    title: string;
    sceneGraph?: SceneGraph;
    editedScript?: string;
    voiceAudioUrl?: string | null;
    voiceAudioTracks?: string[];
    activeAudioIndex?: number;
    playingAllAudio?: boolean;
    voiceLoading?: boolean;
    voiceApproved?: boolean;
    videoApproved?: boolean;
    segments: Array<{
      id: string;
      spokenText?: string;
      scriptText?: string;
      skipLipSyncOnFullBroll?: boolean;
      brollMediaUrl?: string;
    }>;
    renderUrl?: string | null;
    rendering?: boolean;
  } | null>(null);

  useEffect(() => {
    const appParam = searchParams.get("app");
    if (appParam && getAppById(appParam)) {
      const app = getAppById(appParam)!;
      setSelectedAppId(app.id);
      setAspectRatio(app.defaultAspectRatio);
    }
    const tplParam = searchParams.get("template");
    const videoParam = searchParams.get("video");
    if (tplParam) {
      const tpl = getStarterTemplateById(tplParam);
      if (tpl) applyTemplate(tpl, videoParam || undefined);
    } else if (videoParam) {
      setBackgroundVideoUrl(videoParam);
    }
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    fetch(`/api/templates?appId=${encodeURIComponent(selectedAppId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { templates?: HydratedTemplate[] } | null) => {
        if (!active) return;
        setLiveTemplates(d?.templates ?? []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [selectedAppId]);

  useEffect(() => {
    const session = readClientSession();
    if (!session.userId) return;
    setUserId(session.userId);

    fetch(`/api/workspaces?userId=${encodeURIComponent(session.userId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { workspaces?: Array<{ id: string }> } | null) => {
        const list = d?.workspaces ?? [];
        const activeId =
          (session.workspaceId && list.find((w) => w.id === session.workspaceId)?.id) ||
          list[0]?.id ||
          "";
        if (!activeId) return;
        setWorkspaceId(activeId);
        const progress = readFunnelProgress(activeId);
        setBrandValidated(progress.brandValidated);

        if (!progress.brandValidated) {
          const brandQs = new URLSearchParams({ workspaceId: activeId, userId: session.userId! });
          fetch(`/api/workspaces/brand?${brandQs.toString()}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((b: { brandKit?: { primaryColor?: string; fontFamily?: string } } | null) => {
              const hasKit = Boolean(b?.brandKit?.primaryColor || b?.brandKit?.fontFamily);
              if (hasKit) {
                saveFunnelProgress(activeId, { brandValidated: true });
                setBrandValidated(true);
              }
            })
            .catch(() => {});
        }

        const qs = new URLSearchParams({ workspaceId: activeId, userId: session.userId! });
        fetch(`/api/billing?${qs.toString()}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((b: { creditBalance?: number } | null) => {
            if (typeof b?.creditBalance === "number") setCreditBalance(b.creditBalance);
          })
          .catch(() => {});

        fetch(`/api/library/files?${qs.toString()}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((f: { files?: Array<{ id: string; title: string; fileUrl: string; mediaType: string }> } | null) => {
            setUserVideos((f?.files ?? []).filter((item) => item.mediaType === "video"));
          })
          .catch(() => {});
      })
      .catch(() => {});
  }, []);

  const currentApp = getAppById(selectedAppId) ?? SCENEFLOW_APPS[0];

  function toggleTemplate(tpl: StarterTemplate, videoUrl?: string) {
    setSelectedAppId(tpl.appId);
    setAspectRatio(tpl.aspectRatio);
    setSelectedTemplates((prev) => {
      const exists = prev.some((item) => item.id === tpl.id);
      if (exists) {
        const next = prev.filter((item) => item.id !== tpl.id);
        setBackgroundVideoUrl(next[0]?.videoUrl ?? "");
        return next;
      }
      if (prev.length >= 10) {
        setError("Maximum 10 templates vidéo sélectionnables pour une vidéo de base.");
        return prev;
      }
      setError(null);
      const next = [...prev, { id: tpl.id, title: tpl.title, videoUrl, aspectRatio: tpl.aspectRatio }];
      if (videoUrl && !backgroundVideoUrl) setBackgroundVideoUrl(videoUrl);
      return next;
    });
  }

  function applyTemplate(tpl: StarterTemplate, videoUrl?: string) {
    setSelectedAppId(tpl.appId);
    setAspectRatio(tpl.aspectRatio);
    setDurationMode(tpl.durationMode);
    setTargetDurationSec(tpl.targetDurationSec);
    setGenerateAbHooks(tpl.generateAbHooks);
    setPromptText(tpl.promptTemplate);
    if (videoUrl) setBackgroundVideoUrl(videoUrl);
    setSelectedTemplates((prev) =>
      prev.some((item) => item.id === tpl.id)
        ? prev
        : prev.length < 10
          ? [...prev, { id: tpl.id, title: tpl.title, videoUrl, aspectRatio: tpl.aspectRatio }]
          : prev,
    );
  }

  async function handleStartCreating(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!userId || !workspaceId) {
      router.push("/login");
      return;
    }

    const trimmed = promptText.trim();
    if (!trimmed) {
      setError("Describe your video, paste a script, or enter an article URL first.");
      return;
    }

    setSubmitting(true);
    setProgressPct(12);
    setProgressLabel("Writing AI script & selecting visuals...");
    setDraftPreview({
      projectId: "pending",
      title: "Generating your video...",
      segments: [],
      renderUrl: null,
      rendering: true,
    });

    const progressTimer = setInterval(() => {
      setProgressPct((prev) => (prev < 90 ? prev + 4 : prev));
    }, 600);

    try {
      const isUrl = /^https?:\/\/\S+$/i.test(trimmed);
      const derivedTitle = isUrl
        ? `${currentApp.title} — ${new URL(trimmed).hostname}`
        : trimmed.split(/[.!?\n]/)[0]?.slice(0, 56).trim() || currentApp.title;

      const fallbackTemplateVideo = liveTemplates.find((t) => t.previewVideoUrl)?.previewVideoUrl;
      const selectedUrls = selectedTemplates
        .map((t) => t.videoUrl)
        .filter((u): u is string => Boolean(u));
      const effectiveBgVideoUrl =
        selectedUrls[0] || backgroundVideoUrl || fallbackTemplateVideo || undefined;

      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId,
          title: derivedTitle,
          appId: currentApp.id,
          useAiScript: true,
          generateAbHooks,
          briefText: isUrl ? `Create a video summarizing: ${trimmed}` : trimmed,
          sourceUrl: isUrl ? trimmed : undefined,
          backgroundVideoUrl: effectiveBgVideoUrl,
          templateVideoUrls: selectedUrls.length > 0 ? selectedUrls : undefined,
          aspectRatio,
          durationMode,
          targetDurationSec: durationMode === "manual" ? targetDurationSec : undefined,
        }),
      });

      const data = (await res.json()) as {
        project?: { id: string; title: string };
        sceneGraph?: SceneGraph;
        error?: string;
      };
      if (!res.ok || !data.project?.id) {
        setError(data.error ?? "Unable to create video project.");
        setDraftPreview(null);
        return;
      }

      const initialScript = (data.sceneGraph?.segments ?? [])
        .map((s) => s.scriptText)
        .filter(Boolean)
        .join("\n");

      setProgressPct(62);
      setProgressLabel("Rendering voice & assembling video...");
      setDraftPreview({
        projectId: data.project.id,
        title: data.project.title,
        sceneGraph: data.sceneGraph,
        editedScript: initialScript,
        voiceAudioUrl: null,
        voiceLoading: true,
        voiceApproved: false,
        videoApproved: false,
        segments: [],
        renderUrl: null,
        rendering: true,
      });

      const [voiceRes, renderRes] = await Promise.all([
        fetch(`/api/projects/${encodeURIComponent(data.project.id)}/voice-preview`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ workspaceId, userId, sceneGraph: data.sceneGraph }),
        }).catch(() => null),
        fetch(`/api/projects/${encodeURIComponent(data.project.id)}/render`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ workspaceId, userId }),
        }),
      ]);

      const voiceData = voiceRes?.ok
        ? ((await voiceRes.json()) as {
            audioTracks?: Array<{ audioUrl: string }>;
            sceneGraph?: SceneGraph;
          })
        : null;
      const renderData = (await renderRes.json()) as { renderUrl?: string; error?: string };
      if (!renderRes.ok) {
        setError(renderData.error ?? "Video generation failed.");
        setDraftPreview(null);
        return;
      }

      const playableTracks = (voiceData?.audioTracks ?? [])
        .map((t) => t.audioUrl)
        .filter((u): u is string => Boolean(u && !u.includes("sceneflow.local")));
      const firstAudio = playableTracks[0] ?? voiceData?.audioTracks?.[0]?.audioUrl ?? null;

      setProgressPct(100);
      setDraftPreview({
        projectId: data.project.id,
        title: data.project.title,
        sceneGraph: voiceData?.sceneGraph ?? data.sceneGraph,
        editedScript: initialScript,
        voiceAudioUrl: firstAudio,
        voiceAudioTracks: playableTracks,
        activeAudioIndex: 0,
        playingAllAudio: false,
        voiceLoading: false,
        voiceApproved: false,
        videoApproved: false,
        segments: [],
        renderUrl: renderData.renderUrl ?? null,
        rendering: false,
      });
    } catch {
      setError("Network error while creating your video project.");
      setDraftPreview(null);
    } finally {
      clearInterval(progressTimer);
      setSubmitting(false);
    }
  }

  const matchingTemplates = STARTER_TEMPLATES.filter((t) => t.appId === currentApp.id);
  const visibleTemplates =
    matchingTemplates.length >= 2 ? matchingTemplates : STARTER_TEMPLATES.slice(0, 4);

  const activeConfigCount =
    1 + (durationMode === "manual" ? 1 : 0) + (generateAbHooks ? 1 : 0);

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#09090b",
        color: "#fafafa",
        padding: "48px 32px 64px",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
      }}
    >
      <div style={{ width: "100%", maxWidth: 820, display: "grid", gap: 24, marginTop: 8 }}>
        <FunnelStepper
          currentStep="base_video"
          workspaceId={workspaceId || undefined}
          progressOverride={workspaceId ? { workspaceId, brandValidated } : undefined}
        />

        {!brandValidated && workspaceId && (
          <div
            style={{
              padding: "14px 18px",
              borderRadius: 12,
              background: "#2e1065",
              border: "1px solid #6366f1",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              flexWrap: "wrap",
            }}
          >
            <span style={{ fontSize: 13, color: "#e0e7ff" }}>
              🔒 <strong>Étape 2 requise :</strong> validez votre Brand Kit avant de générer votre vidéo de base.
            </span>
            <Link
              href="/library/brand"
              style={{
                padding: "7px 14px",
                borderRadius: 8,
                background: "#6366f1",
                color: "#ffffff",
                fontSize: 12,
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              Configurer le Brand Kit →
            </Link>
          </div>
        )}

        {/* Main Prompt Hero */}
        <section style={{ display: "grid", gap: 20 }}>
          <h1
            style={{
              fontSize: 34,
              fontWeight: 700,
              textAlign: "center",
              margin: 0,
              letterSpacing: "-0.02em",
            }}
          >
            What video will you create?
          </h1>

          <form
            onSubmit={handleStartCreating}
            style={{
              position: "relative",
              background: "#121216",
              border: "1px solid #27272a",
              borderRadius: 18,
              padding: 18,
              display: "grid",
              gap: 14,
              boxShadow: "0 18px 48px rgba(0, 0, 0, 0.35)",
            }}
          >
            <textarea
              data-testid="director-prompt-input"
              value={promptText}
              onChange={(e) => setPromptText(e.target.value)}
              placeholder={currentApp.defaultPromptPlaceholder}
              rows={5}
              style={{
                width: "100%",
                background: "transparent",
                border: "none",
                outline: "none",
                resize: "vertical",
                color: "#fafafa",
                fontSize: 15,
                lineHeight: 1.55,
                fontFamily: "inherit",
              }}
            />

            {/* Bottom Controls inside Prompt Box */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                {/* App Selector */}
                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "6px 12px",
                    borderRadius: 999,
                    background: "#1a1a20",
                    border: "1px solid #2e2e36",
                    fontSize: 12,
                    fontWeight: 600,
                    color: "#fafafa",
                  }}
                >
                  <span
                    style={{
                      padding: "2px 6px",
                      borderRadius: 5,
                      background: currentApp.accentColor,
                      color: "#09090b",
                      fontSize: 10,
                      fontWeight: 800,
                    }}
                  >
                    {currentApp.badge}
                  </span>
                  <select
                    aria-label="Select workflow app"
                    value={selectedAppId}
                    onChange={(e) => {
                      const nextApp = getAppById(e.target.value);
                      setSelectedAppId(e.target.value);
                      if (nextApp) setAspectRatio(nextApp.defaultAspectRatio);
                    }}
                    style={{
                      background: "transparent",
                      border: "none",
                      color: "#fafafa",
                      fontSize: 12,
                      fontWeight: 600,
                      outline: "none",
                      cursor: "pointer",
                    }}
                  >
                    {SCENEFLOW_APPS.map((app) => (
                      <option key={app.id} value={app.id} style={{ background: "#18181b" }}>
                        {app.title}
                      </option>
                    ))}
                  </select>
                </label>

                {/* Credits / Budget Pill */}
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "7px 12px",
                    borderRadius: 999,
                    background: "#1a1a20",
                    border: "1px solid #2e2e36",
                    fontSize: 12,
                    color: "#d4d4d8",
                  }}
                >
                  <span style={{ color: "#a1a1aa" }}>Est.</span>
                  <strong>~{currentApp.estimatedCredits} credits</strong>
                  {creditBalance !== null && (
                    <span style={{ color: "#71717a" }}>· {creditBalance} left</span>
                  )}
                </div>

                {/* Configuration Popover Trigger */}
                <button
                  type="button"
                  onClick={() => setConfigOpen((v) => !v)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 7,
                    padding: "7px 12px",
                    borderRadius: 999,
                    background: configOpen ? "#27272a" : "#1a1a20",
                    border: "1px solid #2e2e36",
                    color: "#fafafa",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  <span>⚙ Configuration</span>
                  <span
                    style={{
                      padding: "1px 6px",
                      borderRadius: 999,
                      background: "#3f3f46",
                      fontSize: 11,
                    }}
                  >
                    {activeConfigCount}
                  </span>
                </button>
              </div>

              <button
                type="submit"
                disabled={submitting}
                data-testid="start-creating-button"
                style={{
                  padding: "9px 18px",
                  borderRadius: 999,
                  border: "none",
                  background: submitting ? "#52525b" : "#f4f4f5",
                  color: "#09090b",
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: submitting ? "not-allowed" : "pointer",
                }}
              >
                {submitting ? "Creating..." : "Start creating ↗"}
              </button>
            </div>

            {/* Configuration Popover (4 essential settings) */}
            {configOpen && (
              <div
                data-testid="prompt-configuration-panel"
                style={{
                  padding: 16,
                  borderRadius: 12,
                  background: "#18181d",
                  border: "1px solid #2e2e38",
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
                  gap: 12,
                }}
              >
                <label style={{ display: "grid", gap: 6, fontSize: 12 }}>
                  <span style={{ color: "#a1a1aa", fontWeight: 600 }}>Format</span>
                  <select
                    value={aspectRatio}
                    onChange={(e) => setAspectRatio(e.target.value as "9:16" | "16:9")}
                    style={selectStyle}
                  >
                    <option value="9:16">9:16 Vertical (Reels / TikTok)</option>
                    <option value="16:9">16:9 Landscape (YouTube)</option>
                  </select>
                </label>

                <label style={{ display: "grid", gap: 6, fontSize: 12 }}>
                  <span style={{ color: "#a1a1aa", fontWeight: 600 }}>Duration</span>
                  <select
                    value={durationMode === "auto" ? "auto" : String(targetDurationSec)}
                    onChange={(e) => {
                      if (e.target.value === "auto") {
                        setDurationMode("auto");
                      } else {
                        setDurationMode("manual");
                        setTargetDurationSec(Number(e.target.value));
                      }
                    }}
                    style={selectStyle}
                  >
                    <option value="auto">Auto-fit to speech</option>
                    <option value="15">Target 15s</option>
                    <option value="30">Target 30s</option>
                    <option value="60">Target 60s</option>
                  </select>
                </label>

                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 12,
                    color: "#e4e4e7",
                    paddingTop: 18,
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={generateAbHooks}
                    onChange={(e) => setGenerateAbHooks(e.target.checked)}
                  />
                  <span>Generate A/B Hooks</span>
                </label>
              </div>
            )}

            {backgroundVideoUrl && (
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  padding: "6px 12px",
                  borderRadius: 10,
                  background: "#18181d",
                  border: "1px solid #2e2e38",
                  fontSize: 12,
                  color: "#d4d4d8",
                }}
              >
                <span>🎞 Attached open-source stock video from template</span>
                <button
                  type="button"
                  onClick={() => setBackgroundVideoUrl("")}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "#a1a1aa",
                    cursor: "pointer",
                    fontSize: 12,
                  }}
                >
                  Remove
                </button>
              </div>
            )}

            {error && (
              <p style={{ margin: 0, fontSize: 12, color: "#fda4af" }}>{error}</p>
            )}
          </form>

          {/* Inline Video Preview directly under Prompt Box */}
          {draftPreview && (
            <div
              data-testid="dashboard-draft-preview"
              style={{
                background: "#121216",
                border: "1px solid #2e2e38",
                borderRadius: 16,
                padding: 20,
                display: "grid",
                gap: 16,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>
                  {draftPreview.title}
                </h2>
                {draftPreview.rendering && (
                  <span style={{ fontSize: 12, color: "#38bdf8", fontWeight: 600 }}>
                    Generating your video...
                  </span>
                )}
              </div>

              {draftPreview.rendering ? (
                <div
                  style={{
                    height: 220,
                    borderRadius: 12,
                    background: "#18181d",
                    border: "1px solid #27272a",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 14,
                    padding: 24,
                  }}
                >
                  <div style={{ fontSize: 14, fontWeight: 600, color: "#fafafa" }}>
                    {progressLabel || "Generating your video..."} ({progressPct}%)
                  </div>
                  <div
                    style={{
                      width: "100%",
                      maxWidth: 360,
                      height: 8,
                      borderRadius: 999,
                      background: "#27272a",
                      overflow: "hidden",
                    }}
                  >
                    <div
                      style={{
                        width: `${progressPct}%`,
                        height: "100%",
                        background: "linear-gradient(90deg, #38bdf8 0%, #6366f1 100%)",
                        transition: "width 0.35s ease",
                      }}
                    />
                  </div>
                </div>
              ) : (
                <div style={{ display: "grid", gap: 16 }}>
                  {/* Card 1: Script & Voice (independent approval) */}
                  <div
                    style={{
                      padding: 16,
                      borderRadius: 12,
                      background: "#18181d",
                      border: draftPreview.voiceApproved
                        ? "1.5px solid #10b981"
                        : "1px solid #27272a",
                      display: "grid",
                      gap: 10,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <strong style={{ fontSize: 13 }}>1. Script &amp; Voix</strong>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: draftPreview.voiceApproved ? "#34d399" : "#a1a1aa",
                        }}
                      >
                        {draftPreview.voiceApproved ? "✓ Voix validée" : "À écouter & valider"}
                      </span>
                    </div>

                    <textarea
                      rows={4}
                      value={draftPreview.editedScript ?? ""}
                      onChange={(e) =>
                        setDraftPreview((prev) =>
                          prev
                            ? { ...prev, editedScript: e.target.value, voiceApproved: false }
                            : prev,
                        )
                      }
                      placeholder="Texte lu par la voix..."
                      style={{
                        width: "100%",
                        padding: 10,
                        borderRadius: 8,
                        border: "1px solid #27272a",
                        background: "#09090b",
                        color: "#fafafa",
                        fontSize: 13,
                        lineHeight: 1.45,
                        resize: "vertical",
                      }}
                    />

                    {draftPreview.voiceAudioUrl &&
                      !draftPreview.voiceAudioUrl.includes("sceneflow.local") && (
                        <div style={{ display: "grid", gap: 8 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            {(draftPreview.voiceAudioTracks?.length ?? 0) > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftPreview((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          activeAudioIndex: 0,
                                          playingAllAudio: true,
                                          voiceAudioUrl: prev.voiceAudioTracks?.[0] ?? prev.voiceAudioUrl,
                                        }
                                      : prev,
                                  )
                                }
                                style={{
                                  padding: "6px 12px",
                                  borderRadius: 999,
                                  border: "1px solid #6366f1",
                                  background: draftPreview.playingAllAudio ? "#312e81" : "#1e1b4b",
                                  color: "#e0e7ff",
                                  fontSize: 12,
                                  fontWeight: 700,
                                  cursor: "pointer",
                                }}
                              >
                                ▶ Tout écouter ({draftPreview.voiceAudioTracks?.length} segments)
                              </button>
                            )}
                            {(draftPreview.voiceAudioTracks?.length ?? 0) > 1 && (
                              <span style={{ fontSize: 11, color: "#a1a1aa" }}>
                                Segment {(draftPreview.activeAudioIndex ?? 0) + 1} /{" "}
                                {draftPreview.voiceAudioTracks?.length}
                              </span>
                            )}
                          </div>
                          <audio
                            key={`${draftPreview.activeAudioIndex ?? 0}-${draftPreview.voiceAudioUrl}`}
                            controls
                            autoPlay={Boolean(draftPreview.playingAllAudio)}
                            src={draftPreview.voiceAudioUrl}
                            onEnded={() => {
                              setDraftPreview((prev) => {
                                if (!prev?.playingAllAudio || !prev.voiceAudioTracks?.length) {
                                  return prev ? { ...prev, playingAllAudio: false } : prev;
                                }
                                const nextIdx = (prev.activeAudioIndex ?? 0) + 1;
                                if (nextIdx >= prev.voiceAudioTracks.length) {
                                  return { ...prev, playingAllAudio: false, activeAudioIndex: 0, voiceAudioUrl: prev.voiceAudioTracks[0] };
                                }
                                return {
                                  ...prev,
                                  activeAudioIndex: nextIdx,
                                  voiceAudioUrl: prev.voiceAudioTracks[nextIdx],
                                };
                              });
                            }}
                            style={{ width: "100%", height: 36 }}
                          />
                        </div>
                      )}

                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        disabled={draftPreview.voiceLoading}
                        onClick={() =>
                          setDraftPreview((prev) =>
                            prev ? { ...prev, voiceApproved: !prev.voiceApproved } : prev,
                          )
                        }
                        style={{
                          padding: "7px 14px",
                          borderRadius: 999,
                          border: "none",
                          background: draftPreview.voiceApproved ? "#065f46" : "#10b981",
                          color: draftPreview.voiceApproved ? "#34d399" : "#09090b",
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {draftPreview.voiceApproved ? "✓ Voix validée" : "✓ Valider la voix"}
                      </button>
                      <button
                        type="button"
                        disabled={draftPreview.voiceLoading || !draftPreview.sceneGraph}
                        onClick={async () => {
                          if (!draftPreview.sceneGraph || !workspaceId || !userId) return;
                          setDraftPreview((prev) =>
                            prev ? { ...prev, voiceLoading: true, voiceApproved: false } : prev,
                          );
                          const updatedGraph: SceneGraph = {
                            ...draftPreview.sceneGraph,
                            segments: applyEditedScriptToSegments(
                              draftPreview.sceneGraph.segments,
                              draftPreview.editedScript ?? "",
                            ),
                          };
                          const vRes = await fetch(
                            `/api/projects/${encodeURIComponent(draftPreview.projectId)}/voice-preview`,
                            {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                workspaceId,
                                userId,
                                sceneGraph: updatedGraph,
                              }),
                            },
                          );
                          const vData = (await vRes.json()) as {
                            audioTracks?: Array<{ audioUrl: string }>;
                            sceneGraph?: SceneGraph;
                          };
                          const nextPlayable = (vData.audioTracks ?? [])
                            .map((t) => t.audioUrl)
                            .filter((u): u is string => Boolean(u && !u.includes("sceneflow.local")));
                          const nextAudio = nextPlayable[0] ?? vData.audioTracks?.[0]?.audioUrl ?? null;
                          setDraftPreview((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  sceneGraph: vData.sceneGraph ?? updatedGraph,
                                  voiceAudioUrl: nextAudio,
                                  voiceAudioTracks: nextPlayable,
                                  activeAudioIndex: 0,
                                  playingAllAudio: false,
                                  voiceLoading: false,
                                }
                              : prev,
                          );
                        }}
                        style={{
                          padding: "7px 14px",
                          borderRadius: 999,
                          border: "1px solid #3f3f46",
                          background: "transparent",
                          color: "#e4e4e7",
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        {draftPreview.voiceLoading ? "Synthèse..." : "↻ Refaire la voix"}
                      </button>
                    </div>
                  </div>

                  {/* Card 2: Video Templates (independent approval) */}
                  <div
                    style={{
                      padding: 16,
                      borderRadius: 12,
                      background: "#18181d",
                      border: draftPreview.videoApproved
                        ? "1.5px solid #10b981"
                        : "1px solid #27272a",
                      display: "grid",
                      gap: 10,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <strong style={{ fontSize: 13 }}>2. Assemblage Vidéo (Templates)</strong>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: draftPreview.videoApproved ? "#34d399" : "#a1a1aa",
                        }}
                      >
                        {draftPreview.videoApproved ? "✓ Vidéo validée" : "À vérifier & valider"}
                      </span>
                    </div>

                    {draftPreview.renderUrl &&
                      !draftPreview.renderUrl.includes("sceneflow.local") && (
                        <video
                          src={draftPreview.renderUrl}
                          controls
                          playsInline
                          style={{ width: "100%", maxHeight: 340, borderRadius: 10, background: "#000" }}
                        />
                      )}

                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftPreview((prev) =>
                            prev ? { ...prev, videoApproved: !prev.videoApproved } : prev,
                          )
                        }
                        style={{
                          padding: "7px 14px",
                          borderRadius: 999,
                          border: "none",
                          background: draftPreview.videoApproved ? "#065f46" : "#10b981",
                          color: draftPreview.videoApproved ? "#34d399" : "#09090b",
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        {draftPreview.videoApproved ? "✓ Vidéo validée" : "✓ Valider la vidéo"}
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          if (!workspaceId || !userId || !draftPreview.sceneGraph) return;
                          setDraftPreview((prev) =>
                            prev ? { ...prev, rendering: true, videoApproved: false } : prev,
                          );
                          const urls = selectedTemplates
                            .map((t) => t.videoUrl)
                            .filter((u): u is string => Boolean(u));
                          if (urls.length > 0) {
                            const totalMs =
                              draftPreview.sceneGraph.segments[
                                draftPreview.sceneGraph.segments.length - 1
                              ]?.endMs ?? 15_000;
                            const sliceMs = Math.max(2000, Math.floor(totalMs / urls.length));
                            const nextGraph: SceneGraph = {
                              ...draftPreview.sceneGraph,
                              brollTracks: urls.map((url, idx) => ({
                                id: `tpl-clip-${idx + 1}`,
                                url,
                                title: `Template ${idx + 1}`,
                                source: "pexels" as const,
                                mediaType: "video" as const,
                                startMs: idx * sliceMs,
                                endMs:
                                  idx === urls.length - 1
                                    ? Math.max((idx + 1) * sliceMs, totalMs)
                                    : (idx + 1) * sliceMs,
                                fit: "contain" as const,
                                audioMode: "mute" as const,
                                showAvatarMedallion: true,
                                startOffsetSec: 0,
                              })),
                            };
                            await fetch(
                              `/api/projects/${encodeURIComponent(draftPreview.projectId)}`,
                              {
                                method: "PATCH",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ workspaceId, userId, sceneGraph: nextGraph }),
                              },
                            ).catch(() => {});
                          }
                          const rRes = await fetch(
                            `/api/projects/${encodeURIComponent(draftPreview.projectId)}/render`,
                            {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ workspaceId, userId }),
                            },
                          );
                          const rData = (await rRes.json()) as { renderUrl?: string };
                          setDraftPreview((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  renderUrl: rData.renderUrl ?? prev.renderUrl,
                                  rendering: false,
                                }
                              : prev,
                          );
                        }}
                        style={{
                          padding: "7px 14px",
                          borderRadius: 999,
                          border: "1px solid #3f3f46",
                          background: "transparent",
                          color: "#e4e4e7",
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        ↻ Refaire la vidéo (garder la voix)
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {!draftPreview.rendering && (
                <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
                  <button
                    type="button"
                    disabled={
                      !canProceedToAvatar({
                        voiceApproved: Boolean(draftPreview.voiceApproved),
                        videoApproved: Boolean(draftPreview.videoApproved),
                      })
                    }
                    onClick={async () => {
                      if (workspaceId && userId) {
                        await fetch(
                          `/api/projects/${encodeURIComponent(draftPreview.projectId)}/approve`,
                          {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ workspaceId, userId }),
                          },
                        ).catch(() => {});
                        saveFunnelProgress(workspaceId, {
                          baseVideoProjectId: draftPreview.projectId,
                          baseVideoApproved: true,
                        });
                      }
                      router.push("/library/characters");
                    }}
                    style={{
                      padding: "9px 20px",
                      borderRadius: 999,
                      border: "none",
                      background: canProceedToAvatar({
                        voiceApproved: Boolean(draftPreview.voiceApproved),
                        videoApproved: Boolean(draftPreview.videoApproved),
                      })
                        ? "#10b981"
                        : "#27272a",
                      color: canProceedToAvatar({
                        voiceApproved: Boolean(draftPreview.voiceApproved),
                        videoApproved: Boolean(draftPreview.videoApproved),
                      })
                        ? "#09090b"
                        : "#71717a",
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: canProceedToAvatar({
                        voiceApproved: Boolean(draftPreview.voiceApproved),
                        videoApproved: Boolean(draftPreview.videoApproved),
                      })
                        ? "pointer"
                        : "not-allowed",
                    }}
                  >
                    ✓ Passer à l&apos;Avatar →
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      if (workspaceId && userId) {
                        const qs = new URLSearchParams({ workspaceId, userId });
                        await fetch(
                          `/api/projects/${encodeURIComponent(draftPreview.projectId)}?${qs.toString()}`,
                          { method: "DELETE" },
                        ).catch(() => {});
                        saveFunnelProgress(workspaceId, { baseVideoApproved: false });
                      }
                      setDraftPreview(null);
                    }}
                    style={{
                      padding: "9px 20px",
                      borderRadius: 999,
                      border: "1px solid #7f1d1d",
                      background: "transparent",
                      color: "#fca5a5",
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    ✕ Reject
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Templates Strip below Prompt Box */}
        <section style={{ display: "grid", gap: 16 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              borderBottom: "1px solid #1f1f24",
              paddingBottom: 10,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span
                style={{
                  padding: "2px 7px",
                  borderRadius: 5,
                  background: currentApp.accentColor,
                  color: "#09090b",
                  fontSize: 11,
                  fontWeight: 800,
                }}
              >
                {currentApp.badge}
              </span>
              <strong style={{ fontSize: 14 }}>
                {currentApp.title} templates ({selectedTemplates.length}/10 sélectionnés)
              </strong>
            </div>
            <Link
              href="/apps"
              style={{ fontSize: 12, color: "#a1a1aa", textDecoration: "none", fontWeight: 600 }}
            >
              All apps →
            </Link>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
              gap: 12,
            }}
          >
            {(liveTemplates.length > 0 ? liveTemplates.slice(0, 10) : visibleTemplates).map((tpl) => {
              const liveVideo =
                "previewVideoUrl" in tpl && typeof tpl.previewVideoUrl === "string"
                  ? tpl.previewVideoUrl
                  : undefined;
              const selectedIndex = selectedTemplates.findIndex((item) => item.id === tpl.id);
              const isSelected = selectedIndex >= 0 || initialTemplateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => toggleTemplate(tpl, liveVideo)}
                  style={{
                    position: "relative",
                    overflow: "hidden",
                    textAlign: "left",
                    padding: 16,
                    minHeight: 156,
                    borderRadius: 14,
                    border: isSelected ? "2px solid #6366f1" : "1px solid #27272a",
                    boxShadow: isSelected ? "0 0 0 2px rgba(99,102,241,0.35)" : "none",
                    background: tpl.accentGradient,
                    color: "#fafafa",
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                  }}
                >
                  {liveVideo && (
                    <video
                      src={liveVideo}
                      muted
                      loop
                      playsInline
                      preload="metadata"
                      onMouseEnter={(e) => {
                        void e.currentTarget.play().catch(() => {});
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.pause();
                      }}
                      style={{
                        position: "absolute",
                        inset: 0,
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                        opacity: 0.35,
                      }}
                    />
                  )}
                  <span
                    style={{
                      position: "relative",
                      fontSize: 10,
                      fontWeight: 700,
                      textTransform: "uppercase",
                      letterSpacing: "0.06em",
                      color: "#e4e4e7",
                    }}
                  >
                    {tpl.target} · {tpl.aspectRatio}
                  </span>
                  <div style={{ position: "relative", display: "grid", gap: 4 }}>
                    <strong style={{ fontSize: 15, lineHeight: 1.25 }}>{tpl.title}</strong>
                    <span style={{ fontSize: 12, color: "#d4d4d8", lineHeight: 1.35 }}>
                      {tpl.subtitle}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div style={{ display: "flex", justifyContent: "center", marginTop: 4 }}>
            <Link
              href="/library?tab=templates"
              style={{
                padding: "9px 18px",
                borderRadius: 999,
                background: "linear-gradient(90deg, #38bdf8 0%, #6366f1 100%)",
                color: "#09090b",
                fontSize: 13,
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              Browse all 15 templates →
            </Link>
          </div>

          {workspaceId && userId && (
            <div
              style={{
                marginTop: 12,
                padding: 16,
                borderRadius: 14,
                border: "1px solid #27272a",
                background: "#111115",
                display: "grid",
                gap: 12,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <strong style={{ fontSize: 14 }}>Mes vidéos uploadées ({userVideos.length})</strong>
                <Link href="/library/files" style={{ fontSize: 12, color: "#a1a1aa", textDecoration: "none" }}>
                  Gérer dans Files →
                </Link>
              </div>

              <VideoUploadInput
                workspaceId={workspaceId}
                userId={userId}
                label="+ Uploader ma vidéo (.mp4, .mov, .webm)"
                onUploaded={async (publicUrl) => {
                  const title = `Ma vidéo ${userVideos.length + 1}`;
                  const res = await fetch("/api/library/files", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      workspaceId,
                      userId,
                      title,
                      mediaType: "video",
                      fileUrl: publicUrl,
                    }),
                  });
                  const created = (await res.json()) as {
                    file?: { id: string; title: string; fileUrl: string; mediaType: string };
                  };
                  const item = created.file ?? {
                    id: `local-${Date.now()}`,
                    title,
                    fileUrl: publicUrl,
                    mediaType: "video",
                  };
                  setUserVideos((prev) => [item, ...prev]);
                  setSelectedTemplates((prev) =>
                    prev.length < 10
                      ? [...prev, { id: item.id, title: item.title, videoUrl: item.fileUrl, aspectRatio }]
                      : prev,
                  );
                }}
              />

              {userVideos.length > 0 && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {userVideos.map((vid) => {
                    const isPicked = selectedTemplates.some((t) => t.id === vid.id);
                    return (
                      <button
                        key={vid.id}
                        type="button"
                        onClick={() => {
                          setSelectedTemplates((prev) => {
                            if (prev.some((t) => t.id === vid.id)) {
                              return prev.filter((t) => t.id !== vid.id);
                            }
                            if (prev.length >= 10) {
                              setError("Maximum 10 vidéos sélectionnables.");
                              return prev;
                            }
                            return [...prev, { id: vid.id, title: vid.title, videoUrl: vid.fileUrl, aspectRatio }];
                          });
                        }}
                        style={{
                          padding: "7px 12px",
                          borderRadius: 999,
                          border: isPicked ? "1.5px solid #6366f1" : "1px solid #27272a",
                          background: isPicked ? "#312e81" : "#18181b",
                          color: "#fafafa",
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        {isPicked ? "✓ " : "🎬 "}
                        {vid.title}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

const selectStyle: React.CSSProperties = {
  padding: "7px 10px",
  borderRadius: 8,
  border: "1px solid #2e2e38",
  background: "#121216",
  color: "#fafafa",
  fontSize: 12,
};

export default function DashboardPage() {
  return (
    <Suspense fallback={<div style={{ padding: 48, color: "#a1a1aa" }}>Loading studio...</div>}>
      <PromptHubContent />
    </Suspense>
  );
}
