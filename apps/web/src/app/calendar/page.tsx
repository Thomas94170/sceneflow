"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { WorkspaceSelector, type SelectedWorkspace } from "@/components/WorkspaceSelector";

type SocialProvider = "youtube" | "tiktok" | "instagram" | "linkedin";

interface CalendarProject {
  id: string;
  title: string;
  status: string;
  variants: Array<{ id: string; format: string; publishedPostUrl: string | null }>;
}

export default function ContentCalendarPage() {
  const [selected, setSelected] = useState<SelectedWorkspace | null>(null);
  const [projects, setProjects] = useState<CalendarProject[]>([]);
  const [projectId, setProjectId] = useState("");
  const [platforms, setPlatforms] = useState<SocialProvider[]>(["youtube"]);
  const [scheduledAt, setScheduledAt] = useState("");
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!selected) return;
    const qs = new URLSearchParams({ workspaceId: selected.workspaceId, userId: selected.userId });
    fetch(`/api/calendar/schedule?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { projects?: CalendarProject[] } | null) => {
        const list = data?.projects ?? [];
        setProjects(list);
        setProjectId(list[0]?.id ?? "");
      })
      .catch(() => setProjects([]));
  }, [selected]);

  function togglePlatform(p: SocialProvider) {
    setPlatforms((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
  }

  async function onSchedule(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !projectId || platforms.length === 0 || loading) return;
    setLoading(true);
    setStatus(null);
    try {
      const res = await fetch("/api/calendar/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: selected.workspaceId,
          userId: selected.userId,
          projectId,
          platforms,
          scheduledAt: scheduledAt || undefined,
          idempotencyKey: `cal-${projectId}-${Date.now()}`,
        }),
      });
      const data = (await res.json()) as {
        project?: { id: string; status: string };
        variants?: CalendarProject["variants"];
        error?: string;
      };
      if (!res.ok || !data.project) {
        setStatus({ type: "error", text: data.error ?? "Schedule failed" });
        return;
      }
      setProjects((prev) =>
        prev.map((p) =>
          p.id === projectId
            ? { ...p, status: data.project!.status, variants: data.variants ?? p.variants }
            : p,
        ),
      );
      setStatus({ type: "ok", text: "Published & saved to content calendar!" });
    } catch {
      setStatus({ type: "error", text: "Network error scheduling post." });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", padding: 32 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>Content Calendar — Auto-Publish</h1>
          <p style={{ fontSize: 14, color: "#a1a1aa" }}>
            Schedule and publish approved videos to YouTube, TikTok, Instagram, and LinkedIn.
          </p>
        </div>
        <Link href="/dashboard" style={{ color: "#a1a1aa", fontSize: 14, textDecoration: "none" }}>
          ← Back to Studio
        </Link>
      </header>

      <WorkspaceSelector onSelect={setSelected} />

      <form
        onSubmit={onSchedule}
        style={{
          maxWidth: 640,
          background: "#111115",
          border: "1px solid #27272a",
          borderRadius: 12,
          padding: 20,
          marginBottom: 24,
          display: "grid",
          gap: 12,
        }}
      >
        <label style={{ fontSize: 13 }}>
          Project (must be approved)
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            style={{ width: "100%", marginTop: 6, padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} [{p.status}]
              </option>
            ))}
          </select>
        </label>

        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 13 }}>
          {(["youtube", "tiktok", "instagram", "linkedin"] as const).map((p) => (
            <label key={p} style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <input
                type="checkbox"
                checked={platforms.includes(p)}
                onChange={() => togglePlatform(p)}
              />
              {p.toUpperCase()}
            </label>
          ))}
        </div>

        <input
          type="datetime-local"
          value={scheduledAt}
          onChange={(e) => setScheduledAt(e.target.value)}
          style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
        />

        <button
          type="submit"
          disabled={!projectId || platforms.length === 0 || loading}
          data-testid="schedule-publish-btn"
          style={{
            background: projectId && !loading ? "#10b981" : "#3f3f46",
            color: "#09090b",
            padding: "11px 16px",
            borderRadius: 8,
            fontWeight: 700,
            border: "none",
            cursor: projectId && !loading ? "pointer" : "not-allowed",
          }}
        >
          {loading ? "Publishing..." : "Schedule & Publish Approved Video"}
        </button>

        {status && (
          <p style={{ fontSize: 13, color: status.type === "ok" ? "#34d399" : "#fda4af", margin: 0 }}>{status.text}</p>
        )}
      </form>

      <div style={{ maxWidth: 640, display: "grid", gap: 10 }}>
        {projects.map((p) => (
          <div
            key={p.id}
            style={{
              background: "#111115",
              border: "1px solid #27272a",
              borderRadius: 10,
              padding: 14,
              display: "grid",
              gap: 4,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <strong>{p.title}</strong>
              <span style={{ fontSize: 12, color: p.status === "published" ? "#34d399" : "#818cf8" }}>
                {p.status}
              </span>
            </div>
            {p.variants[0]?.publishedPostUrl && (
              <div style={{ fontSize: 12, color: "#a1a1aa", wordBreak: "break-all" }}>
                Post URL: {p.variants[0].publishedPostUrl}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
