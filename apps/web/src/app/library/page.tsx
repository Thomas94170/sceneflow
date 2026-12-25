import Link from "next/link";

export default function LibraryOverviewPage() {
  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", padding: "36px 32px" }}>
      <div style={{ maxWidth: 960, margin: "0 auto", display: "grid", gap: 20 }}>
        <header>
          <h1 style={{ fontSize: 28, fontWeight: 700, margin: 0 }}>Library</h1>
          <p style={{ fontSize: 13, color: "#a1a1aa", margin: "4px 0 0" }}>
            Your workspace-isolated assets, avatars, voices, brand kit, and templates.
          </p>
        </header>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 14 }}>
          <Link href="/library/characters" style={cardStyle}>
            <strong style={{ fontSize: 15 }}>Avatars</strong>
            <span style={{ fontSize: 12, color: "#a1a1aa" }}>Create &amp; manage your verified avatars</span>
          </Link>
          <Link href="/library/voices" style={cardStyle}>
            <strong style={{ fontSize: 15 }}>Voices</strong>
            <span style={{ fontSize: 12, color: "#a1a1aa" }}>10 starter voices + your cloned voices</span>
          </Link>
          <Link href="/library/brand" style={cardStyle}>
            <strong style={{ fontSize: 15 }}>Brand Kit</strong>
            <span style={{ fontSize: 12, color: "#a1a1aa" }}>Colors, fonts, and watermark</span>
          </Link>
          <Link href="/sessions" style={cardStyle}>
            <strong style={{ fontSize: 15 }}>Projects</strong>
            <span style={{ fontSize: 12, color: "#a1a1aa" }}>All video projects in this workspace</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

const cardStyle: React.CSSProperties = {
  padding: 18,
  borderRadius: 12,
  border: "1px solid #27272a",
  background: "#121216",
  color: "#fafafa",
  textDecoration: "none",
  display: "grid",
  gap: 6,
};
