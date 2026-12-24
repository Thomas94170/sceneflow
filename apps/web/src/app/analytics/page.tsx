"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { WorkspaceSelector, type SelectedWorkspace } from "@/components/WorkspaceSelector";

interface ProjectItem {
  id: string;
  title: string;
}

interface VariantItem {
  id: string;
  variantLabel: string | null;
  format: string;
  isWinner: boolean;
}

interface RetentionPoint {
  second: number;
  retentionPct: number;
}

interface RetentionRecord {
  id: string;
  platform: string;
  sourceType: string;
  retentionCurveJson: RetentionPoint[];
  views: number;
  avgWatchTimeSec: number;
}

interface DirectorRuleItem {
  id: string;
  source: string;
  ruleText: string;
  isActive: boolean;
}

export default function AnalyticsPage() {
  const [selected, setSelected] = useState<SelectedWorkspace | null>(null);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [projectId, setProjectId] = useState("");
  const [variants, setVariants] = useState<VariantItem[]>([]);
  const [variantId, setVariantId] = useState("");
  const [platform, setPlatform] = useState<"youtube" | "tiktok" | "instagram" | "linkedin">("youtube");
  const [sourceType, setSourceType] = useState<"oauth_api" | "screenshot_vision">("oauth_api");
  const [retentionRows, setRetentionRows] = useState<RetentionRecord[]>([]);
  const [rules, setRules] = useState<DirectorRuleItem[]>([]);
  const [ruleText, setRuleText] = useState("Open with a visual pattern interrupt in the first 2.5 seconds.");
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!selected) return;
    const qs = new URLSearchParams({ workspaceId: selected.workspaceId, userId: selected.userId });
    fetch(`/api/projects?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { projects?: ProjectItem[] } | null) => {
        const list = data?.projects ?? [];
        setProjects(list);
        setProjectId(list[0]?.id ?? "");
      })
      .catch(() => setProjects([]));

    fetch(`/api/director-rules?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { rules?: DirectorRuleItem[] } | null) => {
        setRules(data?.rules ?? []);
      })
      .catch(() => setRules([]));
  }, [selected]);

  useEffect(() => {
    if (!selected || !projectId) {
      setVariants([]);
      setVariantId("");
      return;
    }
    const qs = new URLSearchParams({ workspaceId: selected.workspaceId, userId: selected.userId });
    fetch(`/api/projects/${encodeURIComponent(projectId)}?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { variants?: VariantItem[] } | null) => {
        const list = data?.variants ?? [];
        setVariants(list);
        setVariantId(list[0]?.id ?? "");
      })
      .catch(() => setVariants([]));
  }, [selected, projectId]);

  useEffect(() => {
    if (!selected || !variantId) {
      setRetentionRows([]);
      return;
    }
    const qs = new URLSearchParams({
      workspaceId: selected.workspaceId,
      userId: selected.userId,
      variantId,
    });
    fetch(`/api/analytics?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { retention?: RetentionRecord[] } | null) => {
        setRetentionRows(data?.retention ?? []);
      })
      .catch(() => setRetentionRows([]));
  }, [selected, variantId]);

  async function onImportRetention() {
    if (!selected || !variantId || loading) return;
    setLoading(true);
    setStatus(null);
    try {
      const res = await fetch("/api/analytics/import-screenshot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: selected.workspaceId,
          userId: selected.userId,
          variantId,
          platform,
          sourceType,
          idempotencyKey: `${variantId}-${platform}-${sourceType}-${Date.now()}`,
        }),
      });
      const data = (await res.json()) as { retention?: RetentionRecord; error?: string };
      if (!res.ok || !data.retention) {
        setStatus({ type: "error", text: data.error ?? "Retention import failed" });
        return;
      }
      setRetentionRows((prev) => [data.retention!, ...prev]);
      setStatus({ type: "ok", text: "Retention curve imported and overlaid on timeline." });
    } catch {
      setStatus({ type: "error", text: "Network error importing retention." });
    } finally {
      setLoading(false);
    }
  }

  async function onPromoteWinner() {
    if (!selected || !projectId || !variantId || !ruleText.trim() || loading) return;
    setLoading(true);
    setStatus(null);
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/ab-hooks/winner`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: selected.workspaceId,
          userId: selected.userId,
          variantId,
          ruleText: ruleText.trim(),
        }),
      });
      const data = (await res.json()) as { rule?: DirectorRuleItem; error?: string };
      if (!res.ok || !data.rule) {
        setStatus({ type: "error", text: data.error ?? "Failed to promote winner" });
        return;
      }
      setVariants((prev) => prev.map((v) => ({ ...v, isWinner: v.id === variantId })));
      setRules((prev) => [data.rule!, ...prev]);
      setStatus({ type: "ok", text: "Winning hook promoted and rule added to Director!" });
    } catch {
      setStatus({ type: "error", text: "Network error promoting winner." });
    } finally {
      setLoading(false);
    }
  }

  async function onToggleRule(rule: DirectorRuleItem) {
    if (!selected) return;
    try {
      const res = await fetch("/api/director-rules", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: selected.workspaceId,
          userId: selected.userId,
          ruleId: rule.id,
          isActive: !rule.isActive,
        }),
      });
      const data = (await res.json()) as { rule?: DirectorRuleItem };
      if (res.ok && data.rule) {
        setRules((prev) => prev.map((r) => (r.id === rule.id ? data.rule! : r)));
      }
    } catch {
      // Ignore toggle error
    }
  }

  const activeCurve = retentionRows[0]?.retentionCurveJson ?? [];
  const svgPoints = activeCurve
    .map((pt) => {
      const x = Math.min(380, Math.max(20, 20 + (pt.second / 15) * 360));
      const y = Math.min(130, Math.max(10, 130 - (pt.retentionPct / 100) * 115));
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", padding: 32 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>Analytics — Retention Curve &amp; Director Loop</h1>
          <p style={{ fontSize: 14, color: "#a1a1aa" }}>
            Import YouTube OAuth or Vision screenshot retention curves and promote winning hooks into Director rules.
          </p>
        </div>
        <Link href="/dashboard" style={{ color: "#a1a1aa", fontSize: 14, textDecoration: "none" }}>
          ← Back to Studio
        </Link>
      </header>

      <WorkspaceSelector onSelect={setSelected} />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 24, maxWidth: 1120 }}>
        <section
          style={{
            background: "#111115",
            border: "1px solid #27272a",
            borderRadius: 12,
            padding: 20,
            display: "grid",
            gap: 12,
            alignContent: "start",
          }}
        >
          <label style={{ fontSize: 13 }}>
            Project
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              style={{ width: "100%", marginTop: 6, padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.title}</option>
              ))}
            </select>
          </label>

          <label style={{ fontSize: 13 }}>
            Variant
            <select
              value={variantId}
              onChange={(e) => setVariantId(e.target.value)}
              style={{ width: "100%", marginTop: 6, padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
            >
              {variants.map((v) => (
                <option key={v.id} value={v.id}>
                  Variant {v.variantLabel ?? "A"} ({v.format}) {v.isWinner ? "★ Winner" : ""}
                </option>
              ))}
            </select>
          </label>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <select
              value={platform}
              onChange={(e) => setPlatform(e.target.value as typeof platform)}
              style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
            >
              <option value="youtube">YouTube</option>
              <option value="tiktok">TikTok</option>
              <option value="instagram">Instagram</option>
              <option value="linkedin">LinkedIn</option>
            </select>
            <select
              value={sourceType}
              onChange={(e) => setSourceType(e.target.value as typeof sourceType)}
              style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
            >
              <option value="oauth_api">YouTube OAuth Sync</option>
              <option value="screenshot_vision">Vision Screenshot Import</option>
            </select>
          </div>

          <button
            type="button"
            disabled={!variantId || loading}
            data-testid="import-retention-btn"
            onClick={onImportRetention}
            style={{
              background: variantId && !loading ? "#6366f1" : "#3f3f46",
              color: "#ffffff",
              padding: "10px 14px",
              borderRadius: 8,
              fontWeight: 600,
              border: "none",
              cursor: variantId && !loading ? "pointer" : "not-allowed",
            }}
          >
            {loading ? "Syncing..." : "Import Retention Curve"}
          </button>

          <div style={{ borderTop: "1px solid #27272a", paddingTop: 12, display: "grid", gap: 8 }}>
            <label style={{ fontSize: 13 }}>
              Promote Winner → Director Rule
              <textarea
                value={ruleText}
                onChange={(e) => setRuleText(e.target.value)}
                rows={2}
                style={{ width: "100%", marginTop: 6, padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
              />
            </label>
            <button
              type="button"
              disabled={!variantId || loading}
              data-testid="promote-winner-btn"
              onClick={onPromoteWinner}
              style={{
                background: variantId && !loading ? "#10b981" : "#3f3f46",
                color: "#09090b",
                padding: "10px 14px",
                borderRadius: 8,
                fontWeight: 700,
                border: "none",
                cursor: variantId && !loading ? "pointer" : "not-allowed",
              }}
            >
              Mark Variant as Winner &amp; Add Rule
            </button>
          </div>

          {status && (
            <p style={{ fontSize: 13, color: status.type === "ok" ? "#34d399" : "#fda4af" }}>{status.text}</p>
          )}
        </section>

        <section style={{ display: "grid", gap: 16, alignContent: "start" }}>
          <div
            data-testid="retention-curve-chart"
            style={{
              background: "#111115",
              border: "1px solid #27272a",
              borderRadius: 12,
              padding: 20,
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 10 }}>
              Timeline Retention Overlay (0s–15s)
            </div>
            {activeCurve.length > 0 ? (
              <svg viewBox="0 0 400 150" style={{ width: "100%", height: 160, background: "#09090b", borderRadius: 8 }}>
                <rect x="20" y="10" width="72" height="120" fill="#6366f122" />
                <text x="24" y="24" fill="#818cf8" fontSize="10">INTRO 0–3s</text>
                <polyline
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="3"
                  points={svgPoints}
                />
              </svg>
            ) : (
              <p style={{ fontSize: 13, color: "#a1a1aa" }}>
                No retention curve imported yet for this variant.
              </p>
            )}
          </div>

          <div
            style={{
              background: "#111115",
              border: "1px solid #27272a",
              borderRadius: 12,
              padding: 20,
              display: "grid",
              gap: 8,
            }}
          >
            <div style={{ fontSize: 14, fontWeight: 700 }}>Active Director Rules ({rules.length})</div>
            {rules.map((r) => (
              <div
                key={r.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  padding: 10,
                  borderRadius: 8,
                  background: "#18181b",
                  border: "1px solid #27272a",
                  fontSize: 13,
                }}
              >
                <div>
                  <span style={{ fontSize: 11, color: "#818cf8", marginRight: 6 }}>[{r.source}]</span>
                  <span style={{ color: r.isActive ? "#fafafa" : "#71717a" }}>{r.ruleText}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void onToggleRule(r)}
                  style={{
                    fontSize: 11,
                    padding: "4px 8px",
                    borderRadius: 6,
                    border: "1px solid #3f3f46",
                    background: "#09090b",
                    color: r.isActive ? "#34d399" : "#a1a1aa",
                    cursor: "pointer",
                  }}
                >
                  {r.isActive ? "Active" : "Paused"}
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
