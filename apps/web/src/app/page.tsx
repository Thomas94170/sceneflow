import Link from "next/link";

export default function LandingPage() {
  return (
    <div style={{ minHeight: "100vh", background: "#ffffff", color: "#09090b" }}>
      <header
        style={{
          maxWidth: 1120,
          margin: "0 auto",
          padding: "20px 24px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div style={{ fontWeight: 700, fontSize: 18, letterSpacing: "-0.02em" }}>
          SceneFlow
        </div>
        <nav style={{ display: "flex", gap: 28, fontSize: 14, color: "#52525b" }}>
          <a href="#features" style={{ color: "inherit", textDecoration: "none" }}>Features</a>
          <a href="#pricing" style={{ color: "inherit", textDecoration: "none" }}>Pricing</a>
          <a href="#faq" style={{ color: "inherit", textDecoration: "none" }}>FAQ</a>
        </nav>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <Link href="/dashboard" style={{ fontSize: 14, color: "#09090b", textDecoration: "none" }}>
            Sign In
          </Link>
          <Link
            href="/dashboard"
            style={{
              fontSize: 14,
              fontWeight: 600,
              background: "#09090b",
              color: "#ffffff",
              padding: "9px 16px",
              borderRadius: 8,
              textDecoration: "none",
            }}
          >
            Start Free Trial
          </Link>
        </div>
      </header>

      <main style={{ maxWidth: 960, margin: "0 auto", padding: "64px 24px", textAlign: "center" }}>
        <div
          style={{
            display: "inline-block",
            fontSize: 12,
            fontWeight: 600,
            padding: "5px 12px",
            borderRadius: 999,
            border: "1px solid #e4e4e7",
            background: "#fafafa",
            marginBottom: 20,
          }}
        >
          AI-Powered Video Growth Studio
        </div>
        <h1
          style={{
            fontSize: "clamp(2.2rem, 5vw, 3.6rem)",
            lineHeight: 1.08,
            letterSpacing: "-0.03em",
            fontWeight: 700,
            marginBottom: 20,
          }}
        >
          Turn One Brief Into High-Retention Videos—In Any Language
        </h1>
        <p
          style={{
            fontSize: 18,
            lineHeight: 1.6,
            color: "#52525b",
            maxWidth: 680,
            margin: "0 auto 32px auto",
          }}
        >
          Keep your AI avatar consistent, A/B test your first 3 seconds, cite every source on screen,
          and improve automatically from your retention curve.
        </p>

        <div style={{ display: "flex", gap: 12, justifyContent: "center", marginBottom: 18 }}>
          <Link
            href="/dashboard"
            style={{
              background: "#09090b",
              color: "#ffffff",
              padding: "12px 22px",
              borderRadius: 8,
              fontWeight: 600,
              fontSize: 15,
              textDecoration: "none",
            }}
          >
            Start Free Trial
          </Link>
          <a
            href="#demo"
            style={{
              background: "#ffffff",
              color: "#09090b",
              border: "1px solid #e4e4e7",
              padding: "12px 22px",
              borderRadius: 8,
              fontWeight: 600,
              fontSize: 15,
              textDecoration: "none",
            }}
          >
            Watch Demo
          </a>
        </div>

        <div style={{ fontSize: 13, color: "#71717a", display: "flex", gap: 18, justifyContent: "center" }}>
          <span>• No credit card required</span>
          <span>• EN · ZH · FR · ES · AR</span>
          <span>• Cancel anytime</span>
        </div>

        <section
          id="demo"
          style={{
            marginTop: 48,
            borderRadius: 16,
            border: "1px solid #e4e4e7",
            background: "#09090b",
            color: "#fafafa",
            padding: 32,
            textAlign: "left",
          }}
        >
          <div style={{ fontSize: 12, color: "#10b981", fontWeight: 600, marginBottom: 8 }}>
            INTERACTIVE MULTILINGUAL AVATAR DEMO (PLACEHOLDER)
          </div>
          <div style={{ fontSize: 18, fontWeight: 600, marginBottom: 8 }}>
            Medallion Avatar Showcase — EN / ZH / FR / ES / AR + Live Source Citations
          </div>
          <p style={{ fontSize: 14, color: "#a1a1aa" }}>
            Phase 1 will wire the Remotion Player here with real-time language switching, RTL Arabic captions,
            and overlaid retention curve preview.
          </p>
        </section>
      </main>
    </div>
  );
}
