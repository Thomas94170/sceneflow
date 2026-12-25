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
  const [workspaceQuery, setWorkspaceQuery] = useState("");
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState("");
  const [sessionUserId, setSessionUserId] = useState("");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function fetchWorkspaces(query = "") {
    setLoading(true);
    setError(null);
    try {
      const session = readClientSession();
      if (session.userId) setSessionUserId(session.userId);

      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      const res = await fetch(`/api/workspaces?${params.toString()}`);
      const data = (await res.json()) as { workspaces?: WorkspaceOption[]; error?: string };
      if (!res.ok) {
        setError(data.error ?? "Impossible de charger les workspaces");
        setWorkspaces([]);
        onSelect(null);
        return;
      }
      const list = data.workspaces ?? [];
      setWorkspaces(list);

      const preferred =
        (session.workspaceId && list.find((w) => w.id === session.workspaceId)) || list[0] || null;
      if (preferred) {
        setSelectedWorkspaceId(preferred.id);
        saveClientSession({
          workspaceId: preferred.id,
          workspaceName: preferred.name,
          userId: preferred.userId,
        });
        onSelect({
          workspaceId: preferred.id,
          workspaceName: preferred.name,
          userId: preferred.userId,
          planTier: preferred.planTier,
        });
      } else {
        setSelectedWorkspaceId("");
        onSelect(null);
      }
    } catch {
      setError("Erreur réseau lors du chargement des workspaces");
      setWorkspaces([]);
      onSelect(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchWorkspaces();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onCreateWorkspace(e: React.FormEvent) {
    e.preventDefault();
    if (!sessionUserId || !newWorkspaceName.trim() || creating) return;
    setError(null);
    setCreating(true);
    try {
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newWorkspaceName.trim(),
          playbookType: "creator",
          ownerUserId: sessionUserId,
        }),
      });
      const data = (await res.json()) as { workspace?: { id: string; name: string }; error?: string };
      if (!res.ok || !data.workspace) {
        setError(data.error ?? "Impossible de créer le workspace");
        return;
      }
      saveClientSession({ workspaceId: data.workspace.id, workspaceName: data.workspace.name });
      setNewWorkspaceName("");
      setWorkspaceQuery("");
      await fetchWorkspaces();
    } catch {
      setError("Erreur réseau lors de la création du workspace");
    } finally {
      setCreating(false);
    }
  }

  return (
    <section
      style={{
        maxWidth: 560,
        background: "#111115",
        border: "1px solid #27272a",
        borderRadius: 12,
        padding: 20,
        marginBottom: 20,
        display: "grid",
        gap: 10,
      }}
    >
      <label style={{ fontSize: 13, fontWeight: 600, color: "#d4d4d8" }}>
        Workspace (recherche par nom)
      </label>
      <div style={{ display: "flex", gap: 8 }}>
        <input
          placeholder="Rechercher un workspace par nom..."
          value={workspaceQuery}
          onChange={(e) => setWorkspaceQuery(e.target.value)}
          style={{
            flex: 1,
            padding: 10,
            borderRadius: 8,
            border: "1px solid #3f3f46",
            background: "#18181b",
            color: "#fafafa",
          }}
        />
        <button
          type="button"
          onClick={() => void fetchWorkspaces(workspaceQuery)}
          style={{
            padding: "10px 14px",
            borderRadius: 8,
            border: "1px solid #3f3f46",
            background: "#18181b",
            color: "#fafafa",
            cursor: "pointer",
          }}
        >
          Rechercher
        </button>
      </div>

      {loading ? (
        <p style={{ fontSize: 13, color: "#a1a1aa" }}>Chargement des workspaces...</p>
      ) : workspaces.length > 0 ? (
        <select
          value={selectedWorkspaceId}
          onChange={(e) => {
            const id = e.target.value;
            setSelectedWorkspaceId(id);
            const found = workspaces.find((w) => w.id === id) ?? null;
            if (found) {
              saveClientSession({ workspaceId: found.id, workspaceName: found.name, userId: found.userId });
              onSelect({ workspaceId: found.id, workspaceName: found.name, userId: found.userId, planTier: found.planTier });
            } else {
              onSelect(null);
            }
          }}
          style={{
            padding: 10,
            borderRadius: 8,
            border: "1px solid #3f3f46",
            background: "#18181b",
            color: "#fafafa",
          }}
        >
          {workspaces.map((ws) => (
            <option key={ws.id} value={ws.id}>
              {ws.name} ({ws.playbookType})
            </option>
          ))}
        </select>
      ) : (
        <div style={{ padding: 12, borderRadius: 8, background: "#18181b", border: "1px solid #27272a" }}>
          <p style={{ fontSize: 13, color: "#d4d4d8", marginBottom: 10 }}>
            Aucun workspace trouvé{workspaceQuery ? ` pour « ${workspaceQuery} »` : ""}.
          </p>
          {sessionUserId ? (
            <form onSubmit={onCreateWorkspace} style={{ display: "flex", gap: 8 }}>
              <input
                placeholder="Nom du nouveau workspace"
                value={newWorkspaceName}
                onChange={(e) => setNewWorkspaceName(e.target.value)}
                required
                style={{
                  flex: 1,
                  padding: 8,
                  borderRadius: 8,
                  border: "1px solid #3f3f46",
                  background: "#09090b",
                  color: "#fafafa",
                }}
              />
              <button
                type="submit"
                style={{
                  background: "#6366f1",
                  color: "#ffffff",
                  padding: "8px 14px",
                  borderRadius: 8,
                  fontWeight: 600,
                  border: "none",
                  cursor: "pointer",
                }}
              >
                Créer
              </button>
            </form>
          ) : (
            <Link href="/signup" style={{ color: "#818cf8", fontSize: 13, fontWeight: 600 }}>
              Créer un compte et un workspace →
            </Link>
          )}
          {error && <p style={{ fontSize: 12, color: "#f43f5e", marginTop: 8 }}>{error}</p>}
        </div>
      )}
    </section>
  );
}
