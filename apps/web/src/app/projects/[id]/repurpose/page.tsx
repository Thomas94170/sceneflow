"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { WorkspaceSelector, type SelectedWorkspace } from "@/components/WorkspaceSelector";
import type { SceneGraph } from "@sceneflow/timeline-schema";

type PreviewTab = "9:16" | "16:9" | "carousel_4_5" | "thumbnail_16_9";

interface RepurposedVariant {
  id: string;
  format: string;
  renderUrl: string | null;
}

export default function RepurposePackPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: projectId } = use(params);
  const [selected, setSelected] = useState<SelectedWorkspace | null>(null);
  const [projectTitle, setProjectTitle] = useState("Loading...");
  const [sceneGraph, setSceneGraph] = useState<SceneGraph | null>(null);
  const [variants, setVariants] = useState<RepurposedVariant[]>([]);
  const [activeTab, setActiveTab] = useState<PreviewTab>("9:16");
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!selected) return;
    const qs = new URLSearchParams({ workspaceId: selected.workspaceId, userId: selected.userId });
    fetch(`/api/projects/${encodeURIComponent(projectId)}?${qs.toString()}`)
      .then(async (res) => {
        const data = (await res.json()) as {
          project?: { title: string; sceneGraphJson: SceneGraph };
          variants?: RepurposedVariant[];
          error?: string;
        };
        if (!res.ok || !data.project) {
          setStatus({ type: "error", text: data.error ?? "Unable to load project" });
          return;
        }
        setProjectTitle(data.project.title);
        setSceneGraph(data.project.sceneGraphJson);
        setVariants(data.variants ?? []);
      })
      .catch(() => setStatus({ type: "error", text: "Network error loading project." }));
  }, [projectId, selected]);

  async function onRepurpose() {
    if (!selected || loading) return;
    setLoading(true);
    setStatus(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/repurpose`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: selected.workspaceId,
          userId: selected.userId,
          formats: ["16:9", "carousel_4_5", "thumbnail_16_9"],
          idempotencyKey: `repurpose-${projectId}-${Date.now()}`,
        }),
      });
      const data = (await res.json()) as {
        variants?: RepurposedVariant[];
        creditBalance?: number;
        error?: string;
      };
      if (!res.ok || !data.variants) {
        setStatus({ type: "error", text: data.error ?? "Repurpose failed" });
        return;
      }
      setVariants((prev) => {
        const existing916 = prev.filter((v) => v.format === "9:16");
        return [...existing916, ...data.variants!];
      });
      setActiveTab("16:9");
      setStatus({
        type: "ok",
        text: `Multi-repurposing pack generated (16:9, 4:5 Carousel, Thumbnail). Remaining credits: ${data.creditBalance ?? 0}`,
      });
    } catch {
      setStatus({ type: "error", text: "Network error generating repurpose pack." });
    } finally {
      setLoading(false);
    }
  }

  const introText = sceneGraph?.segments?.find((s) => s.role === "intro")?.scriptText ?? projectTitle;
  const bodySegments = sceneGraph?.segments?.filter((s) => s.role === "body") ?? [];

  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", padding: 32 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>Multi-Repurposing Pack — {projectTitle}</h1>
          <p style={{ fontSize: 14, color: "#a1a1aa" }}>
            Adapt one SceneGraph into 16:9 Widescreen, 4:5 Carousel (PDF/PNG), and 16:9 Thumbnail.
          </p>
        </div>
        <Link
          href={`/projects/${encodeURIComponent(projectId)}/edit`}
          style={{ color: "#a1a1aa", fontSize: 14, textDecoration: "none" }}
        >
          ← Back to Studio
        </Link>
      </header>

      <WorkspaceSelector onSelect={setSelected} />

      <div style={{ maxWidth: 960, display: "grid", gap: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <div style={{ display: "flex", gap: 8 }}>
            {(
              [
                { id: "9:16", label: "9:16 Source" },
                { id: "16:9", label: "16:9 Widescreen" },
                { id: "carousel_4_5", label: "4:5 Carousel" },
                { id: "thumbnail_16_9", label: "16:9 Thumbnail" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-testid={`tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                style={{
                  padding: "8px 14px",
                  borderRadius: 8,
                  border: activeTab === tab.id ? "1px solid #6366f1" : "1px solid #3f3f46",
                  background: activeTab === tab.id ? "#312e81" : "#18181b",
                  color: "#fafafa",
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={!selected || loading}
            data-testid="generate-repurpose-btn"
            onClick={onRepurpose}
            style={{
              background: selected && !loading ? "#6366f1" : "#3f3f46",
              color: "#ffffff",
              padding: "10px 16px",
              borderRadius: 8,
              fontWeight: 700,
              border: "none",
              cursor: selected && !loading ? "pointer" : "not-allowed",
            }}
          >
            {loading ? "Generating Pack..." : "Generate Repurpose Pack (1 Credit)"}
          </button>
        </div>

        {status && (
          <p style={{ fontSize: 13, color: status.type === "ok" ? "#34d399" : "#fda4af", margin: 0 }}>
            {status.text}
          </p>
        )}

        <div
          data-testid="repurpose-preview-stage"
          style={{
            background: "#111115",
            border: "1px solid #27272a",
            borderRadius: 12,
            padding: 24,
            display: "grid",
            placeItems: "center",
          }}
        >
          {activeTab === "9:16" && (
            <div style={{ width: 220, aspectRatio: "9 / 16", background: "#18181b", border: "1px solid #3f3f46", borderRadius: 12, padding: 16, display: "grid", placeItems: "center", textAlign: "center" }}>
              <div>
                <div style={{ fontSize: 11, color: "#818cf8", marginBottom: 6 }}>9:16 VERTICAL</div>
                <div style={{ fontWeight: 700 }}>{introText}</div>
              </div>
            </div>
          )}

          {activeTab === "16:9" && (
            <div style={{ width: "100%", maxWidth: 560, aspectRatio: "16 / 9", background: "linear-gradient(135deg, #1e1b4b, #18181b)", border: "1px solid #3f3f46", borderRadius: 12, padding: 20, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 11, color: "#818cf8", marginBottom: 6 }}>16:9 SLIDES + AVATAR MEDALLION</div>
                <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>{introText}</div>
                <div style={{ fontSize: 13, color: "#d4d4d8" }}>{bodySegments[0]?.scriptText ?? ""}</div>
              </div>
              <div style={{ width: 96, height: 96, borderRadius: 999, border: "2px solid #818cf8", background: "#312e81", display: "grid", placeItems: "center", fontSize: 11, fontWeight: 700 }}>
                Avatar
              </div>
            </div>
          )}

          {activeTab === "carousel_4_5" && (
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", justifyContent: "center" }}>
              {[{ heading: "Slide 1 — Hook", body: introText }, ...bodySegments.map((s, i) => ({ heading: `Slide ${i + 2}`, body: s.scriptText }))].map((slide, idx) => (
                <div key={idx} style={{ width: 220, aspectRatio: "4 / 5", background: "#18181b", border: "1px solid #3f3f46", borderRadius: 10, padding: 16, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                  <span style={{ fontSize: 11, color: "#818cf8", fontWeight: 700 }}>{slide.heading}</span>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>{slide.body}</div>
                  <span style={{ fontSize: 10, color: "#71717a" }}>4:5 Carousel Card</span>
                </div>
              ))}
            </div>
          )}

          {activeTab === "thumbnail_16_9" && (
            <div style={{ width: "100%", maxWidth: 480, aspectRatio: "16 / 9", background: "linear-gradient(135deg, #064e3b, #09090b)", border: "2px solid #10b981", borderRadius: 12, padding: 24, display: "grid", placeItems: "center", textAlign: "center" }}>
              <div>
                <div style={{ fontSize: 11, color: "#34d399", fontWeight: 700, marginBottom: 8 }}>16:9 FLUX THUMBNAIL</div>
                <div style={{ fontSize: 22, fontWeight: 800 }}>{introText.slice(0, 60)}</div>
              </div>
            </div>
          )}
        </div>

        {variants.length > 0 && (
          <div style={{ background: "#111115", border: "1px solid #27272a", borderRadius: 12, padding: 16, display: "grid", gap: 8 }}>
            <strong style={{ fontSize: 13 }}>Saved Project Variants ({variants.length})</strong>
            {variants.map((v) => (
              <div key={v.id} style={{ fontSize: 12, color: "#d4d4d8", display: "flex", justifyContent: "space-between", gap: 12 }}>
                <span style={{ fontWeight: 600, color: "#818cf8" }}>{v.format}</span>
                <span style={{ color: "#a1a1aa", wordBreak: "break-all" }}>{v.renderUrl ?? "Pending render"}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
