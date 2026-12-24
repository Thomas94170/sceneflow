"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { WorkspaceSelector, type SelectedWorkspace } from "@/components/WorkspaceSelector";

interface CharacterItem {
  id: string;
  name: string;
  baseImageUrl: string;
  pulidEmbeddingRef: string | null;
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
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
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
    setStatus(null);
    setLoading(true);
    try {
      const res = await fetch("/api/library/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: selected.workspaceId,
          userId: selected.userId,
          name,
          prompt,
          language,
        }),
      });
      const data = (await res.json()) as { character?: CharacterItem; error?: string };
      if (!res.ok || !data.character) {
        setStatus({ type: "error", text: data.error ?? "Failed to create character" });
        return;
      }
      setCharacters((prev) => [data.character!, ...prev]);
      setName("");
      setPrompt("");
      setStatus({ type: "ok", text: "Character Pack generated (Flux+PuLID + Voice)." });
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
        <input
          placeholder="Character Name (e.g. Alex Anchor)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
        />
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
            }}
          >
            <div style={{ fontWeight: 700 }}>{c.name}</div>
            <div style={{ fontSize: 12, color: "#a1a1aa" }}>
              PuLID: {c.pulidEmbeddingRef} · Voice: {c.voiceProviderConfig.providerId} ({c.voiceProviderConfig.language})
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
