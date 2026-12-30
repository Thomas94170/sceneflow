"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ConsentVerificationBox, type VerifiedConsentAudit } from "@/components/ConsentVerificationBox";
import { FunnelStepper } from "@/components/FunnelStepper";
import { MediaDropzone } from "@/components/MediaDropzone";
import { WorkspaceSelector, type SelectedWorkspace } from "@/components/WorkspaceSelector";
import { readFunnelProgress, saveFunnelProgress, type FunnelProgress } from "@/lib/funnel-state";
import { canUseAvatarInEditor, type VoiceToneDirective } from "@/lib/avatar-approval";
import { AVATAR_BG_PRESETS } from "@/lib/avatar-bg-presets";

interface CharacterItem {
  id: string;
  name: string;
  avatarType?: "video_twin" | "synthetic_photo";
  baseImageUrl: string;
  referenceVideoUrl?: string | null;
  extractedVoiceRefUrl?: string | null;
  consentTranscript?: string | null;
  pulidEmbeddingRef: string | null;
  consentStatus?: "pending" | "verified" | "rejected";
  consentType?: "video_declaration" | "signed_document" | null;
  voiceProviderConfig: {
    providerId?: string;
    language?: string;
    previewAudioUrl?: string;
    extractedFromVideo?: boolean;
    generatedAvatarUrl?: string;
    previewAudioByLang?: Record<string, string>;
    generatedAvatarsByLang?: Record<string, string>;
  };
}

const APPEARANCE_PRESETS = [
  {
    label: "Studio Presenter",
    prompt: "confident studio news presenter, warm cinematic key light, navy blazer, sharp 85mm portrait, clean neutral backdrop",
  },
  {
    label: "Tech Founder",
    prompt: "modern tech founder in minimalist dark studio, soft rim light, casual black crewneck, natural expression, 4k portrait",
  },
  {
    label: "Podcast Host",
    prompt: "friendly podcast creator in acoustic studio, warm tungsten background glow, smart casual shirt, crisp eye contact",
  },
];

const MAX_CALIBRATION_BYTES = 150 * 1024 * 1024;
const MIN_CALIBRATION_SEC = 20;
const MAX_CALIBRATION_SEC = 90;

export default function LibraryCharactersPage() {
  const router = useRouter();
  const [selected, setSelected] = useState<SelectedWorkspace | null>(null);
  const [funnelProgress, setFunnelProgress] = useState<FunnelProgress | null>(null);
  const [characters, setCharacters] = useState<CharacterItem[]>([]);
  const [mode, setMode] = useState<"video_twin" | "synthetic" | "real">("video_twin");
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [language, setLanguage] = useState("fr");
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  // Video Twin calibration state
  const [captureMethod, setCaptureMethod] = useState<"webcam" | "upload">("webcam");
  const [referenceVideoUrl, setReferenceVideoUrl] = useState("");
  const [calibrationDurationSec, setCalibrationDurationSec] = useState<number | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);
  const [uploadingCalibration, setUploadingCalibration] = useState(false);
  const [previewScript, setPreviewScript] = useState("");
  const [voiceTone, setVoiceTone] = useState<VoiceToneDirective>("natural");
  const [bgColor, setBgColor] = useState("");
  const [frameSec, setFrameSec] = useState(1);
  const [brandPrimaryColor, setBrandPrimaryColor] = useState("#6366f1");
  const [savedBackgrounds, setSavedBackgrounds] = useState<
    Array<{ id: string; title: string; previewUrl: string }>
  >([]);
  const [cardBusyId, setCardBusyId] = useState<string | null>(null);
  const [cardApprovals, setCardApprovals] = useState<
    Record<string, { voiceApproved: boolean; avatarApproved: boolean }>
  >({});

  // Webcam MediaRecorder state
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const webcamVideoRef = useRef<HTMLVideoElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Legacy real photo+voice fallback
  const [realPhotoUrl, setRealPhotoUrl] = useState("");
  const [realVoiceRefUrl, setRealVoiceRefUrl] = useState("");
  const [consentAudit, setConsentAudit] = useState<VerifiedConsentAudit | null>(null);

  const planTier = selected?.planTier ?? "starter";
  const isVideoTwinUnlocked = planTier === "growth" || planTier === "agency";

  const consentPhrase = `Je soussigné(e) ${name.trim() || "[Votre Nom]"}, autorise SceneFlow à créer mon jumeau vidéo et vocal.`;

  useEffect(() => {
    if (!selected) {
      setCharacters([]);
      setFunnelProgress(null);
      return;
    }
    setFunnelProgress(readFunnelProgress(selected.workspaceId));
    const params = new URLSearchParams({
      workspaceId: selected.workspaceId,
      userId: selected.userId,
    });
    fetch(`/api/library/characters?${params.toString()}`)
      .then((r) => r.json())
      .then((data: { characters?: CharacterItem[] }) => {
        setCharacters(data.characters ?? []);
      })
      .catch(() => {
        setCharacters([]);
      });

    fetch(`/api/workspaces/brand?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { brandKit?: { primaryColor?: string } } | null) => {
        if (d?.brandKit?.primaryColor) setBrandPrimaryColor(d.brandKit.primaryColor);
      })
      .catch(() => {});

    fetch(`/api/library/saved-media?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((s: { items?: Array<{ id: string; title: string; mediaType: string; previewUrl: string }> } | null) => {
        setSavedBackgrounds(
          (s?.items ?? [])
            .filter((item) => item.mediaType === "image")
            .map((item) => ({ id: item.id, title: item.title, previewUrl: item.previewUrl })),
        );
      })
      .catch(() => {});
  }, [selected]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function uploadCalibrationBlob(blob: Blob, fileName: string, durationSec: number) {
    if (!selected) return;
    setUploadingCalibration(true);
    setStatus(null);
    try {
      const presignRes = await fetch("/api/uploads/presign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: selected.workspaceId,
          userId: selected.userId,
          purpose: "avatar_calibration",
          fileName,
          contentType: blob.type || "video/webm",
          fileSizeBytes: blob.size,
          durationSec,
        }),
      });
      const presignData = (await presignRes.json()) as {
        uploadUrl?: string;
        publicUrl?: string;
        error?: string;
      };
      if (!presignRes.ok || !presignData.uploadUrl || !presignData.publicUrl) {
        setStatus({ type: "error", text: presignData.error ?? "Presign failed" });
        return;
      }

      const putRes = await fetch(presignData.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": blob.type || "video/webm" },
        body: blob,
      });
      if (!putRes.ok) {
        setStatus({ type: "error", text: "Upload failed" });
        return;
      }

      setReferenceVideoUrl(presignData.publicUrl);
      setCalibrationDurationSec(durationSec);
      setStatus({
        type: "ok",
        text: `Calibration video uploaded (${Math.round(durationSec)}s). Voice track ready for extraction.`,
      });
    } catch {
      setStatus({ type: "error", text: "Network error uploading calibration video." });
    } finally {
      setUploadingCalibration(false);
    }
  }

  async function startWebcamRecording() {
    if (!selected || recording) return;
    setStatus(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = stream;
      if (webcamVideoRef.current) {
        webcamVideoRef.current.srcObject = stream;
      }
      chunksRef.current = [];
      const preferredTypes = [
        "video/mp4;codecs=avc1,mp4a.40.2",
        "video/mp4",
        "video/webm;codecs=vp8,opus",
        "video/webm",
      ];
      const supportedType =
        typeof MediaRecorder.isTypeSupported === "function"
          ? preferredTypes.find((t) => MediaRecorder.isTypeSupported(t))
          : undefined;
      const recorder = supportedType
        ? new MediaRecorder(stream, { mimeType: supportedType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      const startedAt = Date.now();
      setElapsedSec(0);
      setRecording(true);

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const durationSec = Math.round((Date.now() - startedAt) / 1000);
        stream.getTracks().forEach((t) => t.stop());
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }
        setRecording(false);
        if (durationSec < MIN_CALIBRATION_SEC) {
          setStatus({
            type: "error",
            text: `Enregistrement trop court (${durationSec}s). Minimum requis : ${MIN_CALIBRATION_SEC}s.`,
          });
          return;
        }
        const actualMime = recorder.mimeType || supportedType || "video/mp4";
        const isMp4 = actualMime.toLowerCase().includes("mp4");
        const blob = new Blob(chunksRef.current, { type: actualMime });
        void uploadCalibrationBlob(
          blob,
          `webcam-twin-${Date.now()}.${isMp4 ? "mp4" : "webm"}`,
          durationSec,
        );
      };

      recorder.start(500);
      timerRef.current = setInterval(() => {
        const sec = Math.floor((Date.now() - startedAt) / 1000);
        setElapsedSec(sec);
        if (sec >= MAX_CALIBRATION_SEC && mediaRecorderRef.current?.state === "recording") {
          mediaRecorderRef.current.stop();
        }
      }, 250);
    } catch {
      setStatus({ type: "error", text: "Impossible d'accéder à la webcam ou au micro." });
    }
  }

  function stopWebcamRecording() {
    if (mediaRecorderRef.current?.state === "recording") {
      mediaRecorderRef.current.stop();
    }
  }

  async function handleFileUpload(file: File) {
    if (!selected) return;
    if (file.size > MAX_CALIBRATION_BYTES) {
      setStatus({ type: "error", text: "Fichier trop lourd (max 150 MB)." });
      return;
    }
    const probeUrl = URL.createObjectURL(file);
    const probe = document.createElement("video");
    probe.preload = "metadata";
    probe.onloadedmetadata = () => {
      const dur = Math.round(probe.duration);
      URL.revokeObjectURL(probeUrl);
      if (!Number.isFinite(dur) || dur < MIN_CALIBRATION_SEC || dur > MAX_CALIBRATION_SEC) {
        setStatus({
          type: "error",
          text: `La vidéo doit durer entre ${MIN_CALIBRATION_SEC}s et ${MAX_CALIBRATION_SEC}s (détecté : ${dur}s).`,
        });
        return;
      }
      void uploadCalibrationBlob(file, file.name, dur);
    };
    probe.onerror = () => {
      URL.revokeObjectURL(probeUrl);
      setStatus({ type: "error", text: "Impossible de lire la durée de la vidéo." });
    };
    probe.src = probeUrl;
  }

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || loading) {
      if (!selected) setStatus({ type: "error", text: "Sélectionne ou crée un workspace avant de générer." });
      return;
    }
    if (mode === "video_twin") {
      if (!isVideoTwinUnlocked) {
        setStatus({
          type: "error",
          text: "Video Avatar Twin requiert un abonnement Growth ou Agency.",
        });
        return;
      }
      if (!referenceVideoUrl) {
        setStatus({
          type: "error",
          text: "Enregistrez ou uploadez votre vidéo de calibration (20s–90s) d'abord.",
        });
        return;
      }
      if (!consentChecked) {
        setStatus({
          type: "error",
          text: "Veuillez confirmer le consentement vocal et vidéo avant création.",
        });
        return;
      }
    }
    if (mode === "real" && !consentAudit) {
      setStatus({ type: "error", text: "Please complete and verify Consent Verification before creating a real avatar." });
      return;
    }
    setStatus(null);
    setLoading(true);
    try {
      const payload =
        mode === "video_twin"
          ? {
              workspaceId: selected.workspaceId,
              userId: selected.userId,
              idempotencyKey: typeof crypto !== "undefined" ? crypto.randomUUID() : `${Date.now()}`,
              name,
              language,
              avatarType: "video_twin",
              referenceVideoUrl,
              extractedVoiceRefUrl: referenceVideoUrl,
              consentTranscript: consentPhrase,
              calibrationDurationSec: calibrationDurationSec ?? undefined,
              consentType: "video_declaration",
              consentStatus: "verified",
              previewScript: previewScript.trim() || undefined,
              voiceTone,
              bgColor: bgColor.startsWith("#") ? bgColor : undefined,
              bgImageUrl: bgColor.startsWith("http") ? bgColor : undefined,
              frameSec,
            }
          : mode === "real"
            ? {
                workspaceId: selected.workspaceId,
                userId: selected.userId,
                idempotencyKey: typeof crypto !== "undefined" ? crypto.randomUUID() : `${Date.now()}`,
                name,
                prompt: prompt.trim() || "Verified real photo and voice likeness",
                language,
                isRealLikeness: true,
                realPhotoUrl: realPhotoUrl.trim(),
                realVoiceRefUrl: realVoiceRefUrl.trim() || undefined,
                consentVerificationUrl: consentAudit!.consentVerificationUrl,
                consentType: consentAudit!.consentType,
                consentStatus: consentAudit!.consentStatus,
                consentDeclaredName: consentAudit!.consentDeclaredName,
                consentExtractedText: consentAudit!.consentExtractedText,
                consentVerifiedAt: consentAudit!.consentVerifiedAt,
                consentChallengeId: consentAudit!.consentChallengeId ?? undefined,
              }
            : {
                workspaceId: selected.workspaceId,
                userId: selected.userId,
                idempotencyKey: typeof crypto !== "undefined" ? crypto.randomUUID() : `${Date.now()}`,
                name,
                prompt,
                language,
              };

      const res = await fetch("/api/library/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        character?: CharacterItem;
        avatarWarning?: string;
        error?: string;
      };
      if (!res.ok || !data.character) {
        setStatus({ type: "error", text: data.error ?? "Failed to create character" });
        return;
      }
      setCharacters((prev) => [data.character!, ...prev]);
      setCardApprovals((prev) => ({
        ...prev,
        [data.character!.id]: { voiceApproved: false, avatarApproved: false },
      }));
      if (selected) {
        const next = saveFunnelProgress(selected.workspaceId, {
          avatarCharacterId: data.character.id,
          avatarVoiceId: data.character.voiceProviderConfig?.providerId,
          avatarValidated: true,
        });
        setFunnelProgress(next);
      }
      setName("");
      setPrompt("");
      setReferenceVideoUrl("");
      setCalibrationDurationSec(null);
      setConsentChecked(false);
      setRealPhotoUrl("");
      setRealVoiceRefUrl("");
      setConsentAudit(null);
      setStatus({
        type: data.avatarWarning ? "error" : "ok",
        text: data.avatarWarning
          ? `Voix clonée créée, mais ${data.avatarWarning}`
          : mode === "video_twin"
            ? "Animated Video Twin créé (avatar généré + voix clonée)."
            : mode === "real"
              ? "Verified Photo + Voice Avatar saved."
              : "Character Pack generated (Flux+PuLID + Voice).",
      });
    } catch {
      setStatus({ type: "error", text: "Network error while generating character." });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", padding: 32 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 28 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>Library — Animated Video Twins &amp; Personas</h1>
          <p style={{ fontSize: 14, color: "#a1a1aa" }}>
            Calibrez votre jumeau vidéo animé (Argil-style · Growth/Agency) ou générez un persona synthétique (Flux.1 + PuLID).
          </p>
        </div>
        <Link href="/dashboard" style={{ color: "#a1a1aa", fontSize: 14, textDecoration: "none" }}>
          ← Back to Studio
        </Link>
      </header>

      <FunnelStepper
        currentStep="avatar"
        workspaceId={selected?.workspaceId}
        progressOverride={funnelProgress ?? undefined}
      />

      {selected && funnelProgress && !funnelProgress.baseVideoApproved && (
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
            marginBottom: 16,
          }}
        >
          <span style={{ fontSize: 13, color: "#e0e7ff" }}>
            🔒 <strong>Étape 3 requise :</strong> générez et validez d&apos;abord votre vidéo de base avant de passer à l&apos;Éditeur.
          </span>
          <Link
            href="/dashboard"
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
            Créer la vidéo de base →
          </Link>
        </div>
      )}

      <WorkspaceSelector onSelect={setSelected} />

      <form
        onSubmit={onCreate}
        style={{
          maxWidth: 640,
          background: "#111115",
          border: "1px solid #27272a",
          borderRadius: 12,
          padding: 24,
          marginBottom: 28,
          display: "grid",
          gap: 14,
        }}
      >
        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            data-testid="char-mode-video-twin"
            onClick={() => setMode("video_twin")}
            style={{
              flex: 1,
              padding: "9px 12px",
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 600,
              border: mode === "video_twin" ? "1.5px solid #6366f1" : "1px solid #27272a",
              background: mode === "video_twin" ? "#1e1b4b" : "#18181b",
              color: "#fafafa",
              cursor: "pointer",
            }}
          >
            🎬 Video Twin (Argil-style · Pro)
          </button>
          <button
            type="button"
            data-testid="char-mode-synthetic"
            onClick={() => setMode("synthetic")}
            style={{
              flex: 1,
              padding: "9px 12px",
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 600,
              border: mode === "synthetic" ? "1.5px solid #6366f1" : "1px solid #27272a",
              background: mode === "synthetic" ? "#1e1b4b" : "#18181b",
              color: "#fafafa",
              cursor: "pointer",
            }}
          >
            Synthetic Persona (Flux+PuLID)
          </button>
          <button
            type="button"
            data-testid="char-mode-real"
            onClick={() => setMode("real")}
            style={{
              flex: 1,
              padding: "9px 12px",
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 600,
              border: mode === "real" ? "1.5px solid #6366f1" : "1px solid #27272a",
              background: mode === "real" ? "#1e1b4b" : "#18181b",
              color: "#fafafa",
              cursor: "pointer",
            }}
          >
            Photo + Audio
          </button>
        </div>

        <input
          placeholder="Nom de l'avatar (ex. Thomas — Founder Twin)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
        />

        {mode === "video_twin" ? (
          <>
            {!isVideoTwinUnlocked && (
              <div
                data-testid="video-twin-upgrade-banner"
                style={{
                  padding: 14,
                  borderRadius: 10,
                  border: "1px solid #f59e0b",
                  background: "rgba(245, 158, 11, 0.1)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  flexWrap: "wrap",
                }}
              >
                <div style={{ fontSize: 13, color: "#fde68a" }}>
                  <strong>Plan {planTier}</strong> : Le jumeau vidéo animé (Argil-style) est réservé aux plans{" "}
                  <strong>Growth ($79/mo)</strong> et <strong>Agency ($199/mo)</strong>.
                </div>
                <Link
                  href="/settings/billing"
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    padding: "7px 12px",
                    borderRadius: 8,
                    background: "#f59e0b",
                    color: "#09090b",
                    textDecoration: "none",
                  }}
                >
                  Upgrade Plan →
                </Link>
              </div>
            )}

            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                onClick={() => setCaptureMethod("webcam")}
                style={{
                  flex: 1,
                  padding: "7px 10px",
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 600,
                  border: captureMethod === "webcam" ? "1px solid #818cf8" : "1px solid #27272a",
                  background: captureMethod === "webcam" ? "#1e1b4b" : "#18181b",
                  color: "#fafafa",
                  cursor: "pointer",
                }}
              >
                📹 Filmer via Webcam (20s–90s)
              </button>
              <button
                type="button"
                onClick={() => setCaptureMethod("upload")}
                style={{
                  flex: 1,
                  padding: "7px 10px",
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 600,
                  border: captureMethod === "upload" ? "1px solid #818cf8" : "1px solid #27272a",
                  background: captureMethod === "upload" ? "#1e1b4b" : "#18181b",
                  color: "#fafafa",
                  cursor: "pointer",
                }}
              >
                ⬆️ Uploader une vidéo (.mp4/.mov/.webm)
              </button>
            </div>

            {captureMethod === "webcam" ? (
              <div style={{ display: "grid", gap: 10, padding: 14, borderRadius: 10, border: "1px solid #27272a", background: "#09090b" }}>
                <div style={{ fontSize: 12, color: "#a5b4fc", lineHeight: 1.5 }}>
                  <strong>Téléprompteur guidé (2 étapes) :</strong>
                  <br />
                  1. Lisez à voix haute : <em>&laquo; {consentPhrase} &raquo;</em>
                  <br />
                  2. Parlez ensuite naturellement face caméra pendant <strong>au moins 30 secondes</strong> (total 20s–90s) pour calibrer votre voix et vos expressions.
                </div>
                <video
                  ref={webcamVideoRef}
                  autoPlay
                  muted
                  playsInline
                  style={{ width: "100%", maxHeight: 240, borderRadius: 8, background: "#18181b", objectFit: "cover" }}
                />
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                  <span style={{ fontSize: 13, fontFamily: "monospace", color: elapsedSec >= MIN_CALIBRATION_SEC ? "#34d399" : "#fbbf24" }}>
                    {String(Math.floor(elapsedSec / 60)).padStart(2, "0")}:{String(elapsedSec % 60).padStart(2, "0")} / 01:30
                    {recording && elapsedSec < MIN_CALIBRATION_SEC ? ` (min ${MIN_CALIBRATION_SEC}s)` : ""}
                  </span>
                  {!recording ? (
                    <button
                      type="button"
                      disabled={!isVideoTwinUnlocked || uploadingCalibration}
                      onClick={startWebcamRecording}
                      style={{
                        padding: "8px 14px",
                        borderRadius: 8,
                        border: "none",
                        background: isVideoTwinUnlocked ? "#dc2626" : "#3f3f46",
                        color: "#ffffff",
                        fontWeight: 600,
                        fontSize: 13,
                        cursor: isVideoTwinUnlocked ? "pointer" : "not-allowed",
                      }}
                    >
                      ● Démarrer l&apos;enregistrement
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={stopWebcamRecording}
                      style={{
                        padding: "8px 14px",
                        borderRadius: 8,
                        border: "none",
                        background: "#fafafa",
                        color: "#09090b",
                        fontWeight: 700,
                        fontSize: 13,
                        cursor: "pointer",
                      }}
                    >
                      ■ Arrêter et uploader
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div style={{ display: "grid", gap: 8, padding: 14, borderRadius: 10, border: "1px solid #27272a", background: "#09090b" }}>
                <label style={{ fontSize: 12, color: "#d4d4d8" }}>
                  Vidéo de calibration (.mp4, .mov, .webm · 20s–90s · max 150 MB)
                </label>
                <input
                  type="file"
                  accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm"
                  disabled={!isVideoTwinUnlocked || uploadingCalibration}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleFileUpload(file);
                  }}
                  style={{ fontSize: 13, color: "#a1a1aa" }}
                />
              </div>
            )}

            {characters.some((ch) => ch.avatarType === "video_twin" && ch.referenceVideoUrl) && (
              <div style={{ display: "grid", gap: 6, padding: 10, borderRadius: 8, border: "1px solid #27272a", background: "#09090b" }}>
                <label style={{ fontSize: 11, color: "#a1a1aa" }}>
                  Ou réutiliser la vidéo d&apos;un avatar existant (sans re-filmer) :
                </label>
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const chosen = characters.find((ch) => ch.id === e.target.value);
                    if (chosen?.referenceVideoUrl) {
                      setReferenceVideoUrl(chosen.referenceVideoUrl);
                      setCalibrationDurationSec(30);
                      setConsentChecked(true);
                      setStatus({
                        type: "ok",
                        text: `Vidéo de calibration de "${chosen.name}" réutilisée !`,
                      });
                    }
                  }}
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    border: "1px solid #3f3f46",
                    background: "#18181b",
                    color: "#fafafa",
                    fontSize: 12,
                  }}
                >
                  <option value="">-- Choisir un avatar existant --</option>
                  {characters
                    .filter((ch) => ch.avatarType === "video_twin" && ch.referenceVideoUrl)
                    .map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {ch.name}
                      </option>
                    ))}
                </select>
              </div>
            )}

            {referenceVideoUrl && (
              <div style={{ display: "flex", alignItems: "center", gap: 12, padding: 10, borderRadius: 8, background: "#064e3b", color: "#a7f3d0", fontSize: 12 }}>
                <video
                  src={referenceVideoUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
                  style={{ width: 56, height: 56, borderRadius: 8, objectFit: "cover" }}
                />
                <div>
                  <strong>Vidéo calibrée prête</strong> ({calibrationDurationSec ?? "?"}s) · Extraction vocale automatique activée.
                </div>
              </div>
            )}

            <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 12, color: "#d4d4d8", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                style={{ marginTop: 2 }}
              />
              <span>
                Je confirme avoir prononcé la phrase de consentement dans ma vidéo et j&apos;autorise SceneFlow à animer ce jumeau vidéo et cloner ma voix.
              </span>
            </label>

            <div style={{ display: "grid", gap: 8, paddingTop: 8, borderTop: "1px solid #27272a" }}>
              <input
                value={previewScript}
                onChange={(e) => setPreviewScript(e.target.value)}
                placeholder="Phrase de test pour l'avatar & la voix (optionnel)"
                style={{
                  padding: 9,
                  borderRadius: 8,
                  border: "1px solid #3f3f46",
                  background: "#09090b",
                  color: "#fafafa",
                  fontSize: 12,
                }}
              />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                <select
                  value={voiceTone}
                  onChange={(e) => setVoiceTone(e.target.value as VoiceToneDirective)}
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    border: "1px solid #3f3f46",
                    background: "#09090b",
                    color: "#fafafa",
                    fontSize: 12,
                  }}
                >
                  <option value="natural">Voix : Naturelle</option>
                  <option value="calm">Voix : Posée</option>
                  <option value="energetic">Voix : Énergique</option>
                </select>
                <select
                  value={bgColor}
                  onChange={(e) => setBgColor(e.target.value)}
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    border: "1px solid #3f3f46",
                    background: "#09090b",
                    color: "#fafafa",
                    fontSize: 12,
                  }}
                >
                  <option value="">Fond : Original</option>
                  <option value="#ffffff">Fond : Blanc studio</option>
                  <option value="#0c0c10">Fond : Sombre studio</option>
                  <option value={brandPrimaryColor}>Fond : Brand Kit ({brandPrimaryColor})</option>
                  {AVATAR_BG_PRESETS.map((cat) => (
                    <option key={cat.id} value={cat.fallbackImages[0].url}>
                      Décor : {cat.label}
                    </option>
                  ))}
                  {savedBackgrounds.map((bg) => (
                    <option key={bg.id} value={bg.previewUrl}>
                      Sauvegardé : {bg.title}
                    </option>
                  ))}
                </select>
                <select
                  value={String(frameSec)}
                  onChange={(e) => setFrameSec(Number(e.target.value))}
                  style={{
                    padding: 8,
                    borderRadius: 8,
                    border: "1px solid #3f3f46",
                    background: "#09090b",
                    color: "#fafafa",
                    fontSize: 12,
                  }}
                >
                  <option value="1">Capture buste : 1s</option>
                  <option value="3">Capture buste : 3s</option>
                  <option value="5">Capture buste : 5s</option>
                </select>
              </div>
            </div>
          </>
        ) : mode === "synthetic" ? (
          <>
            <input
              placeholder="Appearance prompt (e.g. studio news presenter, warm lighting)"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              required
              style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
            />
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {APPEARANCE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setPrompt(preset.prompt)}
                  style={{
                    fontSize: 12,
                    padding: "4px 10px",
                    borderRadius: 999,
                    border: "1px solid #3f3f46",
                    background: "#18181b",
                    color: "#d4d4d8",
                    cursor: "pointer",
                  }}
                >
                  + {preset.label}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <MediaDropzone
              workspaceId={selected?.workspaceId ?? ""}
              userId={selected?.userId ?? ""}
              purpose="photo"
              accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
              label="Photo Portrait"
              hint=".png, .jpg, .webp"
              value={realPhotoUrl}
              onUploaded={setRealPhotoUrl}
              required
            />
            <MediaDropzone
              workspaceId={selected?.workspaceId ?? ""}
              userId={selected?.userId ?? ""}
              purpose="audio"
              accept=".mp3,.wav,.m4a,.ogg,audio/mpeg,audio/wav,audio/mp4,audio/ogg"
              label="Voice Reference Audio"
              hint=".mp3, .wav, .m4a"
              value={realVoiceRefUrl}
              onUploaded={setRealVoiceRefUrl}
            />
            <ConsentVerificationBox
              workspaceId={selected?.workspaceId ?? ""}
              userId={selected?.userId ?? ""}
              characterName={name}
              language={language}
              onVerified={setConsentAudit}
            />
          </>
        )}

        <select
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
        >
          <option value="fr">French (FR)</option>
          <option value="en">English (EN)</option>
          <option value="zh">Chinese (ZH)</option>
          <option value="es">Spanish (ES)</option>
          <option value="ar">Arabic (AR)</option>
        </select>

        <button
          type="submit"
          disabled={!selected || loading || uploadingCalibration || (mode === "video_twin" && !isVideoTwinUnlocked)}
          style={{
            background:
              selected && !loading && !uploadingCalibration && (mode !== "video_twin" || isVideoTwinUnlocked)
                ? "#6366f1"
                : "#3f3f46",
            color: "#ffffff",
            padding: "11px 16px",
            borderRadius: 8,
            fontWeight: 600,
            border: "none",
            cursor:
              selected && !loading && !uploadingCalibration && (mode !== "video_twin" || isVideoTwinUnlocked)
                ? "pointer"
                : "not-allowed",
          }}
        >
          {loading
            ? "Création en cours..."
            : mode === "video_twin"
              ? "Créer mon Animated Video Twin"
              : "Generate Character Pack"}
        </button>

        {status && (
          <p style={{ fontSize: 13, color: status.type === "ok" ? "#10b981" : "#f43f5e" }}>{status.text}</p>
        )}
      </form>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))",
          gap: 16,
          maxWidth: 1080,
        }}
      >
        {characters.length === 0 && (
          <div
            style={{
              gridColumn: "1 / -1",
              padding: 32,
              borderRadius: 14,
              border: "1px dashed #27272a",
              textAlign: "center",
              color: "#71717a",
              fontSize: 13,
            }}
          >
            No avatars yet in your Library. Create your first avatar above.
          </div>
        )}
        {characters.map((c) => {
          const langLabel = (c.voiceProviderConfig?.language ?? "en").toUpperCase();
          const subtitle =
            c.avatarType === "video_twin"
              ? `${langLabel} Video Twin · Cloned voice`
              : `${langLabel} Presenter · Custom likeness`;
          return (
            <article
              key={c.id}
              style={{
                borderRadius: 16,
                border: "1px solid #27272a",
                background: "#111115",
                overflow: "hidden",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
              }}
            >
              <div style={{ position: "relative", aspectRatio: "9 / 12", background: "#18181b" }}>
                {c.avatarType === "video_twin" && c.voiceProviderConfig?.generatedAvatarUrl ? (
                  <video
                    src={c.voiceProviderConfig.generatedAvatarUrl}
                    controls
                    autoPlay
                    loop
                    playsInline
                    preload="metadata"
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      display: "block",
                    }}
                  />
                ) : (
                  <img
                    src={c.baseImageUrl}
                    alt={c.name}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      display: "block",
                    }}
                  />
                )}
                {c.avatarType === "video_twin" && (
                  <span
                    style={{
                      position: "absolute",
                      top: 10,
                      right: 10,
                      fontSize: 10,
                      padding: "3px 8px",
                      borderRadius: 999,
                      background: c.voiceProviderConfig?.generatedAvatarUrl
                        ? "rgba(6, 78, 59, 0.9)"
                        : "rgba(24, 24, 27, 0.85)",
                      color: c.voiceProviderConfig?.generatedAvatarUrl ? "#34d399" : "#e4e4e7",
                      fontWeight: 700,
                    }}
                  >
                    {c.voiceProviderConfig?.generatedAvatarUrl ? "✨ HeyGen IA" : "🖼 Portrait (0 crédit HeyGen)"}
                  </span>
                )}
                {c.consentStatus !== "verified" && (
                  <span
                    style={{
                      position: "absolute",
                      top: 10,
                      left: 10,
                      fontSize: 10,
                      padding: "3px 8px",
                      borderRadius: 999,
                      background: "rgba(120, 53, 15, 0.9)",
                      color: "#fde68a",
                      fontWeight: 700,
                    }}
                  >
                    Pending verification
                  </span>
                )}
              </div>

              <div style={{ padding: 14, display: "grid", gap: 10 }}>
                <div style={{ display: "grid", gap: 3 }}>
                  <strong style={{ fontSize: 15, color: "#fafafa" }}>{c.name}</strong>
                  <span
                    style={{
                      fontSize: 12,
                      color: "#a1a1aa",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {subtitle}
                  </span>
                  {c.avatarType === "video_twin" && (
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
                      {Object.keys({
                        ...(c.voiceProviderConfig?.previewAudioByLang ?? {}),
                        ...(c.voiceProviderConfig?.generatedAvatarsByLang ?? {}),
                      }).map((lng) => {
                        const hasVid = Boolean(c.voiceProviderConfig?.generatedAvatarsByLang?.[lng]);
                        const isActive = (c.voiceProviderConfig?.language ?? "en") === lng;
                        return (
                          <button
                            key={lng}
                            type="button"
                            disabled={cardBusyId === c.id}
                            onClick={async () => {
                              if (!selected) return;
                              setCardBusyId(c.id);
                              try {
                                const res = await fetch(
                                  `/api/library/characters/${encodeURIComponent(c.id)}/preview`,
                                  {
                                    method: "POST",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({
                                      workspaceId: selected.workspaceId,
                                      userId: selected.userId,
                                      action: "voice",
                                      language: lng,
                                    }),
                                  },
                                );
                                const d = (await res.json()) as { character?: CharacterItem };
                                if (res.ok && d.character) {
                                  setCharacters((prev) =>
                                    prev.map((item) => (item.id === c.id ? d.character! : item)),
                                  );
                                }
                              } finally {
                                setCardBusyId(null);
                              }
                            }}
                            style={{
                              padding: "2px 7px",
                              borderRadius: 999,
                              border: isActive ? "1px solid #6366f1" : "1px solid #27272a",
                              background: isActive ? "#312e81" : "#18181b",
                              color: hasVid ? "#34d399" : "#d4d4d8",
                              fontSize: 10,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                            title={hasVid ? "Vidéo HeyGen + voix en cache (0 crédit)" : "Voix en cache"}
                          >
                            {lng.toUpperCase()} {hasVid ? "🎬" : "🔊"}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {(c.voiceProviderConfig?.previewAudioUrl || c.extractedVoiceRefUrl) &&
                  !(c.voiceProviderConfig?.previewAudioUrl ?? "").includes("sceneflow.local") && (
                    <div style={{ display: "grid", gap: 4 }}>
                      <span style={{ fontSize: 11, color: "#a1a1aa" }}>
                        🔊 Écouter la voix clonée
                      </span>
                      <audio
                        controls
                        preload="none"
                        src={
                          c.voiceProviderConfig?.previewAudioUrl &&
                          !c.voiceProviderConfig.previewAudioUrl.includes("sceneflow.local")
                            ? c.voiceProviderConfig.previewAudioUrl
                            : (c.extractedVoiceRefUrl ?? undefined)
                        }
                        style={{ width: "100%", height: 32 }}
                      />
                    </div>
                  )}

                {c.avatarType === "video_twin" && (
                  <div style={{ display: "grid", gap: 6, padding: "8px 0", borderTop: "1px solid #27272a" }}>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                      <select
                        aria-label="Fond de l'avatar"
                        disabled={cardBusyId === c.id}
                        defaultValue=""
                        onChange={async (e) => {
                          if (!selected) return;
                          const nextBg = e.target.value;
                          setCardBusyId(c.id);
                          setStatus(null);
                          try {
                            const res = await fetch(
                              `/api/library/characters/${encodeURIComponent(c.id)}/preview`,
                              {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({
                                  workspaceId: selected.workspaceId,
                                  userId: selected.userId,
                                  action: "portrait",
                                  bgColor: nextBg.startsWith("#") ? nextBg : undefined,
                                  bgImageUrl: nextBg.startsWith("http") ? nextBg : undefined,
                                  frameSec,
                                }),
                              },
                            );
                            const d = (await res.json()) as { character?: CharacterItem; error?: string };
                            if (res.ok && d.character) {
                              setCharacters((prev) =>
                                prev.map((item) => (item.id === c.id ? d.character! : item)),
                              );
                              setStatus({ type: "ok", text: "Fond du portrait mis à jour (0 crédit HeyGen)." });
                            } else {
                              setStatus({ type: "error", text: d.error ?? "Échec mise à jour fond." });
                            }
                          } finally {
                            setCardBusyId(null);
                          }
                        }}
                        style={{
                          padding: 6,
                          borderRadius: 6,
                          border: "1px solid #27272a",
                          background: "#09090b",
                          color: "#e4e4e7",
                          fontSize: 11,
                        }}
                      >
                        <option value="">Fond : Original</option>
                        <option value="#ffffff">Fond : Blanc</option>
                        <option value="#0c0c10">Fond : Sombre</option>
                        <option value={brandPrimaryColor}>Fond : Brand Kit</option>
                        {AVATAR_BG_PRESETS.map((cat) => (
                          <option key={cat.id} value={cat.fallbackImages[0].url}>
                            Décor : {cat.label}
                          </option>
                        ))}
                        {savedBackgrounds.map((bg) => (
                          <option key={bg.id} value={bg.previewUrl}>
                            Sauvegardé : {bg.title}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="Langue de la voix"
                        disabled={cardBusyId === c.id}
                        value={c.voiceProviderConfig?.language ?? "en"}
                        onChange={async (e) => {
                          if (!selected) return;
                          const nextLang = e.target.value;
                          setCardBusyId(c.id);
                          setStatus(null);
                          try {
                            const res = await fetch(
                              `/api/library/characters/${encodeURIComponent(c.id)}/preview`,
                              {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({
                                  workspaceId: selected.workspaceId,
                                  userId: selected.userId,
                                  action: "voice",
                                  language: nextLang,
                                  voiceTone,
                                  previewScript: previewScript.trim() || undefined,
                                }),
                              },
                            );
                            const d = (await res.json()) as { character?: CharacterItem; error?: string };
                            if (res.ok && d.character) {
                              setCharacters((prev) =>
                                prev.map((item) => (item.id === c.id ? d.character! : item)),
                              );
                              setStatus({ type: "ok", text: `Voix régénérée en ${nextLang.toUpperCase()} (0 crédit HeyGen).` });
                            } else {
                              setStatus({ type: "error", text: d.error ?? "Échec régénération voix." });
                            }
                          } finally {
                            setCardBusyId(null);
                          }
                        }}
                        style={{
                          padding: 6,
                          borderRadius: 6,
                          border: "1px solid #27272a",
                          background: "#09090b",
                          color: "#e4e4e7",
                          fontSize: 11,
                        }}
                      >
                        <option value="fr">Langue : FR</option>
                        <option value="en">Langue : EN</option>
                        <option value="zh">Langue : ZH</option>
                        <option value="es">Langue : ES</option>
                        <option value="ar">Langue : AR</option>
                        <option value="de">Langue : DE</option>
                      </select>
                    </div>

                    <button
                      type="button"
                      disabled={cardBusyId === c.id}
                      onClick={async () => {
                        if (!selected) return;
                        setCardBusyId(c.id);
                        setStatus(null);
                        try {
                          const res = await fetch(
                            `/api/library/characters/${encodeURIComponent(c.id)}/preview`,
                            {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                workspaceId: selected.workspaceId,
                                userId: selected.userId,
                                action: "heygen_video",
                              }),
                            },
                          );
                          const d = (await res.json()) as { character?: CharacterItem; error?: string };
                          if (res.ok && d.character) {
                            setCharacters((prev) =>
                              prev.map((item) => (item.id === c.id ? d.character! : item)),
                            );
                            setStatus({ type: "ok", text: "Vidéo Avatar HeyGen générée !" });
                          } else {
                            setStatus({ type: "error", text: d.error ?? "Échec génération HeyGen." });
                          }
                        } finally {
                          setCardBusyId(null);
                        }
                      }}
                      style={{
                        padding: "7px 10px",
                        borderRadius: 8,
                        border: "1px solid #6366f1",
                        background: cardBusyId === c.id ? "#27272a" : "#1e1b4b",
                        color: "#e0e7ff",
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: cardBusyId === c.id ? "not-allowed" : "pointer",
                      }}
                    >
                      {cardBusyId === c.id
                        ? "Traitement en cours..."
                        : c.voiceProviderConfig?.generatedAvatarUrl
                          ? "↻ Régénérer la vidéo Avatar (HeyGen)"
                          : "✨ Générer la vidéo Avatar (HeyGen)"}
                    </button>
                  </div>
                )}

                {c.avatarType === "video_twin" && (
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      onClick={() =>
                        setCardApprovals((prev) => {
                          const cur = prev[c.id] ?? { voiceApproved: false, avatarApproved: false };
                          return { ...prev, [c.id]: { ...cur, voiceApproved: !cur.voiceApproved } };
                        })
                      }
                      style={{
                        flex: 1,
                        padding: "6px 8px",
                        borderRadius: 8,
                        border: "1px solid #27272a",
                        background: cardApprovals[c.id]?.voiceApproved ? "#064e3b" : "#18181b",
                        color: cardApprovals[c.id]?.voiceApproved ? "#34d399" : "#d4d4d8",
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      {cardApprovals[c.id]?.voiceApproved ? "✓ Voix OK" : "Valider voix"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setCardApprovals((prev) => {
                          const cur = prev[c.id] ?? { voiceApproved: false, avatarApproved: false };
                          return { ...prev, [c.id]: { ...cur, avatarApproved: !cur.avatarApproved } };
                        })
                      }
                      style={{
                        flex: 1,
                        padding: "6px 8px",
                        borderRadius: 8,
                        border: "1px solid #27272a",
                        background: cardApprovals[c.id]?.avatarApproved ? "#064e3b" : "#18181b",
                        color: cardApprovals[c.id]?.avatarApproved ? "#34d399" : "#d4d4d8",
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      {cardApprovals[c.id]?.avatarApproved ? "✓ Avatar OK" : "Valider avatar"}
                    </button>
                  </div>
                )}

                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    disabled={
                      c.avatarType === "video_twin" &&
                      Boolean(cardApprovals[c.id]) &&
                      !canUseAvatarInEditor(cardApprovals[c.id])
                    }
                    onClick={() => {
                      if (!selected) return;
                      const next = saveFunnelProgress(selected.workspaceId, {
                        avatarCharacterId: c.id,
                        avatarVoiceId: c.voiceProviderConfig?.providerId,
                        avatarValidated: true,
                      });
                      setFunnelProgress(next);
                      if (next.baseVideoApproved && next.baseVideoProjectId) {
                        router.push(`/projects/${encodeURIComponent(next.baseVideoProjectId)}/edit`);
                      } else {
                        router.push("/dashboard");
                      }
                    }}
                    style={{
                      flex: 1,
                      textAlign: "center",
                      fontSize: 12,
                      padding: "8px 12px",
                      borderRadius: 999,
                      border: "none",
                      background:
                        funnelProgress?.baseVideoApproved && funnelProgress?.baseVideoProjectId
                          ? "#10b981"
                          : "#fafafa",
                      color: "#09090b",
                      cursor: "pointer",
                      fontWeight: 700,
                    }}
                  >
                    {funnelProgress?.baseVideoApproved && funnelProgress?.baseVideoProjectId
                      ? "Utiliser & Ouvrir l'Éditeur →"
                      : "Use in Video →"}
                  </button>

                  <button
                    type="button"
                    title="Supprimer cet avatar"
                    onClick={async () => {
                      if (!selected) return;
                      setStatus(null);
                      const qs = new URLSearchParams({
                        workspaceId: selected.workspaceId,
                        userId: selected.userId,
                      });
                      const res = await fetch(
                        `/api/library/characters/${encodeURIComponent(c.id)}?${qs.toString()}`,
                        { method: "DELETE" },
                      );
                      if (!res.ok) {
                        const data = (await res.json()) as { error?: string };
                        setStatus({ type: "error", text: data.error ?? "Suppression impossible." });
                        return;
                      }
                      setCharacters((prev) => prev.filter((item) => item.id !== c.id));
                      if (funnelProgress?.avatarCharacterId === c.id) {
                        const next = saveFunnelProgress(selected.workspaceId, {
                          avatarCharacterId: undefined,
                          avatarVoiceId: undefined,
                          avatarValidated: false,
                        });
                        setFunnelProgress(next);
                      }
                      setStatus({ type: "ok", text: `Avatar "${c.name}" supprimé.` });
                    }}
                    style={{
                      padding: "8px 12px",
                      borderRadius: 999,
                      border: "1px solid #7f1d1d",
                      background: "transparent",
                      color: "#fca5a5",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Supprimer
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
