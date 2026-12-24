import Link from "next/link";
import { PricingSection } from "@/components/PricingSection";

export default function PricingPage() {
  return (
    <div style={{ minHeight: "100vh", background: "#ffffff", color: "#09090b" }}>
      <header style={{ maxWidth: 1120, margin: "0 auto", padding: "20px 24px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Link href="/" style={{ fontWeight: 700, fontSize: 18, color: "#09090b", textDecoration: "none" }}>
          SceneFlow
        </Link>
        <Link href="/signup" style={{ fontSize: 14, fontWeight: 600, background: "#09090b", color: "#ffffff", padding: "9px 16px", borderRadius: 8, textDecoration: "none" }}>
          Start Free Trial
        </Link>
      </header>
      <PricingSection />
    </div>
  );
}
