"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { readClientSession } from "@/lib/client-session";
import {
  VOICE_LANGUAGES,
  VOICE_LANGUAGE_LABELS,
  filterStarterVoices,
  type StarterVoice,
  type VoiceGender,
  type VoiceLanguage,
} from "@/lib/starter-voices";

interface UserVoiceItem {
  id: string;
  name: string;
  language: string;
  source: "avatar" | "uploaded";
  audioUrl?: string;
}

export default function LibraryVoicesPage() {
  const [selectedLang, setSelectedLang] = useState<VoiceLanguage | "all">("all");
  const [selectedGender, setSelectedGender] = useState<VoiceGender | "all">("all");
  const [query, setQuery] = useState("");
  const [myVoices, setMyVoices] = useState<UserVoiceItem[]>([]);
  const [loadingMyVoices, setLoadingMyVoices] = useState(true);
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const [loadingVoiceId, setLoadingVoiceId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  function stopPlayback() {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setPlayingVoiceId(null);
  }

  async function handleListen(voice: StarterVoice) {
    if (playingVoiceId === voice.id) {
      stopPlayback();
      return;
    }
    stopPlayback();
    setLoadingVoiceId(voice.id);

    try {
      const res = await fetch("/api/library/voices/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ voiceId: voice.id }),
      });

      if (res.ok) {
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const audio = new Audio(url);
        audioRef.current = audio;
        setPlayingVoiceId(voice.id);
        audio.onended = () => {
          URL.revokeObjectURL(url);
          setPlayingVoiceId(null);
        };
        await audio.play();
        return;
      }
    } catch {
      // Fallback to browser SpeechSynthesis below
    } finally {
      setLoadingVoiceId(null);
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const utterance = new SpeechSynthesisUtterance(voice.sampleLine);
      const langMap: Record<VoiceLanguage, string> = {
        en: "en-US",
        fr: "fr-FR",
        ar: "ar-SA",
        zh: "zh-CN",
        es: "es-ES",
      };
      utterance.lang = langMap[voice.language];
      utterance.onend = () => setPlayingVoiceId(null);
      utterance.onerror = () => setPlayingVoiceId(null);
      setPlayingVoiceId(voice.id);
      window.speechSynthesis.speak(utterance);
    }
  }

  useEffect(() => {
    const session = readClientSession();
    if (!session.userId) {
      setLoadingMyVoices(false);
      return;
    }

    fetch(`/api/workspaces?userId=${encodeURIComponent(session.userId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then(async (d: { workspaces?: Array<{ id: string }> } | null) => {
        const list = d?.workspaces ?? [];
        const activeId =
          (session.workspaceId && list.find((w) => w.id === session.workspaceId)?.id) ||
          list[0]?.id;
        if (!activeId) return;

        const qs = new URLSearchParams({ workspaceId: activeId, userId: session.userId! });
        const [charsRes, filesRes] = await Promise.all([
          fetch(`/api/library/characters?${qs.toString()}`).then((r) =>
            r.ok ? r.json() : null,
          ),
          fetch(`/api/library/files?${qs.toString()}`).then((r) =>
            r.ok ? r.json() : null,
          ),
        ]);

        const chars =
          (charsRes as {
            characters?: Array<{
              id: string;
              name: string;
              voiceProviderConfig?: { language?: string };
              realVoiceRefUrl?: string | null;
            }>;
          } | null)?.characters ?? [];

        const audioFiles =
          (filesRes as {
            files?: Array<{
              id: string;
              title: string;
              mediaType: string;
              fileUrl: string;
            }>;
          } | null)?.files?.filter((f) => f.mediaType === "audio") ?? [];

        const merged: UserVoiceItem[] = [
          ...chars.map((c) => ({
            id: `char-${c.id}`,
            name: `${c.name} (Avatar Voice)`,
            language: (c.voiceProviderConfig?.language ?? "en").toUpperCase(),
            source: "avatar" as const,
            audioUrl: c.realVoiceRefUrl ?? undefined,
          })),
          ...audioFiles.map((f) => ({
            id: `file-${f.id}`,
            name: f.title,
            language: "Custom",
            source: "uploaded" as const,
            audioUrl: f.fileUrl,
          })),
        ];

        setMyVoices(merged);
      })
      .catch(() => {})
      .finally(() => setLoadingMyVoices(false));
  }, []);

  const starterVoices = filterStarterVoices({
    language: selectedLang,
    gender: selectedGender,
    query,
  });

  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", padding: "32px" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto", display: "grid", gap: 26 }}>
        {/* Header */}
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div>
            <h1 style={{ fontSize: 28, fontWeight: 700, margin: 0 }}>Voices</h1>
            <p style={{ fontSize: 13, color: "#a1a1aa", margin: "4px 0 0" }}>
              Your cloned &amp; uploaded voices start at 0, backed by 10 multilingual Starter Voices.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Link href="/library?tab=templates" style={pillStyle}>Templates (15)</Link>
            <Link href="/sessions" style={pillStyle}>Projects</Link>
            <Link href="/library/avatars" style={pillStyle}>Avatars</Link>
            <Link href="/library/voices" style={activePillStyle}>Voices</Link>
            <Link href="/library/files" style={pillStyle}>My Files</Link>
            <Link href="/library/brand" style={pillStyle}>Brand Kit</Link>
          </div>
        </header>

        {/* My Voices (Empty at 0 by default) */}
        <section style={{ display: "grid", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>
              My Voices ({myVoices.length})
            </h2>
            <div style={{ display: "flex", gap: 10 }}>
              <Link href="/library/files" style={{ fontSize: 12, color: "#38bdf8", textDecoration: "none", fontWeight: 600 }}>
                + Upload voice audio
              </Link>
              <Link href="/library/avatars" style={{ fontSize: 12, color: "#a1a1aa", textDecoration: "none", fontWeight: 600 }}>
                + Clone via Avatar
              </Link>
            </div>
          </div>

          {loadingMyVoices ? (
            <p style={{ fontSize: 13, color: "#71717a", margin: 0 }}>Loading your voices...</p>
          ) : myVoices.length === 0 ? (
            <div
              style={{
                padding: 24,
                borderRadius: 12,
                border: "1px dashed #27272a",
                color: "#71717a",
                fontSize: 13,
              }}
            >
              You have 0 custom voices yet. Upload an audio sample in My Files or create an Avatar with Voice Reference.
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 12 }}>
              {myVoices.map((v) => (
                <article
                  key={v.id}
                  style={{
                    padding: 16,
                    borderRadius: 12,
                    border: "1px solid #27272a",
                    background: "#121216",
                    display: "grid",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong style={{ fontSize: 14 }}>{v.name}</strong>
                    <span style={{ fontSize: 11, color: "#34d399", fontWeight: 600 }}>{v.language}</span>
                  </div>
                  {v.audioUrl && (
                    <audio controls src={v.audioUrl} style={{ width: "100%", height: 32 }} />
                  )}
                </article>
              ))}
            </div>
          )}
        </section>

        {/* 10 Starter Voices (1M + 1F x EN/FR/AR/ZH/ES) */}
        <section style={{ display: "grid", gap: 14 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
            <div>
              <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>
                Starter Voices (10)
              </h2>
              <p style={{ fontSize: 12, color: "#a1a1aa", margin: "2px 0 0" }}>
                1 Male &amp; 1 Female ready-to-use voice across English, French, Arabic, Chinese, and Spanish.
              </p>
            </div>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search voices..."
              style={{
                padding: "7px 14px",
                borderRadius: 999,
                border: "1px solid #27272a",
                background: "#121216",
                color: "#fafafa",
                fontSize: 12,
                outline: "none",
              }}
            />
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <button
              type="button"
              onClick={() => setSelectedLang("all")}
              style={selectedLang === "all" ? activeFilterBtn : filterBtn}
            >
              All languages (10)
            </button>
            {VOICE_LANGUAGES.map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setSelectedLang(lang)}
                style={selectedLang === lang ? activeFilterBtn : filterBtn}
              >
                {VOICE_LANGUAGE_LABELS[lang]}
              </button>
            ))}

            <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
              {(["all", "female", "male"] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setSelectedGender(g)}
                  style={selectedGender === g ? activeFilterBtn : filterBtn}
                >
                  {g === "all" ? "All genders" : g === "female" ? "Female" : "Male"}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))", gap: 12 }}>
            {starterVoices.map((voice) => (
              <article
                key={voice.id}
                style={{
                  padding: 16,
                  borderRadius: 14,
                  border: "1px solid #27272a",
                  background: "#121216",
                  display: "grid",
                  gap: 10,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <strong style={{ fontSize: 15 }}>{voice.name}</strong>
                    <span
                      style={{
                        padding: "2px 8px",
                        borderRadius: 999,
                        background: "#18181b",
                        border: "1px solid #27272a",
                        fontSize: 11,
                        color: "#d4d4d8",
                      }}
                    >
                      {voice.languageLabel} · {voice.gender === "female" ? "Female" : "Male"}
                    </span>
                  </div>
                </div>

                <span style={{ fontSize: 12, color: "#a1a1aa" }}>{voice.tone}</span>
                <p
                  dir={voice.language === "ar" ? "rtl" : "ltr"}
                  style={{
                    margin: 0,
                    padding: "8px 10px",
                    borderRadius: 8,
                    background: "#18181d",
                    fontSize: 12,
                    color: "#e4e4e7",
                    lineHeight: 1.45,
                  }}
                >
                  “{voice.sampleLine}”
                </p>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => void handleListen(voice)}
                    disabled={loadingVoiceId === voice.id}
                    style={{
                      padding: "6px 12px",
                      borderRadius: 999,
                      border: "1px solid #3f3f46",
                      background: playingVoiceId === voice.id ? "#312e81" : "#18181b",
                      color: "#fafafa",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {loadingVoiceId === voice.id
                      ? "Loading..."
                      : playingVoiceId === voice.id
                        ? "■ Stop"
                        : "▶ Listen"}
                  </button>
                  <Link
                    href="/dashboard"
                    style={{
                      padding: "6px 12px",
                      borderRadius: 999,
                      background: "#fafafa",
                      color: "#09090b",
                      fontSize: 12,
                      fontWeight: 700,
                      textDecoration: "none",
                    }}
                  >
                    Use voice →
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

const pillStyle: React.CSSProperties = {
  padding: "7px 13px",
  borderRadius: 999,
  border: "1px solid #27272a",
  background: "#121216",
  color: "#a1a1aa",
  fontSize: 12,
  fontWeight: 600,
  textDecoration: "none",
};

const activePillStyle: React.CSSProperties = {
  ...pillStyle,
  background: "#fafafa",
  color: "#09090b",
};

const filterBtn: React.CSSProperties = {
  padding: "6px 12px",
  borderRadius: 999,
  border: "1px solid #27272a",
  background: "#121216",
  color: "#a1a1aa",
  fontSize: 12,
  fontWeight: 600,
  cursor: "pointer",
};

const activeFilterBtn: React.CSSProperties = {
  ...filterBtn,
  background: "#27272a",
  color: "#fafafa",
};
