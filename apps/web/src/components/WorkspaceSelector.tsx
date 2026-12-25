"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { readClientSession, saveClientSession } from "@/lib/client-session";

export interface SelectedWorkspace {
  workspaceId: string;
  workspaceName: string;
  userId: string;
  planTier?: "starter" | "growth" | "agency";
}

interface WorkspaceOption {
  id: string;
  name: string;
  playbookType: string;
  planTier?: "starter" | "growth" | "agency";
  userId: string;
}

interface WorkspaceSelectorProps {
  onSelect: (selected: SelectedWorkspace | null) => void;
}

export function WorkspaceSelector({ onSelect }: WorkspaceSelectorProps) {
  const [workspaces, setWorkspaces] = useState<WorkspaceOption[]>([]);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState("");
  const [sessionUserId, setSessionUserId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadOwnedWorkspaces() {
      setLoading(true);
      setError(null);
      try {
        const session = readClientSession();
        if (!session.userId) {
          if (!active) return;
          setSessionUserId("");
          setWorkspaces([]);
          onSelect(null);
          return;
        }
        setSessionUserId(session.userId);

        const params = new URLSearchParams({ userId: session.userId });
        const res = await fetch(`/api/workspaces?${params.toString()}`);
        const data = (await res.json()) as { workspaces?: WorkspaceOption[]; error?: string };
        if (!res.ok) {
          if (!active) return;
          setError(data.error ?? "Unable to load studio workspace");
          setWorkspaces([]);
          onSelect(null);
          return;
        }
        const list = data.workspaces ?? [];
        if (!active) return;
        setWorkspaces(list);

        const preferred =
          (session.workspaceId && list.find((w) => w.id === session.workspaceId)) || list[0] || null;
        if (preferred) {
          setSelectedWorkspaceId(preferred.id);
          saveClientSession({
            workspaceId: preferred.id,
            workspaceName: preferred.name,
            userId: session.userId,
          });
          onSelect({
            workspaceId: preferred.id,
            workspaceName: preferred.name,
            userId: session.userId,
            planTier: preferred.planTier,
          });
        } else {
          setSelectedWorkspaceId("");
          onSelect(null);
        }
      } catch {
        if (!active) return;
        setError("Network error while loading studio workspace");
        setWorkspaces([]);
        onSelect(null);
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadOwnedWorkspaces();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleChange(id: string) {
    setSelectedWorkspaceId(id);
    const found = workspaces.find((w) => w.id === id);
    if (found && sessionUserId) {
      saveClientSession({ workspaceId: found.id, workspaceName: found.name, userId: sessionUserId });
      onSelect({
        workspaceId: found.id,
        workspaceName: found.name,
        userId: sessionUserId,
        planTier: found.planTier,
      });
    }
  }

  const current = workspaces.find((w) => w.id === selectedWorkspaceId);

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        flexWrap: "wrap",
        padding: "10px 14px",
        borderRadius: 10,
        background: "#111115",
        border: "1px solid #27272a",
        marginBottom: 16,
        fontSize: 13,
      }}
    >
      {loading ? (
        <span style={{ color: "#a1a1aa" }}>Loading your studio...</span>
      ) : !sessionUserId ? (
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ color: "#fbbf24" }}>Sign in to access your studio.</span>
          <Link href="/login" style={{ color: "#818cf8", fontWeight: 600 }}>
            Sign in →
          </Link>
        </div>
      ) : error ? (
        <span style={{ color: "#fda4af" }}>{error}</span>
      ) : current ? (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{ color: "#a1a1aa" }}>Studio:</span>
          {workspaces.length > 1 ? (
            <select
              value={selectedWorkspaceId}
              onChange={(e) => handleChange(e.target.value)}
              style={{
                padding: "4px 8px",
                borderRadius: 6,
                border: "1px solid #3f3f46",
                background: "#18181b",
                color: "#fafafa",
                fontWeight: 600,
              }}
            >
              {workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.planTier ?? "starter"})
                </option>
              ))}
            </select>
          ) : (
            <strong style={{ color: "#fafafa" }}>{current.name}</strong>
          )}
          <span
            style={{
              fontSize: 11,
              padding: "2px 8px",
              borderRadius: 999,
              background: "#1e1b4b",
              color: "#a5b4fc",
              fontWeight: 600,
              textTransform: "uppercase",
            }}
          >
            {current.planTier ?? "starter"}
          </span>
        </div>
      ) : (
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ color: "#a1a1aa" }}>No studio found for your account.</span>
          <Link href="/signup" style={{ color: "#818cf8", fontWeight: 600 }}>
            Choose a plan →
          </Link>
        </div>
      )}

      <div style={{ display: "flex", gap: 12, fontSize: 12 }}>
        <Link href="/dashboard" style={{ color: "#a1a1aa", textDecoration: "none" }}>
          Home
        </Link>
        <Link href="/library/characters" style={{ color: "#a1a1aa", textDecoration: "none" }}>
          Avatars
        </Link>
        <Link href="/projects/new" style={{ color: "#a1a1aa", textDecoration: "none" }}>
          New Video
        </Link>
        <Link href="/settings/billing" style={{ color: "#a1a1aa", textDecoration: "none" }}>
          Billing
        </Link>
      </div>
    </div>
  );
}
