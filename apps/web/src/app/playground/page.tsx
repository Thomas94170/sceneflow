import Link from "next/link";

export default function PlaygroundPlaceholderPage() {
  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", padding: "36px 32px" }}>
      <div style={{ maxWidth: 860, margin: "0 auto", display: "grid", gap: 16 }}>
        <h1 style={{ fontSize: 28, fontWeight: 700, margin: 0 }}>Playground</h1>
        <p style={{ fontSize: 13, color: "#a1a1aa", margin: 0 }}>
          Quick Test Lab (test an Avatar + Voice + short phrase in 10 seconds) arrives in Ticket 20.
        </p>
        <div>
          <Link href="/dashboard" style={{ color: "#38bdf8", fontSize: 13, fontWeight: 600 }}>
            Back to + New video →
          </Link>
        </div>
      </div>
    </div>
  );
}
