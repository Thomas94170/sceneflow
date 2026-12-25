"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { readClientSession } from "@/lib/client-session";
import { STARTER_VOICES, type VoiceLanguage } from "@/lib/starter-voices";

interface AvatarOption {
  id: string;
  name: string;
  baseImageUrl?: string;
  referenceVideoUrl?: string | null;
  avatarType?: string;
}

export default function PlaygroundPage() {
  const [workspaceId, setWorkspaceId] = useState("");
  const [userId, setUserId] = useState("");
  const [avatars, setAvatars] = useState<AvatarOption[]>([]);
  const [selectedAvatarId, setSelectedAvatarId] = useState("");
  const [selectedVoiceId, setSelectedVoiceId] = useState(STARTER_VOICES[0].id);
  const [text, setText] = useState(STARTER_VOICES[0].sampleLine);
  const [customTextEdited, setCustomTextEdited] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [audioDataUrl, setAudioDataUrl] = useState<string | null>(null);
  const [spokenText, setSpokenText] = useState<string | null>(null);
  const [resultMode, setResultMode] = useState<string | null>(null);
  const [creditBalance, setCreditBalance] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selectedVoice =
    STARTER_VOICES.find((v) => v.id === selectedVoiceId) ?? STARTER_VOICES[0];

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
          list[0]?.id;
        if (!activeId) return;
        setWorkspaceId(activeId);

        const qs = new URLSearchParams({ workspaceId: activeId, userId: session.userId! });
        fetch(`/api/library/characters?${qs.toString()}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((c: { characters?: AvatarOption[] } | null) => {
            const chars = c?.characters ?? [];
            setAvatars(chars);
            if (chars[0]) setSelectedAvatarId(chars[0].id);
          })
          .catch(() => {});

        fetch(`/api/billing?${qs.toString()}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((b: { creditBalance?: number } | null) => {
            if (typeof b?.creditBalance === "number") setCreditBalance(b.creditBalance);
          })
          .catch(() => {});
      })
      .catch(() => {});
  }, []);

  function handleVoiceChange(nextVoiceId: string) {
    setSelectedVoiceId(nextVoiceId);
    const nextVoice = STARTER_VOICES.find((v) => v.id === nextVoiceId);
    if (nextVoice && !customTextEdited) {
      setText(nextVoice.sampleLine);
    }
  }

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setAudioDataUrl(null);
    setResultMode(null);

    if (!workspaceId || !userId) {
      setError("Please sign in to run a Playground test.");
      return;
    }

    const trimmed = text.trim();
    if (!trimmed) {
      setError("Enter a short sentence (1–300 chars) to test.");
      return;
    }

    setGenerating(true);
    try {
      const res = await fetch("/api/playground/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId,
          text: trimmed,
          language: selectedVoice.language,
          voiceId: selectedVoice.id,
        }),
      });
      const data = (await res.json()) as {
        mode?: string;
        audioDataUrl?: string;
        text?: string;
        creditBalance?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "Preview generation failed.");
        return;
      }
      if (typeof data.creditBalance === "number") setCreditBalance(data.creditBalance);
      setResultMode(data.mode ?? null);
      setSpokenText(data.text ?? trimmed);

      if (data.audioDataUrl) {
        setAudioDataUrl(data.audioDataUrl);
      } else if (
        data.mode === "speech_synthesis" &&
        typeof window !== "undefined" &&
        "speechSynthesis" in window
      ) {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(data.text ?? trimmed);
        const langMap: Record<VoiceLanguage, string> = {
          en: "en-US",
          fr: "fr-FR",
          ar: "ar-SA",
          zh: "zh-CN",
          es: "es-ES",
        };
        u.lang = langMap[selectedVoice.language];
        window.speechSynthesis.speak(u);
      }
    } catch {
      setError("Network error while running Playground preview.");
    } finally {
      setGenerating(false);
    }
  }

  const selectedAvatar = avatars.find((a) => a.id === selectedAvatarId);

  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", padding: "32px" }}>
      <div style={{ maxWidth: 960, margin: "0 auto", display: "grid", gap: 24 }}>
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div>
            <h1 style={{ fontSize: 28, fontWeight: 700, margin: 0 }}>Playground</h1>
            <p style={{ fontSize: 13, color: "#a1a1aa", margin: "4px 0 0" }}>
              Quick Test Lab — pick an Avatar and Voice to preview in 10 seconds before creating a full project.
            </p>
          </div>
          <div style={{ fontSize: 12, color: "#6ee7b7", fontWeight: 600 }}>
            Free audio preview (0 credits)
          </div>
        </header>

        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.3fr) minmax(260px, 0.9fr)", gap: 20 }}>
          {/* Controls */}
          <form
            onSubmit={handleGenerate}
            style={{
              padding: 22,
              borderRadius: 16,
              border: "1px solid #27272a",
              background: "#121216",
              display: "grid",
              gap: 14,
            }}
          >
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <label style={{ display: "grid", gap: 6, fontSize: 12 }}>
                <span style={{ color: "#a1a1aa", fontWeight: 600 }}>Avatar</span>
                <select
                  value={selectedAvatarId}
                  onChange={(e) => setSelectedAvatarId(e.target.value)}
                  style={inputStyle}
                >
                  <option value="">None (Voiceover only)</option>
                  {avatars.map((av) => (
                    <option key={av.id} value={av.id}>
                      {av.name}
                    </option>
                  ))}
                </select>
              </label>

              <label style={{ display: "grid", gap: 6, fontSize: 12 }}>
                <span style={{ color: "#a1a1aa", fontWeight: 600 }}>Voice</span>
                <select
                  value={selectedVoiceId}
                  onChange={(e) => handleVoiceChange(e.target.value)}
                  style={inputStyle}
                >
                  {STARTER_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.languageLabel} · {v.gender})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label style={{ display: "grid", gap: 6, fontSize: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ color: "#a1a1aa", fontWeight: 600 }}>
                  Test line ({selectedVoice.languageLabel})
                </span>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  {customTextEdited && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomTextEdited(false);
                        setText(selectedVoice.sampleLine);
                      }}
                      style={{
                        background: "transparent",
                        border: "none",
                        color: "#38bdf8",
                        fontSize: 11,
                        cursor: "pointer",
                        padding: 0,
                      }}
                    >
                      Reset to {selectedVoice.languageLabel} sample
                    </button>
                  )}
                  <span style={{ color: "#71717a" }}>{text.length}/300</span>
                </div>
              </div>
              <textarea
                value={text}
                onChange={(e) => {
                  setCustomTextEdited(true);
                  setText(e.target.value.slice(0, 300));
                }}
                rows={4}
                dir={selectedVoice.language === "ar" ? "rtl" : "ltr"}
                style={{ ...inputStyle, resize: "vertical", lineHeight: 1.5 }}
              />
            </label>

            {error && <p style={{ margin: 0, fontSize: 12, color: "#fda4af" }}>{error}</p>}

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <Link href="/dashboard" style={{ fontSize: 12, color: "#a1a1aa", textDecoration: "none" }}>
                Turn into full video in + New video →
              </Link>
              <button
                type="submit"
                disabled={generating}
                style={{
                  padding: "9px 18px",
                  borderRadius: 999,
                  border: "none",
                  background: "linear-gradient(90deg, #38bdf8 0%, #6366f1 100%)",
                  color: "#09090b",
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: generating ? "wait" : "pointer",
                }}
              >
                {generating ? "Generating..." : "▶ Run Test"}
              </button>
            </div>
          </form>

          {/* Output Preview Card */}
          <div
            style={{
              padding: 20,
              borderRadius: 16,
              border: "1px solid #27272a",
              background: "#121216",
              display: "grid",
              gap: 14,
              alignContent: "start",
            }}
          >
            <strong style={{ fontSize: 14 }}>Preview Output</strong>

            <div
              style={{
                aspectRatio: "9 / 11",
                borderRadius: 12,
                background: "#18181b",
                border: "1px solid #27272a",
                overflow: "hidden",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#71717a",
                fontSize: 12,
              }}
            >
              {selectedAvatar?.avatarType === "video_twin" && selectedAvatar.referenceVideoUrl ? (
                <video
                  src={selectedAvatar.referenceVideoUrl}
                  autoPlay
                  loop
                  muted
                  playsInline
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              ) : selectedAvatar?.baseImageUrl ? (
                <img
                  src={selectedAvatar.baseImageUrl}
                  alt={selectedAvatar.name}
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              ) : (
                <span>Voiceover preview (no avatar selected)</span>
              )}
            </div>

            {audioDataUrl && (
              <audio controls autoPlay src={audioDataUrl} style={{ width: "100%" }} />
            )}

            {spokenText && (
              <p
                dir={selectedVoice.language === "ar" ? "rtl" : "ltr"}
                style={{
                  margin: 0,
                  padding: "8px 10px",
                  borderRadius: 8,
                  background: "#18181d",
                  fontSize: 12,
                  color: "#e4e4e7",
                }}
              >
                <strong style={{ color: "#a1a1aa" }}>Spoken ({selectedVoice.languageLabel}): </strong>
                {spokenText}
              </p>
            )}

            {resultMode === "speech_synthesis" && (
              <p style={{ margin: 0, fontSize: 12, color: "#6ee7b7" }}>
                Playing via browser SpeechSynthesis (0 credits used).
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  padding: "9px 12px",
  borderRadius: 10,
  border: "1px solid #27272a",
  background: "#18181d",
  color: "#fafafa",
  fontSize: 13,
  fontFamily: "inherit",
};
