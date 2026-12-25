"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ConsentVerificationBox, type VerifiedConsentAudit } from "@/components/ConsentVerificationBox";
import { MediaDropzone } from "@/components/MediaDropzone";
import { WorkspaceSelector, type SelectedWorkspace } from "@/components/WorkspaceSelector";

interface CharacterItem {
  id: string;
  name: string;
  baseImageUrl: string;
  pulidEmbeddingRef: string | null;
  consentStatus?: "pending" | "verified" | "rejected";
  consentType?: "video_declaration" | "signed_document" | null;
  voiceProviderConfig: {
    providerId?: string;
    language?: string;
    previewAudioUrl?: string;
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

export default function LibraryCharactersPage() {
  const [selected, setSelected] = useState<SelectedWorkspace | null>(null);
  const [characters, setCharacters] = useState<CharacterItem[]>([]);
  const [mode, setMode] = useState<"synthetic" | "real">("synthetic");
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [realPhotoUrl, setRealPhotoUrl] = useState("");
  const [realVoiceRefUrl, setRealVoiceRefUrl] = useState("");
  const [consentAudit, setConsentAudit] = useState<VerifiedConsentAudit | null>(null);
  const [language, setLanguage] = useState("en");
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!selected) {
      setCharacters([]);
      return;
    }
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
  }, [selected]);

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || loading) {
      if (!selected) setStatus({ type: "error", text: "Sélectionne ou crée un workspace avant de générer." });
      return;
    }
    if (mode === "real" && !consentAudit) {
      setStatus({ type: "error", text: "Please complete and verify Consent Verification before creating a real avatar." });
      return;
    }
    setStatus(null);
    setLoading(true);
    try {
      const payload =
        mode === "real"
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
      const data = (await res.json()) as { character?: CharacterItem; error?: string };
      if (!res.ok || !data.character) {
        setStatus({ type: "error", text: data.error ?? "Failed to create character" });
        return;
      }
      setCharacters((prev) => [data.character!, ...prev]);
      setName("");
      setPrompt("");
      setRealPhotoUrl("");
      setRealVoiceRefUrl("");
      setConsentAudit(null);
      setStatus({
        type: "ok",
        text:
          mode === "real"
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
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>Library — Characters &amp; Multilingual Voices</h1>
          <p style={{ fontSize: 14, color: "#a1a1aa" }}>
            Generate consistent synthetic personas (Flux.1 + PuLID) and multilingual voices.
          </p>
        </div>
        <Link href="/dashboard" style={{ color: "#a1a1aa", fontSize: 14, textDecoration: "none" }}>
          ← Back to Studio
        </Link>
      </header>

      <WorkspaceSelector onSelect={setSelected} />

      <form
        onSubmit={onCreate}
        style={{
          maxWidth: 560,
          background: "#111115",
          border: "1px solid #27272a",
          borderRadius: 12,
          padding: 24,
          marginBottom: 28,
          display: "grid",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            data-testid="char-mode-synthetic"
            onClick={() => setMode("synthetic")}
            style={{
              flex: 1,
              padding: "8px 12px",
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 600,
              border: mode === "synthetic" ? "1.5px solid #6366f1" : "1px solid #27272a",
              background: mode === "synthetic" ? "#1e1b4b" : "#18181b",
              color: "#fafafa",
              cursor: "pointer",
            }}
          >
            Synthetic Avatar (AI Prompt)
          </button>
          <button
            type="button"
            data-testid="char-mode-real"
            onClick={() => setMode("real")}
            style={{
              flex: 1,
              padding: "8px 12px",
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 600,
              border: mode === "real" ? "1.5px solid #6366f1" : "1px solid #27272a",
              background: mode === "real" ? "#1e1b4b" : "#18181b",
              color: "#fafafa",
              cursor: "pointer",
            }}
          >
            My Avatar (Photo + Voice)
          </button>
        </div>

        <input
          placeholder="Character Name (e.g. Alex Anchor)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
        />

        {mode === "synthetic" ? (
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
          <option value="en">English (EN)</option>
          <option value="zh">Chinese (ZH)</option>
          <option value="fr">French (FR)</option>
          <option value="es">Spanish (ES)</option>
          <option value="ar">Arabic (AR)</option>
        </select>
        <button
          type="submit"
          disabled={!selected || loading}
          style={{
            background: selected && !loading ? "#6366f1" : "#3f3f46",
            color: "#ffffff",
            padding: "11px 16px",
            borderRadius: 8,
            fontWeight: 600,
            border: "none",
            cursor: selected && !loading ? "pointer" : "not-allowed",
          }}
        >
          {loading ? "Generating..." : "Generate Character Pack"}
        </button>
        {status && (
          <p style={{ fontSize: 13, color: status.type === "ok" ? "#10b981" : "#f43f5e" }}>{status.text}</p>
        )}
      </form>

      <div style={{ display: "grid", gap: 12 }}>
        {characters.map((c) => (
          <div
            key={c.id}
            style={{
              background: "#111115",
              border: "1px solid #27272a",
              borderRadius: 10,
              padding: 16,
              display: "flex",
              alignItems: "center",
              gap: 16,
            }}
          >
            <img
              src={c.baseImageUrl}
              alt={c.name}
              style={{
                width: 64,
                height: 64,
                borderRadius: 10,
                objectFit: "cover",
                border: "1px solid #3f3f46",
                background: "#18181b",
                flexShrink: 0,
              }}
            />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontWeight: 700 }}>{c.name}</span>
                {c.consentStatus === "verified" && (
                  <span
                    style={{
                      fontSize: 11,
                      padding: "2px 8px",
                      borderRadius: 999,
                      background: "#064e3b",
                      color: "#34d399",
                      fontWeight: 600,
                    }}
                  >
                    ✓ Consent Verified
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12, color: "#a1a1aa", marginTop: 4 }}>
                PuLID: {c.pulidEmbeddingRef} · Voice: {c.voiceProviderConfig.providerId} ({c.voiceProviderConfig.language})
              </div>
            </div>
            <Link
              href="/projects/new"
              style={{
                fontSize: 12,
                padding: "8px 12px",
                borderRadius: 8,
                background: "#1e1b4b",
                border: "1px solid #6366f1",
                color: "#c7d2fe",
                textDecoration: "none",
                fontWeight: 600,
                flexShrink: 0,
              }}
            >
              Use in Video →
            </Link>
          </div>
        ))}
      </div>
    </div>
  );
}
