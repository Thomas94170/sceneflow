"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getAppById } from "@/lib/apps-catalog";
import { readClientSession } from "@/lib/client-session";
import type { SessionSummary } from "@/lib/sessions-handlers";

export default function SessionsPage() {
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");

  useEffect(() => {
    const session = readClientSession();
    if (!session.userId) {
      setLoading(false);
      return;
    }

    fetch(`/api/workspaces?userId=${encodeURIComponent(session.userId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { workspaces?: Array<{ id: string }> } | null) => {
        const list = d?.workspaces ?? [];
        const activeId =
          (session.workspaceId && list.find((w) => w.id === session.workspaceId)?.id) ||
          list[0]?.id;
        if (!activeId) {
          setLoading(false);
          return;
        }
        const qs = new URLSearchParams({ workspaceId: activeId, userId: session.userId! });
        return fetch(`/api/sessions?${qs.toString()}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((s: { sessions?: SessionSummary[] } | null) => {
            setSessions(s?.sessions ?? []);
          });
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const filtered = sessions.filter((s) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return s.title.toLowerCase().includes(q) || s.prompt.toLowerCase().includes(q);
  });

  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", padding: "36px 32px" }}>
      <div style={{ maxWidth: 960, margin: "0 auto", display: "grid", gap: 20 }}>
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div>
            <h1 style={{ fontSize: 28, fontWeight: 700, margin: 0 }}>Sessions</h1>
            <p style={{ fontSize: 13, color: "#a1a1aa", margin: "4px 0 0" }}>
              Every prompt and video draft created inside this workspace.
            </p>
          </div>
          <Link
            href="/dashboard"
            style={{
              padding: "8px 16px",
              borderRadius: 999,
              background: "linear-gradient(90deg, #38bdf8 0%, #6366f1 100%)",
              color: "#09090b",
              fontSize: 13,
              fontWeight: 700,
              textDecoration: "none",
            }}
          >
            + New video
          </Link>
        </header>

        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search sessions..."
          style={{
            padding: "9px 14px",
            borderRadius: 999,
            border: "1px solid #27272a",
            background: "#121216",
            color: "#fafafa",
            fontSize: 13,
            maxWidth: 320,
            outline: "none",
          }}
        />

        {loading ? (
          <p style={{ color: "#a1a1aa", fontSize: 13 }}>Loading sessions...</p>
        ) : filtered.length === 0 ? (
          <div
            style={{
              padding: 40,
              borderRadius: 14,
              border: "1px dashed #27272a",
              textAlign: "center",
              color: "#71717a",
              display: "grid",
              gap: 10,
            }}
          >
            <span>No sessions yet in this workspace.</span>
            <Link href="/dashboard" style={{ color: "#38bdf8", fontSize: 13, fontWeight: 600 }}>
              Create your first video →
            </Link>
          </div>
        ) : (
          <div style={{ display: "grid", gap: 10 }}>
            {filtered.map((s) => {
              const app = getAppById(s.appId);
              return (
                <Link
                  key={s.id}
                  href={`/projects/${s.projectId}/edit`}
                  style={{
                    padding: 16,
                    borderRadius: 12,
                    border: "1px solid #27272a",
                    background: "#121216",
                    color: "#fafafa",
                    textDecoration: "none",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                  }}
                >
                  <div style={{ display: "grid", gap: 4, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <strong style={{ fontSize: 14 }}>{s.title}</strong>
                      {app && (
                        <span
                          style={{
                            padding: "2px 7px",
                            borderRadius: 999,
                            background: "#18181b",
                            border: "1px solid #27272a",
                            fontSize: 11,
                            color: "#a1a1aa",
                          }}
                        >
                          {app.title}
                        </span>
                      )}
                      <span style={{ fontSize: 11, color: "#71717a" }}>{s.aspectRatio}</span>
                    </div>
                    <p
                      style={{
                        margin: 0,
                        fontSize: 12,
                        color: "#a1a1aa",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {s.prompt}
                    </p>
                  </div>
                  <span style={{ fontSize: 12, color: "#38bdf8", fontWeight: 600, flexShrink: 0 }}>
                    Open Editor →
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
