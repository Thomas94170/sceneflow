"use client";

import Link from "next/link";
import { useState } from "react";

export default function LibraryBrandPage() {
  const [workspaceId, setWorkspaceId] = useState("");
  const [userId, setUserId] = useState("");
  const [primaryColor, setPrimaryColor] = useState("#6366f1");
  const [accentColor, setAccentColor] = useState("#10b981");
  const [fontFamily, setFontFamily] = useState("Noto Sans");
  const [rtlFontFamily, setRtlFontFamily] = useState("Noto Sans Arabic");
  const [logoUrl, setLogoUrl] = useState("");
  const [c2paEnabled, setC2paEnabled] = useState(true);
  const [message, setMessage] = useState<string | null>(null);

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    const res = await fetch("/api/workspaces/brand", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workspaceId,
        userId,
        c2paEnabled,
        brandKit: {
          primaryColor,
          accentColor,
          fontFamily,
          rtlFontFamily,
          logoUrl: logoUrl || undefined,
          brollAssetUrls: [],
        },
      }),
    });
    const data = (await res.json()) as { error?: string };
    setMessage(res.ok ? "Brand Kit & C2PA settings saved." : data.error ?? "Save failed");
  }

  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", padding: 32 }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 28 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>Library — Brand Kit &amp; C2PA Trust</h1>
          <p style={{ fontSize: 14, color: "#a1a1aa" }}>
            Configure brand colors, multi-script &amp; RTL fonts, and C2PA provenance metadata.
          </p>
        </div>
        <Link href="/dashboard" style={{ color: "#a1a1aa", fontSize: 14, textDecoration: "none" }}>
          ← Back to Studio
        </Link>
      </header>

      <form
        onSubmit={onSave}
        style={{
          maxWidth: 560,
          background: "#111115",
          border: "1px solid #27272a",
          borderRadius: 12,
          padding: 24,
          display: "grid",
          gap: 14,
        }}
      >
        <input
          name="workspaceId"
          placeholder="Workspace ID"
          value={workspaceId}
          onChange={(e) => setWorkspaceId(e.target.value)}
          required
          style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
        />
        <input
          name="userId"
          placeholder="User ID"
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
          required
          style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
        />

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <label style={{ fontSize: 13 }}>
            Primary Color
            <input
              type="text"
              value={primaryColor}
              onChange={(e) => setPrimaryColor(e.target.value)}
              style={{ width: "100%", marginTop: 6, padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
            />
          </label>
          <label style={{ fontSize: 13 }}>
            Accent Color
            <input
              type="text"
              value={accentColor}
              onChange={(e) => setAccentColor(e.target.value)}
              style={{ width: "100%", marginTop: 6, padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
            />
          </label>
        </div>

        <select
          value={fontFamily}
          onChange={(e) => setFontFamily(e.target.value)}
          style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
        >
          <option value="Noto Sans">Noto Sans (Latin / Multi-Script)</option>
          <option value="Noto Sans SC">Noto Sans SC (Simplified Chinese)</option>
          <option value="Montserrat">Montserrat (Creator Bold)</option>
        </select>

        <select
          value={rtlFontFamily}
          onChange={(e) => setRtlFontFamily(e.target.value)}
          style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
        >
          <option value="Noto Sans Arabic">Noto Sans Arabic (RTL)</option>
          <option value="Cairo">Cairo (RTL)</option>
        </select>

        <input
          placeholder="Logo URL (optional)"
          value={logoUrl}
          onChange={(e) => setLogoUrl(e.target.value)}
          style={{ padding: 10, borderRadius: 8, border: "1px solid #3f3f46", background: "#18181b", color: "#fafafa" }}
        />

        <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14 }}>
          <input
            type="checkbox"
            checked={c2paEnabled}
            onChange={(e) => setC2paEnabled(e.target.checked)}
          />
          Embed C2PA AI Provenance Metadata on Exports
        </label>

        <button
          type="submit"
          style={{
            background: "#6366f1",
            color: "#ffffff",
            padding: "11px 16px",
            borderRadius: 8,
            fontWeight: 600,
            border: "none",
            cursor: "pointer",
          }}
        >
          Save Brand Kit
        </button>

        {message && <p style={{ fontSize: 13, color: "#10b981" }}>{message}</p>}
      </form>
    </div>
  );
}
