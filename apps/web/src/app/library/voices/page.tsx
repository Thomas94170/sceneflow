import Link from "next/link";

export default function LibraryVoicesPlaceholderPage() {
  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", padding: "36px 32px" }}>
      <div style={{ maxWidth: 860, margin: "0 auto", display: "grid", gap: 16 }}>
        <h1 style={{ fontSize: 28, fontWeight: 700, margin: 0 }}>Voices</h1>
        <p style={{ fontSize: 13, color: "#a1a1aa", margin: 0 }}>
          Full Voices Library (10 starter voices in EN/FR/AR/ZH/ES + custom voice cloning) arrives in Ticket 20.
        </p>
        <div>
          <Link href="/library/characters" style={{ color: "#38bdf8", fontSize: 13, fontWeight: 600 }}>
            Create an Avatar with Voice Reference →
          </Link>
        </div>
      </div>
    </div>
  );
}
