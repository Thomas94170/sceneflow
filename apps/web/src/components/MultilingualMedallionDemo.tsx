"use client";

import { useState } from "react";

export type DemoLang = "en" | "zh" | "fr" | "es" | "ar";

interface DemoScript {
  code: DemoLang;
  label: string;
  rtl: boolean;
  caption: string;
  sourceLabel: string;
  hookWinner: string;
}

const DEMO_SCRIPTS: Record<DemoLang, DemoScript> = {
  en: {
    code: "en",
    label: "English (EN)",
    rtl: false,
    caption: "82% of viewers drop off in the first 3 seconds—unless your hook adapts to retention data.",
    sourceLabel: "Source: Short-Form Retention Benchmark 2026",
    hookWinner: "Hook A · 78% 3s Hold",
  },
  zh: {
    code: "zh",
    label: "中文 (ZH)",
    rtl: false,
    caption: "82% 的观众会在前 3 秒流失——除非你的开场白根据留存数据自动优化。",
    sourceLabel: "来源：2026 短视频留存率基准报告",
    hookWinner: "Hook A · 前3秒留存 78%",
  },
  fr: {
    code: "fr",
    label: "Français (FR)",
    rtl: false,
    caption: "82 % des spectateurs décrochent avant 3 secondes—sauf si votre hook s'adapte à la rétention.",
    sourceLabel: "Source : Étude Rétention Vidéo 2026",
    hookWinner: "Hook A · 78 % rétention à 3s",
  },
  es: {
    code: "es",
    label: "Español (ES)",
    rtl: false,
    caption: "El 82 % de la audiencia abandona en los primeros 3 segundos, salvo que tu hook aprenda.",
    sourceLabel: "Fuente: Estudio de Retención 2026",
    hookWinner: "Hook A · 78 % retención 3s",
  },
  ar: {
    code: "ar",
    label: "العربية (AR)",
    rtl: true,
    caption: "٨٢٪ من المشاهدين يغادرون خلال أول ٣ ثوانٍ—إلا إذا تكيّفت المقدمة مع منحنى الاحتفاظ.",
    sourceLabel: "المصدر: دراسة الاحتفاظ بالجمهور ٢٠٢٦",
    hookWinner: "Hook A · ٧٨٪ ثبات",
  },
};

export function MultilingualMedallionDemo() {
  const [lang, setLang] = useState<DemoLang>("en");
  const [showCitation, setShowCitation] = useState(true);
  const current = DEMO_SCRIPTS[lang];

  return (
    <section
      id="demo"
      data-testid="medallion-demo"
      style={{
        marginTop: 48,
        borderRadius: 16,
        border: "1px solid #e4e4e7",
        background: "#09090b",
        color: "#fafafa",
        padding: 24,
        textAlign: "left",
        boxShadow: "0 20px 50px rgba(9, 9, 11, 0.12)",
      }}
    >
      {/* Top Bar: Language Switcher + Citation Toggle */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 8,
          justifyContent: "space-between",
          alignItems: "center",
          paddingBottom: 16,
          borderBottom: "1px solid #27272a",
          marginBottom: 20,
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {(Object.keys(DEMO_SCRIPTS) as DemoLang[]).map((code) => {
            const active = lang === code;
            return (
              <button
                key={code}
                type="button"
                data-testid={`lang-btn-${code}`}
                onClick={() => setLang(code)}
                style={{
                  padding: "6px 12px",
                  borderRadius: 999,
                  fontSize: 12,
                  fontWeight: 600,
                  border: active ? "1px solid #6366f1" : "1px solid #27272a",
                  background: active ? "#6366f1" : "#18181b",
                  color: "#fafafa",
                  cursor: "pointer",
                }}
              >
                {DEMO_SCRIPTS[code].label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setShowCitation((prev) => !prev)}
          style={{
            padding: "6px 12px",
            borderRadius: 8,
            fontSize: 12,
            fontWeight: 600,
            border: "1px solid #27272a",
            background: showCitation ? "#064e3b" : "#18181b",
            color: showCitation ? "#6ee7b7" : "#a1a1aa",
            cursor: "pointer",
          }}
        >
          {showCitation ? "✓ Source Overlay ON" : "Source Overlay OFF"}
        </button>
      </div>

      {/* Main Medallion Video Stage */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "auto 1fr",
          gap: 24,
          alignItems: "center",
          background: "linear-gradient(135deg, #111115 0%, #18181b 100%)",
          borderRadius: 12,
          padding: 24,
          border: "1px solid #27272a",
        }}
      >
        {/* Circular Medallion Avatar */}
        <div
          style={{
            width: 112,
            height: 112,
            borderRadius: "50%",
            border: "3px solid #6366f1",
            background: "radial-gradient(circle at 35% 30%, #4f46e5, #1e1b4b 70%)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 0 24px rgba(99, 102, 241, 0.35)",
          }}
        >
          <span style={{ fontSize: 30, fontWeight: 700, color: "#ffffff" }}>SF</span>
          <span style={{ fontSize: 10, color: "#c7d2fe", fontWeight: 600 }}>AI AVATAR</span>
        </div>

        {/* Captions & Source Overlay */}
        <div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10 }}>
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                background: "#064e3b",
                color: "#6ee7b7",
                padding: "3px 8px",
                borderRadius: 6,
              }}
            >
              {current.hookWinner}
            </span>
            <span style={{ fontSize: 11, color: "#a1a1aa" }}>Same Avatar · Consistent Voice</span>
          </div>

          <p
            data-testid="medallion-caption"
            dir={current.rtl ? "rtl" : "ltr"}
            style={{
              fontSize: 19,
              fontWeight: 600,
              lineHeight: 1.45,
              color: "#fafafa",
              marginBottom: 12,
            }}
          >
            “{current.caption}”
          </p>

          {showCitation && (
            <div
              data-testid="medallion-citation"
              dir={current.rtl ? "rtl" : "ltr"}
              style={{
                display: "inline-block",
                fontSize: 12,
                fontWeight: 500,
                background: "#18181b",
                border: "1px solid #3f3f46",
                color: "#e4e4e7",
                padding: "5px 10px",
                borderRadius: 6,
              }}
            >
              {current.sourceLabel}
            </div>
          )}
        </div>
      </div>

      {/* Retention Curve Strip */}
      <div
        style={{
          marginTop: 16,
          padding: "12px 16px",
          borderRadius: 10,
          background: "#111115",
          border: "1px solid #27272a",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: 12,
          color: "#a1a1aa",
        }}
      >
        <span>Timeline Retention Overlay: 00:00 → 00:45</span>
        <span style={{ color: "#10b981", fontWeight: 600 }}>+34% 3s Hold vs Baseline</span>
      </div>
    </section>
  );
}
