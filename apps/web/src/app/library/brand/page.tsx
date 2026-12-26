"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FunnelStepper } from "@/components/FunnelStepper";
import { WorkspaceSelector, type SelectedWorkspace } from "@/components/WorkspaceSelector";
import { saveFunnelProgress } from "@/lib/funnel-state";

function isValidHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

interface BrandKitPayload {
  primaryColor?: string;
  accentColor?: string;
  fontFamily?: string;
  rtlFontFamily?: string;
  logoUrl?: string;
}

interface ColorFieldProps {
  label: string;
  value: string;
  onChange: (next: string) => void;
}

function ColorField({ label, value, onChange }: ColorFieldProps) {
  const pickerValue = isValidHexColor(value) ? value : "#000000";
  return (
    <label style={{ fontSize: 13 }}>
      {label}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
        <input
          type="color"
          aria-label={`${label} swatch`}
          value={pickerValue}
          onChange={(e) => onChange(e.target.value)}
          style={{
            width: 36,
            height: 36,
            padding: 2,
            borderRadius: 999,
            border: "1px solid #3f3f46",
            background: "#18181b",
            cursor: "pointer",
            flexShrink: 0,
          }}
        />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="#6366f1"
          style={{
            width: "100%",
            padding: 10,
            borderRadius: 8,
            border: "1px solid #3f3f46",
            background: "#18181b",
            color: "#fafafa",
          }}
        />
      </div>
    </label>
  );
}

export default function LibraryBrandPage() {
  const router = useRouter();
  const [selected, setSelected] = useState<SelectedWorkspace | null>(null);
  const [primaryColor, setPrimaryColor] = useState("#6366f1");
  const [accentColor, setAccentColor] = useState("#10b981");
  const [fontFamily, setFontFamily] = useState("Noto Sans");
  const [rtlFontFamily, setRtlFontFamily] = useState("Noto Sans Arabic");
  const [logoUrl, setLogoUrl] = useState("");
  const [c2paEnabled, setC2paEnabled] = useState(true);
  const [hasSavedInDb, setHasSavedInDb] = useState(false);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!selected) {
      setHasSavedInDb(false);
      return;
    }
    const params = new URLSearchParams({
      workspaceId: selected.workspaceId,
      userId: selected.userId,
    });
    fetch(`/api/workspaces/brand?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { brandKit?: BrandKitPayload; c2paEnabled?: boolean } | null) => {
        if (!data) return;
        const bk = data.brandKit ?? {};
        setPrimaryColor(bk.primaryColor ?? "#6366f1");
        setAccentColor(bk.accentColor ?? "#10b981");
        setFontFamily(bk.fontFamily ?? "Noto Sans");
        setRtlFontFamily(bk.rtlFontFamily ?? "Noto Sans Arabic");
        setLogoUrl(bk.logoUrl ?? "");
        setC2paEnabled(data.c2paEnabled ?? true);
        const saved = Boolean(bk.primaryColor || bk.accentColor || bk.fontFamily);
        setHasSavedInDb(saved);
        if (saved && selected) {
          saveFunnelProgress(selected.workspaceId, { brandValidated: true });
        }
      })
      .catch(() => {
        setHasSavedInDb(false);
      });
  }, [selected]);

  async function onSave(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || loading) {
      if (!selected) setStatus({ type: "error", text: "Sélectionne ou crée un workspace avant d'enregistrer." });
      return;
    }
    setStatus(null);
    setLoading(true);
    try {
      const res = await fetch("/api/workspaces/brand", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: selected.workspaceId,
          userId: selected.userId,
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
      if (res.ok) {
        setHasSavedInDb(true);
        saveFunnelProgress(selected.workspaceId, { brandValidated: true });
        setStatus({ type: "ok", text: "Brand Kit & C2PA settings saved." });
      } else {
        setStatus({ type: "error", text: data.error ?? "Save failed" });
      }
    } catch {
      setStatus({ type: "error", text: "Network error while saving Brand Kit." });
    } finally {
      setLoading(false);
    }
  }

  const previewPrimary = isValidHexColor(primaryColor) ? primaryColor : "#6366f1";
  const previewAccent = isValidHexColor(accentColor) ? accentColor : "#10b981";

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

      <FunnelStepper
        currentStep="brand"
        workspaceId={selected?.workspaceId}
        progressOverride={
          selected
            ? { workspaceId: selected.workspaceId, brandValidated: hasSavedInDb }
            : undefined
        }
      />

      <WorkspaceSelector onSelect={setSelected} />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 560px))", gap: 24, alignItems: "start" }}>
        <form
          onSubmit={onSave}
          style={{
            background: "#111115",
            border: "1px solid #27272a",
            borderRadius: 12,
            padding: 24,
            display: "grid",
            gap: 14,
          }}
        >
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <ColorField label="Primary Color" value={primaryColor} onChange={setPrimaryColor} />
            <ColorField label="Accent Color" value={accentColor} onChange={setAccentColor} />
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

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button
              type="submit"
              disabled={!selected || loading}
              style={{
                flex: 1,
                background: selected && !loading ? "#6366f1" : "#3f3f46",
                color: "#ffffff",
                padding: "11px 16px",
                borderRadius: 8,
                fontWeight: 600,
                border: "none",
                cursor: selected && !loading ? "pointer" : "not-allowed",
              }}
            >
              {loading ? "Saving..." : "Enregistrer le Brand Kit"}
            </button>
            <button
              type="button"
              disabled={!selected || !hasSavedInDb}
              onClick={() => {
                if (!selected) return;
                saveFunnelProgress(selected.workspaceId, { brandValidated: true });
                router.push("/dashboard");
              }}
              style={{
                background: selected && hasSavedInDb ? "#10b981" : "#27272a",
                color: selected && hasSavedInDb ? "#09090b" : "#71717a",
                padding: "11px 16px",
                borderRadius: 8,
                fontWeight: 700,
                border: "none",
                cursor: selected && hasSavedInDb ? "pointer" : "not-allowed",
              }}
            >
              Valider &amp; Passer à la Vidéo →
            </button>
          </div>

          {status && (
            <p style={{ fontSize: 13, color: status.type === "ok" ? "#10b981" : "#f43f5e" }}>{status.text}</p>
          )}
        </form>

        <aside
          style={{
            background: "#111115",
            border: "1px solid #27272a",
            borderRadius: 12,
            padding: 24,
            display: "grid",
            gap: 16,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: "#d4d4d8" }}>
              Aperçu du Brand Kit (Rendu Vidéo)
            </span>
            <span
              style={{
                fontSize: 11,
                padding: "3px 8px",
                borderRadius: 999,
                background: hasSavedInDb ? "#064e3b" : "#27272a",
                color: hasSavedInDb ? "#34d399" : "#a1a1aa",
              }}
            >
              {hasSavedInDb ? "Enregistré en base" : "Brouillon"}
            </span>
          </div>

          <div
            style={{
              borderRadius: 10,
              padding: 20,
              background: `linear-gradient(135deg, ${previewPrimary}22, #18181b 65%)`,
              border: `1px solid ${previewPrimary}`,
              display: "grid",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontWeight: 700, fontFamily }}>{selected?.workspaceName ?? "Workspace"}</span>
              {c2paEnabled && (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    padding: "3px 8px",
                    borderRadius: 6,
                    background: previewAccent,
                    color: "#09090b",
                  }}
                >
                  C2PA Verified
                </span>
              )}
            </div>

            <div style={{ fontSize: 18, fontWeight: 700, fontFamily }}>
              Hook 0–3s : Vos vidéos optimisées par IA
            </div>
            <div
              dir="rtl"
              style={{ fontSize: 15, color: "#d4d4d8", fontFamily: rtlFontFamily }}
            >
              معاينة الخط العربي (RTL) — {rtlFontFamily}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span
                style={{
                  padding: "6px 12px",
                  borderRadius: 6,
                  background: previewPrimary,
                  color: "#ffffff",
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                CTA Principal ({previewPrimary})
              </span>
              <span
                style={{
                  padding: "6px 12px",
                  borderRadius: 6,
                  border: `1px solid ${previewAccent}`,
                  color: previewAccent,
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                Accent ({previewAccent})
              </span>
            </div>
          </div>

          <div style={{ fontSize: 12, color: "#a1a1aa", display: "grid", gap: 4 }}>
            <div>Police principale : <strong style={{ color: "#fafafa" }}>{fontFamily}</strong></div>
            <div>Police RTL : <strong style={{ color: "#fafafa" }}>{rtlFontFamily}</strong></div>
            <div>Logo URL : <strong style={{ color: "#fafafa" }}>{logoUrl || "Aucun"}</strong></div>
          </div>
        </aside>
      </div>
    </div>
  );
}
