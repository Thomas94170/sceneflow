"use client";

import { useState } from "react";
import { AVATAR_BG_PRESETS, type AvatarBgPresetCategory } from "@/lib/avatar-bg-presets";

interface BgImageOption {
  id: string;
  title: string;
  url: string;
  source: "pixabay" | "pexels" | "unsplash";
}

interface AvatarBackgroundTemplatesSectionProps {
  workspaceId: string;
  userId: string;
  onSaved?: () => void;
}

export function AvatarBackgroundTemplatesSection({
  workspaceId,
  userId,
  onSaved,
}: AvatarBackgroundTemplatesSectionProps) {
  const [activeCategory, setActiveCategory] = useState<AvatarBgPresetCategory>(
    AVATAR_BG_PRESETS[0],
  );
  const [images, setImages] = useState<BgImageOption[]>(
    AVATAR_BG_PRESETS[0].fallbackImages.map((img) => ({ ...img, source: "unsplash" as const })),
  );
  const [customQuery, setCustomQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function loadCategory(cat: AvatarBgPresetCategory) {
    setActiveCategory(cat);
    setFeedback(null);
    if (!workspaceId || !userId) {
      setImages(cat.fallbackImages.map((img) => ({ ...img, source: "unsplash" as const })));
      return;
    }
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        workspaceId,
        userId,
        q: cat.query,
        mediaType: "image",
      });
      const res = await fetch(`/api/media/search?${qs.toString()}`);
      const data = (await res.json()) as {
        items?: Array<{ id: string; title: string; url: string; source: "pixabay" | "pexels" | "unsplash" }>;
      };
      const live = (data.items ?? []).slice(0, 5);
      if (live.length >= 5) {
        setImages(live);
      } else {
        const merged = [
          ...live,
          ...cat.fallbackImages
            .slice(0, 5 - live.length)
            .map((img) => ({ ...img, source: "unsplash" as const })),
        ];
        setImages(merged);
      }
    } catch {
      setImages(cat.fallbackImages.map((img) => ({ ...img, source: "unsplash" as const })));
    } finally {
      setLoading(false);
    }
  }

  async function handleCustomSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!customQuery.trim() || !workspaceId || !userId) return;
    setLoading(true);
    setFeedback(null);
    try {
      const qs = new URLSearchParams({
        workspaceId,
        userId,
        q: customQuery.trim(),
        mediaType: "image",
      });
      const res = await fetch(`/api/media/search?${qs.toString()}`);
      const data = (await res.json()) as {
        items?: Array<{ id: string; title: string; url: string; source: "pixabay" | "pexels" | "unsplash" }>;
      };
      const live = (data.items ?? []).slice(0, 5);
      if (live.length > 0) setImages(live);
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveBg(img: BgImageOption) {
    if (!workspaceId || !userId) return;
    setSavingId(img.id);
    setFeedback(null);
    try {
      const res = await fetch("/api/library/saved-media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId,
          provider: img.source === "pixabay" ? "pixabay" : "unsplash",
          externalId: img.id,
          mediaType: "image",
          title: img.title,
          previewUrl: img.url,
          thumbnailUrl: img.url,
          aspectRatio: "9:16",
        }),
      });
      if (res.ok) {
        setFeedback(`Décor "${img.title}" sauvegardé pour votre Avatar !`);
        onSaved?.();
      } else {
        const d = (await res.json()) as { error?: string };
        setFeedback(d.error ?? "Impossible de sauvegarder ce décor.");
      }
    } finally {
      setSavingId(null);
    }
  }

  return (
    <section
      style={{
        marginTop: 32,
        padding: 20,
        borderRadius: 16,
        border: "1px solid #27272a",
        background: "#121216",
        display: "grid",
        gap: 14,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0 }}>
            Décors &amp; Fonds Avatar (5 images / catégorie)
          </h2>
          <p style={{ fontSize: 12, color: "#a1a1aa", margin: "4px 0 0" }}>
            Choisissez une ambiance Pixabay/Pexels ou recherchez un décor à sauvegarder pour votre médaillon Avatar.
          </p>
        </div>

        <form onSubmit={handleCustomSearch} style={{ display: "flex", gap: 6 }}>
          <input
            value={customQuery}
            onChange={(e) => setCustomQuery(e.target.value)}
            placeholder="Rechercher un décor (ex. cyberpunk)..."
            style={{
              padding: "7px 10px",
              borderRadius: 8,
              border: "1px solid #27272a",
              background: "#09090b",
              color: "#fafafa",
              fontSize: 12,
            }}
          />
          <button
            type="submit"
            disabled={loading}
            style={{
              padding: "7px 12px",
              borderRadius: 8,
              border: "none",
              background: "#6366f1",
              color: "#fff",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {loading ? "..." : "Chercher"}
          </button>
        </form>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {AVATAR_BG_PRESETS.map((cat) => {
          const active = activeCategory.id === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => void loadCategory(cat)}
              style={{
                padding: "7px 14px",
                borderRadius: 999,
                border: active ? "1px solid #6366f1" : "1px solid #27272a",
                background: active ? "#312e81" : "#18181b",
                color: active ? "#ffffff" : "#a1a1aa",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {feedback && (
        <p style={{ fontSize: 12, color: "#34d399", margin: 0 }}>{feedback}</p>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
          gap: 12,
        }}
      >
        {images.slice(0, 5).map((img) => (
          <div
            key={img.id}
            style={{
              borderRadius: 12,
              border: "1px solid #27272a",
              background: "#09090b",
              overflow: "hidden",
              display: "grid",
            }}
          >
            <img
              src={img.url}
              alt={img.title}
              style={{ width: "100%", height: 110, objectFit: "cover", display: "block" }}
            />
            <div style={{ padding: 8, display: "grid", gap: 6 }}>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  color: "#e4e4e7",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {img.title}
              </span>
              <button
                type="button"
                disabled={!workspaceId || savingId === img.id}
                onClick={() => void handleSaveBg(img)}
                style={{
                  padding: "5px 8px",
                  borderRadius: 6,
                  border: "none",
                  background: "#10b981",
                  color: "#09090b",
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: workspaceId ? "pointer" : "not-allowed",
                }}
              >
                {savingId === img.id ? "..." : "+ Sauvegarder"}
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
