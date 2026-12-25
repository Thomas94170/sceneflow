"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MediaDropzone } from "./MediaDropzone";

export interface VerifiedConsentAudit {
  consentVerificationUrl: string;
  consentType: "video_declaration" | "signed_document";
  consentStatus: "verified";
  consentDeclaredName: string;
  consentExtractedText: string;
  consentVerifiedAt: string;
  consentChallengeId: string | null;
}

interface ConsentVerificationBoxProps {
  workspaceId: string;
  userId: string;
  characterName: string;
  language: string;
  onVerified: (audit: VerifiedConsentAudit | null) => void;
}

export function ConsentVerificationBox({
  workspaceId,
  userId,
  characterName,
  language,
  onVerified,
}: ConsentVerificationBoxProps) {
  const [consentType, setConsentType] = useState<"video_declaration" | "signed_document">("video_declaration");
  const [declaredName, setDeclaredName] = useState(characterName);
  const [challenge, setChallenge] = useState<{ challengeId: string; code: string } | null>(null);
  const [consentUrl, setConsentUrl] = useState("");
  const [durationSec, setDurationSec] = useState<number | undefined>(undefined);
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [verifying, setVerifying] = useState(false);
  const [verifyState, setVerifyState] = useState<{ status: "idle" | "verified" | "rejected"; message?: string }>({
    status: "idle",
  });

  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordStartRef = useRef<number>(0);

  useEffect(() => {
    if (characterName && !declaredName) {
      setDeclaredName(characterName);
    }
  }, [characterName, declaredName]);

  const fetchChallenge = useCallback(async () => {
    if (!workspaceId || !userId) return;
    try {
      const res = await fetch("/api/library/characters/consent-challenge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, userId }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { challengeId: string; code: string };
      setChallenge({ challengeId: data.challengeId, code: data.code });
    } catch {
      // Non-blocking: user can retry
    }
  }, [workspaceId, userId]);

  useEffect(() => {
    void fetchChallenge();
  }, [fetchChallenge]);

  useEffect(() => {
    if (recording && videoPreviewRef.current && streamRef.current) {
      videoPreviewRef.current.srcObject = streamRef.current;
      void videoPreviewRef.current.play().catch(() => {});
    }
  }, [recording]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function runVerify(url: string, recordedDuration?: number) {
    if (!workspaceId || !userId) return;
    const effectiveName = (declaredName || characterName).trim();
    if (!effectiveName) {
      setVerifyState({ status: "rejected", message: "Please enter your full legal name first." });
      onVerified(null);
      return;
    }
    setVerifying(true);
    setVerifyState({ status: "idle" });
    try {
      const res = await fetch("/api/library/characters/verify-consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId,
          idempotencyKey: typeof crypto !== "undefined" ? crypto.randomUUID() : `${Date.now()}`,
          declaredName: effectiveName,
          consentType,
          consentVerificationUrl: url,
          challengeId: challenge?.challengeId,
          durationSec: recordedDuration ?? durationSec,
          hasAudio: true,
        }),
      });
      const data = (await res.json()) as {
        verified?: boolean;
        consentStatus?: "verified" | "rejected";
        consentType?: "video_declaration" | "signed_document";
        consentChallengeId?: string | null;
        declaredName?: string;
        extractedText?: string;
        verifiedAt?: string;
        error?: string;
      };

      if (!res.ok || !data.verified) {
        const heard = data.extractedText ? ` (Heard: "${data.extractedText}")` : "";
        setVerifyState({ status: "rejected", message: `${data.error ?? "Consent verification failed"}${heard}` });
        onVerified(null);
        return;
      }

      setVerifyState({ status: "verified", message: "Consent verified & audited." });
      onVerified({
        consentVerificationUrl: url,
        consentType: data.consentType ?? consentType,
        consentStatus: "verified",
        consentDeclaredName: data.declaredName ?? effectiveName,
        consentExtractedText: data.extractedText ?? "",
        consentVerifiedAt: data.verifiedAt ?? new Date().toISOString(),
        consentChallengeId: data.consentChallengeId ?? null,
      });
    } catch {
      setVerifyState({ status: "rejected", message: "Network error during consent verification." });
      onVerified(null);
    } finally {
      setVerifying(false);
    }
  }

  async function startWebcamRecording() {
    if (!workspaceId || !userId || recording) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = stream;
      if (videoPreviewRef.current) {
        videoPreviewRef.current.srcObject = stream;
        void videoPreviewRef.current.play();
      }
      const chunks: BlobPart[] = [];
      const recorder = new MediaRecorder(stream, { mimeType: "video/webm" });
      mediaRecorderRef.current = recorder;
      recordStartRef.current = Date.now();
      setRecordSec(0);
      setRecording(true);

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = async () => {
        const elapsedSec = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
        setDurationSec(elapsedSec);
        setRecording(false);
        if (timerRef.current) clearInterval(timerRef.current);
        stream.getTracks().forEach((t) => t.stop());

        const blob = new Blob(chunks, { type: "video/webm" });
        const presignRes = await fetch("/api/uploads/presign", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            workspaceId,
            userId,
            purpose: "consent",
            fileName: `consent-${Date.now()}.webm`,
            contentType: "video/webm",
            fileSizeBytes: blob.size,
          }),
        });
        const presign = (await presignRes.json()) as { uploadUrl?: string; publicUrl?: string; error?: string };
        if (!presignRes.ok || !presign.uploadUrl || !presign.publicUrl) {
          setVerifyState({ status: "rejected", message: presign.error ?? "Upload presign failed" });
          return;
        }
        await fetch(presign.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": "video/webm" },
          body: blob,
        });
        setConsentUrl(presign.publicUrl);
        await runVerify(presign.publicUrl, elapsedSec);
      };

      recorder.start();
      timerRef.current = setInterval(() => {
        const sec = Math.round((Date.now() - recordStartRef.current) / 1000);
        setRecordSec(sec);
        if (sec >= 15 && recorder.state === "recording") {
          recorder.stop();
        }
      }, 500);
    } catch {
      setVerifyState({ status: "rejected", message: "Camera/Microphone access denied or unavailable." });
    }
  }

  function stopWebcamRecording() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      mediaRecorderRef.current.stop();
    }
  }

  const displayName = (declaredName || characterName || "[Prénom Nom / Full Name]").trim();
  const codeDisplay = challenge?.code ?? "----";
  const promptSentence =
    language === "fr"
      ? `« Je soussigné(e) ${displayName}, autorise la création et l'utilisation de mon avatar et de ma voix sur SceneFlow, code ${codeDisplay}. »`
      : `"I, ${displayName}, authorize the creation and use of my avatar and voice on SceneFlow, code ${codeDisplay}."`;

  return (
    <div
      style={{
        border: "1px solid #27272a",
        borderRadius: 10,
        padding: 12,
        background: "#18181b",
        display: "flex",
        flexDirection: "column",
        gap: 10,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 600, color: "#fafafa" }}>Consent Verification *</span>
        <div style={{ display: "flex", gap: 6 }}>
          <button
            type="button"
            onClick={() => {
              setConsentType("video_declaration");
              setVerifyState({ status: "idle" });
              onVerified(null);
            }}
            style={{
              fontSize: 11,
              padding: "4px 8px",
              borderRadius: 6,
              border: consentType === "video_declaration" ? "1px solid #6366f1" : "1px solid #3f3f46",
              background: consentType === "video_declaration" ? "#1e1b4b" : "#09090b",
              color: "#fafafa",
              cursor: "pointer",
            }}
          >
            Video (5–15s, Recommended)
          </button>
          <button
            type="button"
            onClick={() => {
              setConsentType("signed_document");
              setVerifyState({ status: "idle" });
              onVerified(null);
            }}
            style={{
              fontSize: 11,
              padding: "4px 8px",
              borderRadius: 6,
              border: consentType === "signed_document" ? "1px solid #6366f1" : "1px solid #3f3f46",
              background: consentType === "signed_document" ? "#1e1b4b" : "#09090b",
              color: "#fafafa",
              cursor: "pointer",
            }}
          >
            Signed PDF / Photo
          </button>
        </div>
      </div>

      <input
        placeholder="Full Legal Name (must match spoken/signed consent)"
        value={declaredName}
        onChange={(e) => setDeclaredName(e.target.value)}
        style={{
          padding: 8,
          borderRadius: 8,
          border: "1px solid #3f3f46",
          background: "#09090b",
          color: "#fafafa",
          fontSize: 13,
        }}
      />

      {consentType === "video_declaration" && (
        <div
          style={{
            padding: 10,
            borderRadius: 8,
            background: "#09090b",
            border: "1px solid #27272a",
            fontSize: 12,
            color: "#e4e4e7",
            lineHeight: 1.5,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
            <span style={{ color: "#a5b4fc", fontWeight: 600 }}>Read aloud on camera (5–15s, code digit by digit):</span>
            <button
              type="button"
              onClick={() => void fetchChallenge()}
              style={{
                fontSize: 11,
                background: "transparent",
                border: "none",
                color: "#818cf8",
                cursor: "pointer",
                textDecoration: "underline",
              }}
            >
              New code
            </button>
          </div>
          <div data-testid="consent-teleprompter">{promptSentence}</div>

          <div style={{ display: "flex", gap: 8, marginTop: 8, alignItems: "center" }}>
            {!recording ? (
              <button
                type="button"
                onClick={() => void startWebcamRecording()}
                disabled={!workspaceId}
                style={{
                  fontSize: 12,
                  padding: "6px 10px",
                  borderRadius: 6,
                  border: "1px solid #6366f1",
                  background: "#312e81",
                  color: "#fff",
                  cursor: "pointer",
                }}
              >
                Record 5–15s Video
              </button>
            ) : (
              <button
                type="button"
                onClick={stopWebcamRecording}
                style={{
                  fontSize: 12,
                  padding: "6px 10px",
                  borderRadius: 6,
                  border: "none",
                  background: "#dc2626",
                  color: "#fff",
                  cursor: "pointer",
                }}
              >
                Stop Recording ({recordSec}s / 15s)
              </button>
            )}
            <span style={{ fontSize: 11, color: "#71717a" }}>or drop a pre-recorded file below</span>
          </div>

          {recording && (
            <video
              ref={videoPreviewRef}
              autoPlay
              muted
              playsInline
              style={{
                width: "100%",
                maxHeight: 220,
                borderRadius: 8,
                marginTop: 8,
                background: "#000",
                objectFit: "cover",
                transform: "scaleX(-1)",
              }}
            />
          )}
        </div>
      )}

      <MediaDropzone
        workspaceId={workspaceId}
        userId={userId}
        purpose="consent"
        accept={
          consentType === "video_declaration"
            ? ".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm"
            : ".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
        }
        label={
          consentType === "video_declaration"
            ? "Upload Consent Video (.mp4, .mov, .webm)"
            : "Upload Signed Attestation (.pdf, .png, .jpg)"
        }
        hint={consentType === "video_declaration" ? "5–15s video" : "Signed document"}
        value={consentUrl}
        onUploaded={(url) => {
          setConsentUrl(url);
          if (url) {
            void runVerify(url);
          } else {
            setVerifyState({ status: "idle" });
            onVerified(null);
          }
        }}
        required
      />

      {verifying && <p style={{ fontSize: 12, color: "#a5b4fc", margin: 0 }}>Verifying consent...</p>}
      {verifyState.status === "verified" && (
        <p data-testid="consent-status-verified" style={{ fontSize: 12, color: "#34d399", margin: 0 }}>
          ✓ {verifyState.message}
        </p>
      )}
      {verifyState.status === "rejected" && (
        <p data-testid="consent-status-rejected" style={{ fontSize: 12, color: "#f87171", margin: 0 }}>
          ✕ {verifyState.message}
        </p>
      )}
    </div>
  );
}
