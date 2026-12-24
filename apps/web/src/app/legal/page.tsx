import Link from "next/link";

export default function LegalPage() {
  return (
    <div style={{ minHeight: "100vh", background: "#ffffff", color: "#09090b", padding: "40px 24px" }}>
      <div style={{ maxWidth: 760, margin: "0 auto" }}>
        <Link href="/" style={{ fontSize: 14, color: "#52525b", textDecoration: "none" }}>
          ← Back to SceneFlow
        </Link>
        <h1 style={{ fontSize: 32, fontWeight: 700, margin: "20px 0 12px 0" }}>
          Legal, Consent &amp; C2PA Trust Center
        </h1>
        <p style={{ fontSize: 15, color: "#52525b", lineHeight: 1.65, marginBottom: 16 }}>
          SceneFlow enforces strict AI transparency and consent standards. Synthetic avatars generated on the
          platform embed C2PA provenance metadata when enabled, and any real-person voice or likeness upload
          requires verified consent documentation prior to synthesis.
        </p>
      </div>
    </div>
  );
}
