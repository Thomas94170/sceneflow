"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { WorkspaceSelector, type SelectedWorkspace } from "@/components/WorkspaceSelector";

interface DashboardProject {
  id: string;
  title: string;
  status: string;
}

export default function DashboardPage() {
  const [selected, setSelected] = useState<SelectedWorkspace | null>(null);
  const [creditBalance, setCreditBalance] = useState<number | null>(null);
  const [characterCount, setCharacterCount] = useState(0);
  const [projects, setProjects] = useState<DashboardProject[]>([]);

  useEffect(() => {
    if (!selected) {
      setCreditBalance(null);
      setCharacterCount(0);
      setProjects([]);
      return;
    }
    const qs = new URLSearchParams({
      workspaceId: selected.workspaceId,
      userId: selected.userId,
    });

    fetch(`/api/billing?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { creditBalance?: number } | null) => {
        if (typeof d?.creditBalance === "number") setCreditBalance(d.creditBalance);
      })
      .catch(() => {});

    fetch(`/api/library/characters?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { characters?: Array<{ id: string }> } | null) => {
        setCharacterCount(d?.characters?.length ?? 0);
      })
      .catch(() => {});

    fetch(`/api/projects?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { projects?: DashboardProject[] } | null) => {
        setProjects(d?.projects ?? []);
      })
      .catch(() => {});
  }, [selected]);

  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", padding: 32 }}>
      <div style={{ maxWidth: 1080, margin: "0 auto" }}>
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20, flexWrap: "wrap", gap: 12 }}>
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 700, margin: 0 }}>SceneFlow Studio</h1>
            <p style={{ fontSize: 13, color: "#a1a1aa", margin: "4px 0 0" }}>
              {selected
                ? `${selected.workspaceName} · ${creditBalance !== null ? `${creditBalance} credits` : "Loading credits..."}`
                : "Sign in to start creating high-retention AI videos."}
            </p>
          </div>
          <nav style={{ display: "flex", gap: 14, fontSize: 13, alignItems: "center", flexWrap: "wrap" }}>
            <Link href="/analytics" style={{ color: "#a1a1aa", textDecoration: "none" }}>Analytics</Link>
            <Link href="/calendar" style={{ color: "#a1a1aa", textDecoration: "none" }}>Calendar</Link>
            <Link href="/automations" style={{ color: "#a1a1aa", textDecoration: "none" }}>Automations</Link>
            <Link href="/settings/team" style={{ color: "#a1a1aa", textDecoration: "none" }}>Team</Link>
            <Link href="/settings/integrations" style={{ color: "#a1a1aa", textDecoration: "none" }}>Integrations</Link>
            <Link href="/settings/billing" style={{ color: "#34d399", textDecoration: "none", fontWeight: 600 }}>Billing</Link>
          </nav>
        </header>

        <WorkspaceSelector onSelect={setSelected} />

        <section
          data-testid="guided-funnel-checklist"
          style={{
            border: "1px solid #27272a",
            background: "#111115",
            borderRadius: 14,
            padding: 24,
            marginBottom: 24,
            display: "grid",
            gap: 16,
          }}
        >
          <div>
            <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>Your 3-Step Video Launch</h2>
            <p style={{ fontSize: 13, color: "#a1a1aa", margin: "4px 0 0" }}>
              Follow these steps in order to go from avatar setup to your first rendered video.
            </p>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
            <Link
              href="/library/characters"
              style={{
                padding: 16,
                borderRadius: 10,
                border: characterCount > 0 ? "1px solid #10b981" : "1.5px solid #6366f1",
                background: "#18181b",
                color: "#fafafa",
                textDecoration: "none",
                display: "grid",
                gap: 6,
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 700, color: characterCount > 0 ? "#34d399" : "#818cf8" }}>
                {characterCount > 0 ? `✓ STEP 1 DONE (${characterCount} Avatar)` : "STEP 1 · REQUIRED"}
              </span>
              <strong style={{ fontSize: 15 }}>Create your Avatar</strong>
              <span style={{ fontSize: 12, color: "#a1a1aa" }}>
                Upload your photo + voice &amp; record 5–15s consent.
              </span>
            </Link>

            <Link
              href="/library/brand"
              style={{
                padding: 16,
                borderRadius: 10,
                border: "1px solid #27272a",
                background: "#18181b",
                color: "#fafafa",
                textDecoration: "none",
                display: "grid",
                gap: 6,
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 700, color: "#a1a1aa" }}>STEP 2 · OPTIONAL</span>
              <strong style={{ fontSize: 15 }}>Set Brand Kit &amp; C2PA</strong>
              <span style={{ fontSize: 12, color: "#a1a1aa" }}>
                Colors, multilingual fonts, and content credentials.
              </span>
            </Link>

            <Link
              href="/projects/new"
              style={{
                padding: 16,
                borderRadius: 10,
                border: projects.length > 0 ? "1px solid #10b981" : "1.5px solid #10b981",
                background: "#18181b",
                color: "#fafafa",
                textDecoration: "none",
                display: "grid",
                gap: 6,
              }}
            >
              <span style={{ fontSize: 12, fontWeight: 700, color: "#34d399" }}>
                {projects.length > 0 ? `✓ STEP 3 (${projects.length} Project)` : "STEP 3 · CREATE VIDEO"}
              </span>
              <strong style={{ fontSize: 15 }}>Create &amp; Render Video</strong>
              <span style={{ fontSize: 12, color: "#a1a1aa" }}>
                Write your script, add B-rolls/sources, and export MP4.
              </span>
            </Link>
          </div>
        </section>

        <section
          style={{
            border: "1px solid #27272a",
            background: "#111115",
            borderRadius: 14,
            padding: 20,
            display: "grid",
            gap: 12,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <strong style={{ fontSize: 15 }}>Your Video Projects ({projects.length})</strong>
            <Link
              href="/projects/new"
              style={{
                background: "#10b981",
                color: "#09090b",
                padding: "7px 12px",
                borderRadius: 8,
                fontSize: 12,
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              + New Video
            </Link>
          </div>
          {projects.length === 0 ? (
            <p style={{ fontSize: 13, color: "#71717a", margin: 0 }}>
              No videos yet. Start with Step 1 (Avatar) or click + New Video.
            </p>
          ) : (
            <div style={{ display: "grid", gap: 8 }}>
              {projects.map((p) => (
                <div
                  key={p.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "10px 12px",
                    borderRadius: 8,
                    background: "#18181b",
                    border: "1px solid #27272a",
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{p.title}</div>
                    <div style={{ fontSize: 11, color: "#a1a1aa" }}>Status: {p.status}</div>
                  </div>
                  <Link
                    href={`/projects/${encodeURIComponent(p.id)}/edit`}
                    style={{
                      padding: "6px 12px",
                      borderRadius: 6,
                      background: "#1e1b4b",
                      border: "1px solid #6366f1",
                      color: "#c7d2fe",
                      fontSize: 12,
                      fontWeight: 600,
                      textDecoration: "none",
                    }}
                  >
                    Open Studio →
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
