"use client";

import Link from "next/link";
import { useState } from "react";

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

export default function LibraryCharactersPage() {
  const [characters, setCharacters] = useState<CharacterItem[]>([]);
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [language, setLanguage] = useState("en");
  const [workspaceId, setWorkspaceId] = useState("");
  const [userId, setUserId] = useState("");
  const [status, setStatus] = useState<string | null>(null);

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setStatus(null);
    const res = await fetch("/api/library/characters", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceId, userId, name, prompt, language }),
    });
    const data = (await res.json()) as { character?: CharacterItem; error?: string };
    if (!res.ok || !data.character) {
      setStatus(data.error ?? "Failed to create character");
      return;
    }
    setCharacters((prev) => [data.character!, ...prev]);
    setName("");
    setPrompt("");
    setStatus("Character Pack generated (Flux+PuLID + Voice).");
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
          placeholder="Workspace ID"
          value={workspaceId}
          onChange={(e) => setWorkspaceId(e.target.value)}
          required
          style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
        />
        <input
          placeholder="User ID"
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
          required
          style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
        />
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
          style={{
            background: "#6366f1",
            color: "#ffffff",
            padding: "11px 16px",
            borderRadius: 8,
            fontWeight: 600,
            border: "none",
            cursor: "pointer",
          }}
        >
          Generate Character Pack
        </button>
        {status && <p style={{ fontSize: 13, color: "#10b981" }}>{status}</p>}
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
