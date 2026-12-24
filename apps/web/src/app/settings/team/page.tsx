"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { WorkspaceSelector, type SelectedWorkspace } from "@/components/WorkspaceSelector";

interface TeamMember {
  id: string;
  userId: string;
  role: "admin" | "creator" | "reviewer" | "client";
}

export default function TeamSettingsPage() {
  const [selected, setSelected] = useState<SelectedWorkspace | null>(null);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [targetUserId, setTargetUserId] = useState("");
  const [role, setRole] = useState<TeamMember["role"]>("reviewer");
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!selected) return;
    const qs = new URLSearchParams({ workspaceId: selected.workspaceId, userId: selected.userId });
    fetch(`/api/workspaces/team?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { members?: TeamMember[] } | null) => setMembers(data?.members ?? []))
      .catch(() => setMembers([]));
  }, [selected]);

  async function onAddMember(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !targetUserId.trim()) return;
    setStatus(null);
    const res = await fetch("/api/workspaces/team", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workspaceId: selected.workspaceId,
        actorUserId: selected.userId,
        targetUserId: targetUserId.trim(),
        role,
      }),
    });
    const data = (await res.json()) as { member?: TeamMember; error?: string };
    if (!res.ok || !data.member) {
      setStatus(data.error ?? "Failed to update role");
      return;
    }
    setMembers((prev) => {
      const rest = prev.filter((m) => m.userId !== data.member!.userId);
      return [...rest, data.member!];
    });
    setTargetUserId("");
    setStatus("Team member role saved.");
  }

  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", padding: 32 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>Settings — Team &amp; RBAC</h1>
          <p style={{ fontSize: 14, color: "#a1a1aa" }}>
            Manage workspace roles: admin, creator, reviewer, and client.
          </p>
        </div>
        <Link href="/dashboard" style={{ color: "#a1a1aa", fontSize: 14, textDecoration: "none" }}>
          ← Back to Studio
        </Link>
      </header>

      <WorkspaceSelector onSelect={setSelected} />

      <form
        onSubmit={onAddMember}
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
        <input
          placeholder="Member User ID or Email"
          value={targetUserId}
          onChange={(e) => setTargetUserId(e.target.value)}
          required
          style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
        />
        <select
          value={role}
          onChange={(e) => setRole(e.target.value as TeamMember["role"])}
          style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
        >
          <option value="admin">Admin</option>
          <option value="creator">Creator</option>
          <option value="reviewer">Reviewer</option>
          <option value="client">Client</option>
        </select>
        <button
          type="submit"
          disabled={!selected}
          style={{
            background: selected ? "#6366f1" : "#3f3f46",
            color: "#ffffff",
            padding: "10px 14px",
            borderRadius: 8,
            fontWeight: 600,
            border: "none",
            cursor: selected ? "pointer" : "not-allowed",
          }}
        >
          Assign Role
        </button>
        {status && <p style={{ fontSize: 13, color: "#34d399", margin: 0 }}>{status}</p>}
      </form>

      <div style={{ maxWidth: 560, display: "grid", gap: 8 }}>
        {members.map((m) => (
          <div
            key={m.id}
            style={{
              background: "#111115",
              border: "1px solid #27272a",
              borderRadius: 8,
              padding: 12,
              display: "flex",
              justifyContent: "space-between",
              fontSize: 13,
            }}
          >
            <span>{m.userId}</span>
            <strong style={{ color: "#818cf8" }}>{m.role}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}
