import Link from "next/link";

export default function DashboardPage() {
  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", padding: 32 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 32 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>SceneFlow Studio</h1>
          <p style={{ fontSize: 14, color: "#a1a1aa" }}>Dark-First Workspace — Phase 1 Scaffold</p>
        </div>
        <Link href="/" style={{ color: "#a1a1aa", fontSize: 14, textDecoration: "none" }}>
          ← Back to Landing
        </Link>
      </header>
      <div
        style={{
          border: "1px solid #27272a",
          background: "#111115",
          borderRadius: 12,
          padding: 24,
        }}
      >
        <p style={{ color: "#e4e4e7", fontSize: 15, marginBottom: 16 }}>
          Ready for Phase 1 implementation: Library Characters (Flux+PuLID), Voice Router, and Remotion 9:16 Timeline.
        </p>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Link
            href="/projects/new"
            style={{
              display: "inline-block",
              background: "#10b981",
              color: "#09090b",
              padding: "9px 14px",
              borderRadius: 8,
              fontSize: 14,
              fontWeight: 700,
              textDecoration: "none",
            }}
          >
            + New Project (Brief Composer)
          </Link>
          <Link
            href="/library/characters"
            style={{
              display: "inline-block",
              background: "#6366f1",
              color: "#ffffff",
              padding: "9px 14px",
              borderRadius: 8,
              fontSize: 14,
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            Open Library Characters →
          </Link>
          <Link
            href="/library/brand"
            style={{
              display: "inline-block",
              background: "#18181b",
              border: "1px solid #3f3f46",
              color: "#fafafa",
              padding: "9px 14px",
              borderRadius: 8,
              fontSize: 14,
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            Brand Kit &amp; C2PA →
          </Link>
          <Link
            href="/analytics"
            style={{
              display: "inline-block",
              background: "#18181b",
              border: "1px solid #3f3f46",
              color: "#fafafa",
              padding: "9px 14px",
              borderRadius: 8,
              fontSize: 14,
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            Analytics &amp; Retention →
          </Link>
          <Link
            href="/settings/team"
            style={{
              display: "inline-block",
              background: "#18181b",
              border: "1px solid #3f3f46",
              color: "#fafafa",
              padding: "9px 14px",
              borderRadius: 8,
              fontSize: 14,
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            Team &amp; RBAC →
          </Link>
          <Link
            href="/settings/integrations"
            style={{
              display: "inline-block",
              background: "#18181b",
              border: "1px solid #3f3f46",
              color: "#fafafa",
              padding: "9px 14px",
              borderRadius: 8,
              fontSize: 14,
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            Social Integrations →
          </Link>
          <Link
            href="/calendar"
            style={{
              display: "inline-block",
              background: "#18181b",
              border: "1px solid #3f3f46",
              color: "#fafafa",
              padding: "9px 14px",
              borderRadius: 8,
              fontSize: 14,
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            Content Calendar →
          </Link>
          <Link
            href="/automations"
            style={{
              display: "inline-block",
              background: "#18181b",
              border: "1px solid #3f3f46",
              color: "#fafafa",
              padding: "9px 14px",
              borderRadius: 8,
              fontSize: 14,
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            Automations &amp; RSS →
          </Link>
          <Link
            href="/settings/billing"
            style={{
              display: "inline-block",
              background: "#18181b",
              border: "1px solid #3f3f46",
              color: "#fafafa",
              padding: "9px 14px",
              borderRadius: 8,
              fontSize: 14,
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            Billing &amp; Credits →
          </Link>
        </div>
      </div>
    </div>
  );
}
