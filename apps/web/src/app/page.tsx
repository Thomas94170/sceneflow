import Link from "next/link";
import { BackToWorkspaceButton } from "@/components/BackToWorkspaceButton";
import { MultilingualMedallionDemo } from "@/components/MultilingualMedallionDemo";
import { PricingSection } from "@/components/PricingSection";

const PILLARS = [
  {
    title: "3-Second A/B Hook Lab",
    desc: "Generate 3 intro hook variants from one script without re-rendering the video body. Pick the winner and feed it back into your Director.",
  },
  {
    title: "Retention → Director Loop",
    desc: "Overlay YouTube OAuth or screenshot-extracted TikTok/IG retention curves directly on the timeline so your future scripts improve automatically.",
  },
  {
    title: "Fact-Check & Source Overlays",
    desc: "Every statistic is verified against your PDFs, URLs, or Brave Search and displayed as a toggleable 'Source: ...' overlay on the right shot.",
  },
  {
    title: "Multi-Repurpose & Agency Review",
    desc: "Export 9:16, 16:9, 4:5 carousels, and thumbnails from one Scene Graph—with Frame.io-like timecode comments and approval gates.",
  },
];

const FAQS = [
  {
    q: "How can SceneFlow speak English, Chinese, French, Spanish, and Arabic with the same avatar?",
    a: "SceneFlow locks your synthetic character identity via consistent face embeddings and pairs it with language-agnostic lip-sync and multilingual voice models, including automatic RTL captions for Arabic.",
  },
  {
    q: "Do I pay GPU minutes when editing captions or showing full-screen B-roll?",
    a: "No. Timeline edits run in your browser, and full-screen B-roll segments automatically skip GPU lip-sync computation, cutting render costs by 20–40%.",
  },
  {
    q: "How do automated RSS, Notion, Slack, and webhook triggers avoid draining my credits?",
    a: "Inbound triggers run in Draft-first mode by default: they generate scripts, citations, and lightweight previews at near-zero cost until approved or within your monthly cap.",
  },
];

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
        <Link href="/" style={{ fontWeight: 700, fontSize: 18, letterSpacing: "-0.02em", color: "#09090b", textDecoration: "none" }}>
          SceneFlow
        </Link>
        <nav style={{ display: "flex", gap: 28, fontSize: 14, color: "#52525b" }}>
          <a href="#features" style={{ color: "inherit", textDecoration: "none" }}>Features</a>
          <Link href="/pricing" style={{ color: "inherit", textDecoration: "none" }}>Pricing</Link>
          <a href="#faq" style={{ color: "inherit", textDecoration: "none" }}>FAQ</a>
        </nav>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <BackToWorkspaceButton />
          <Link href="/login" style={{ fontSize: 14, color: "#09090b", textDecoration: "none" }}>
            Sign In
          </Link>
          <Link
            href="/signup"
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

      <main style={{ maxWidth: 960, margin: "0 auto", padding: "56px 24px 32px 24px", textAlign: "center" }}>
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
            href="/signup"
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

        <div style={{ fontSize: 13, color: "#71717a", display: "flex", flexWrap: "wrap", gap: 18, justifyContent: "center" }}>
          <span>• No credit card required</span>
          <span>• EN · ZH · FR · ES · AR</span>
          <span>• Cancel anytime</span>
        </div>

        <MultilingualMedallionDemo />
      </main>

      <section id="features" style={{ maxWidth: 1080, margin: "0 auto", padding: "64px 24px" }}>
        <h2 style={{ fontSize: 30, fontWeight: 700, textAlign: "center", marginBottom: 36, letterSpacing: "-0.02em" }}>
          Built for Measurable Retention, Not Generic AI Clips
        </h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 18 }}>
          {PILLARS.map((pillar) => (
            <div
              key={pillar.title}
              style={{
                border: "1px solid #e4e4e7",
                borderRadius: 12,
                padding: 22,
                background: "#fafafa",
              }}
            >
              <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>{pillar.title}</h3>
              <p style={{ fontSize: 14, color: "#52525b", lineHeight: 1.55 }}>{pillar.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <PricingSection />

      <section id="faq" style={{ maxWidth: 780, margin: "0 auto", padding: "48px 24px 80px 24px" }}>
        <h2 style={{ fontSize: 28, fontWeight: 700, textAlign: "center", marginBottom: 28 }}>
          Frequently Asked Questions
        </h2>
        <div style={{ display: "grid", gap: 14 }}>
          {FAQS.map((item) => (
            <div key={item.q} style={{ border: "1px solid #e4e4e7", borderRadius: 12, padding: 20 }}>
              <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 6 }}>{item.q}</h3>
              <p style={{ fontSize: 14, color: "#52525b", lineHeight: 1.55 }}>{item.a}</p>
            </div>
          ))}
        </div>
      </section>

      <footer
        style={{
          borderTop: "1px solid #e4e4e7",
          padding: "28px 24px",
          maxWidth: 1120,
          margin: "0 auto",
          display: "flex",
          justifyContent: "space-between",
          fontSize: 13,
          color: "#71717a",
        }}
      >
        <span>© {new Date().getFullYear()} SceneFlow — AI Video Studio That Learns</span>
        <div style={{ display: "flex", gap: 18 }}>
          <Link href="/pricing" style={{ color: "inherit", textDecoration: "none" }}>Pricing</Link>
          <Link href="/legal" style={{ color: "inherit", textDecoration: "none" }}>Legal &amp; C2PA Trust</Link>
        </div>
      </footer>
    </div>
  );
}
