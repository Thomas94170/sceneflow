"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { VideoUploadInput } from "@/components/VideoUploadInput";
import { WorkspaceSelector, type SelectedWorkspace } from "@/components/WorkspaceSelector";

interface CharacterOption {
  id: string;
  name: string;
}

interface CompiledSegment {
  id: string;
  role: "intro" | "body";
  startMs: number;
  endMs: number;
  scriptText: string;
}

interface CreatedResult {
  project: { id: string; title: string; status: string };
  variant: { id: string; variantLabel: string; format: string };
  sceneGraph: { language: string; rtl: boolean; aspectRatio: string; segments: CompiledSegment[] };
  systemPrompt: string;
}

interface SavedProject {
  id: string;
  title: string;
  status: string;
  sceneGraphJson?: {
    language?: string;
    aspectRatio?: string;
    rtl?: boolean;
    segments?: CompiledSegment[];
  };
}

export default function NewProjectPage() {
  const [selected, setSelected] = useState<SelectedWorkspace | null>(null);
  const [characters, setCharacters] = useState<CharacterOption[]>([]);
  const [savedProjects, setSavedProjects] = useState<SavedProject[]>([]);
  const [characterId, setCharacterId] = useState("");
  const [title, setTitle] = useState("");
  const [briefText, setBriefText] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [language, setLanguage] = useState("en");
  const [aspectRatio, setAspectRatio] = useState<"9:16" | "16:9" | "4:5">("9:16");
  const [backgroundVideoUrl, setBackgroundVideoUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CreatedResult | null>(null);

  useEffect(() => {
    if (!selected) {
      setCharacters([]);
      setSavedProjects([]);
      setCharacterId("");
      return;
    }
    const params = new URLSearchParams({
      workspaceId: selected.workspaceId,
      userId: selected.userId,
    });
    fetch(`/api/library/characters?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { characters?: CharacterOption[] } | null) => {
        const list = data?.characters ?? [];
        setCharacters(list);
        setCharacterId(list[0]?.id ?? "");
      })
      .catch(() => {
        setCharacters([]);
        setCharacterId("");
      });

    fetch(`/api/projects?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { projects?: SavedProject[] } | null) => {
        setSavedProjects(data?.projects ?? []);
      })
      .catch(() => {
        setSavedProjects([]);
      });
  }, [selected]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || loading) {
      if (!selected) setError("Sélectionne un workspace avant de créer un projet.");
      return;
    }
    setError(null);
    setResult(null);
    setLoading(true);

    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: selected.workspaceId,
          userId: selected.userId,
          title,
          briefText,
          sourceUrl: sourceUrl.trim() || undefined,
          characterId: characterId || "default-character",
          language,
          aspectRatio,
          backgroundVideoUrl: backgroundVideoUrl || undefined,
        }),
      });

      const data = (await res.json()) as CreatedResult & { error?: string };
      if (!res.ok || !data.project) {
        setError(data.error ?? "Impossible de compiler le brief");
        return;
      }
      setResult(data);
      setSavedProjects((prev) => [
        {
          id: data.project.id,
          title: data.project.title,
          status: data.project.status,
          sceneGraphJson: data.sceneGraph,
        },
        ...prev,
      ]);
    } catch {
      setError("Network error while compiling brief.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", padding: 32 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 28 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>New Project — Brief Composer</h1>
          <p style={{ fontSize: 14, color: "#a1a1aa" }}>
            Compile a text brief or URL into a segmented SceneGraph (intro 0–3s + body) using Director rules.
          </p>
        </div>
        <Link href="/dashboard" style={{ color: "#a1a1aa", fontSize: 14, textDecoration: "none" }}>
          ← Back to Studio
        </Link>
      </header>

      <WorkspaceSelector onSelect={setSelected} />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 560px))", gap: 24, alignItems: "start" }}>
        <form
          onSubmit={onSubmit}
          style={{
            background: "#111115",
            border: "1px solid #27272a",
            borderRadius: 12,
            padding: 24,
            display: "grid",
            gap: 12,
          }}
        >
          <input
            placeholder="Project Title (e.g. AI Video Retention Tips)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
          />

          <textarea
            placeholder="Brief script or topic... (First sentence becomes the 0-3s Intro Hook)"
            value={briefText}
            onChange={(e) => setBriefText(e.target.value)}
            rows={4}
            style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa", resize: "vertical" }}
          />

          <input
            placeholder="Source URL (optional, e.g. https://example.com/article)"
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
          />

          <label style={{ fontSize: 13, color: "#d4d4d8" }}>
            Character
            {characters.length > 0 ? (
              <select
                value={characterId}
                onChange={(e) => setCharacterId(e.target.value)}
                style={{ width: "100%", marginTop: 6, padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
              >
                {characters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            ) : (
              <div style={{ marginTop: 6, fontSize: 12, color: "#a1a1aa" }}>
                Aucun personnage dans ce workspace (un profil par défaut sera utilisé, ou{" "}
                <Link href="/library/characters" style={{ color: "#818cf8" }}>
                  créez-en un
                </Link>
                ).
              </div>
            )}
          </label>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
            >
              <option value="en">English (EN)</option>
              <option value="fr">French (FR)</option>
              <option value="es">Spanish (ES)</option>
              <option value="zh">Chinese (ZH)</option>
              <option value="ar">Arabic (AR - RTL)</option>
            </select>

            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as "9:16" | "16:9" | "4:5")}
              style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
            >
              <option value="9:16">9:16 Vertical (Shorts/Reels)</option>
              <option value="16:9">16:9 Landscape (YouTube)</option>
              <option value="4:5">4:5 Carousel</option>
            </select>
          </div>

          {selected && (
            <VideoUploadInput
              workspaceId={selected.workspaceId}
              userId={selected.userId}
              currentUrl={backgroundVideoUrl}
              onUploaded={setBackgroundVideoUrl}
              onClear={() => setBackgroundVideoUrl("")}
            />
          )}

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
            {loading ? "Compiling..." : "Compile Brief & Create Draft"}
          </button>

          {error && <p style={{ fontSize: 13, color: "#f43f5e" }}>{error}</p>}
        </form>

        {result && (
          <aside
            style={{
              background: "#111115",
              border: "1px solid #27272a",
              borderRadius: 12,
              padding: 24,
              display: "grid",
              gap: 14,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 16 }}>{result.project.title}</strong>
              <span style={{ fontSize: 11, padding: "3px 8px", borderRadius: 999, background: "#064e3b", color: "#34d399" }}>
                {result.project.status} · Variant {result.variant.variantLabel} ({result.variant.format})
              </span>
            </div>
            <Link
              href={`/projects/${encodeURIComponent(result.project.id)}/edit`}
              style={{
                display: "inline-block",
                textAlign: "center",
                background: "#10b981",
                color: "#09090b",
                padding: "9px 14px",
                borderRadius: 8,
                fontSize: 13,
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              Open in Studio →
            </Link>

            <div style={{ display: "grid", gap: 8 }}>
              {result.sceneGraph.segments.map((seg) => (
                <div
                  key={seg.id}
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    background: "#18181b",
                    border: "1px solid #27272a",
                  }}
                >
                  <div style={{ fontSize: 11, color: "#818cf8", fontWeight: 700, marginBottom: 4 }}>
                    {seg.role.toUpperCase()} ({seg.startMs / 1000}s – {seg.endMs / 1000}s)
                  </div>
                  <div dir={result.sceneGraph.rtl ? "rtl" : "ltr"} style={{ fontSize: 13, color: "#fafafa" }}>
                    {seg.scriptText}
                  </div>
                </div>
              ))}
            </div>

            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#a1a1aa", marginBottom: 4 }}>
                Director System Prompt
              </div>
              <pre
                style={{
                  fontSize: 11,
                  color: "#d4d4d8",
                  background: "#09090b",
                  padding: 12,
                  borderRadius: 8,
                  whiteSpace: "pre-wrap",
                  margin: 0,
                }}
              >
                {result.systemPrompt}
              </pre>
            </div>
          </aside>
        )}
      </div>

      {savedProjects.length > 0 && (
        <section style={{ marginTop: 28, maxWidth: 1144 }}>
          <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 12 }}>
            Saved Projects in Workspace ({savedProjects.length})
          </h2>
          <div style={{ display: "grid", gap: 10 }}>
            {savedProjects.map((p) => (
              <div
                key={p.id}
                style={{
                  background: "#111115",
                  border: "1px solid #27272a",
                  borderRadius: 10,
                  padding: 14,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{p.title}</div>
                  <div style={{ fontSize: 12, color: "#a1a1aa" }}>
                    {p.sceneGraphJson?.aspectRatio ?? "9:16"} · {p.sceneGraphJson?.language ?? "en"} ·{" "}
                    {p.sceneGraphJson?.segments?.length ?? 0} segments
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span
                    style={{
                      fontSize: 11,
                      padding: "3px 8px",
                      borderRadius: 999,
                      background: "#27272a",
                      color: "#d4d4d8",
                    }}
                  >
                    {p.status}
                  </span>
                  <Link
                    href={`/projects/${encodeURIComponent(p.id)}/edit`}
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: "#818cf8",
                      textDecoration: "none",
                    }}
                  >
                    Open in Studio →
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
