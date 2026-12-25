"use client";

import { useMemo, useState } from "react";

export interface SessionAssetItem {
  id: string;
  title: string;
  url: string;
  kind: "image" | "video" | "audio";
  subtitle?: string;
}

interface StudioAssetsPanelProps {
  characterName: string;
  characterImageUrl: string | null;
  language: string;
  aspectRatio: string;
  assets: SessionAssetItem[];
  variants: Array<{ id: string; variantLabel: string | null; format: string; renderUrl: string | null }>;
  onSelectAsset: (asset: SessionAssetItem) => void;
}

export function StudioAssetsPanel({
  characterName,
  characterImageUrl,
  language,
  aspectRatio,
  assets,
  variants,
  onSelectAsset,
}: StudioAssetsPanelProps) {
  const [tab, setTab] = useState<"library" | "files">("files");
  const [folder, setFolder] = useState<"root" | "image" | "video" | "audio">("root");
  const [search, setSearch] = useState("");

  const counts = useMemo(
    () => ({
      image: assets.filter((a) => a.kind === "image").length,
      video: assets.filter((a) => a.kind === "video").length,
      audio: assets.filter((a) => a.kind === "audio").length,
    }),
    [assets],
  );

  const visibleAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((a) => {
      if (folder !== "root" && a.kind !== folder) return false;
      if (q && !a.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [assets, folder, search]);

  return (
    <aside
      data-testid="studio-assets-panel"
      style={{
        background: "#111115",
        border: "1px solid #27272a",
        borderRadius: 12,
        padding: 16,
        display: "grid",
        gap: 12,
        alignContent: "start",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <strong style={{ fontSize: 13 }}>Session References</strong>
        <span style={{ fontSize: 11, color: "#a1a1aa" }}>{assets.length}</span>
      </div>

      <div style={{ display: "flex", gap: 8, borderBottom: "1px solid #27272a", paddingBottom: 8 }}>
        <button
          type="button"
          onClick={() => setTab("library")}
          style={{
            flex: 1,
            padding: "6px 10px",
            borderRadius: 6,
            border: tab === "library" ? "1px solid #6366f1" : "1px solid #27272a",
            background: tab === "library" ? "#1e1b4b" : "#18181b",
            color: "#fafafa",
            fontSize: 12,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Library
        </button>
        <button
          type="button"
          data-testid="assets-tab-files"
          onClick={() => setTab("files")}
          style={{
            flex: 1,
            padding: "6px 10px",
            borderRadius: 6,
            border: tab === "files" ? "1px solid #6366f1" : "1px solid #27272a",
            background: tab === "files" ? "#1e1b4b" : "#18181b",
            color: "#fafafa",
            fontSize: 12,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Files ({assets.length})
        </button>
      </div>

      {tab === "library" ? (
        <div style={{ display: "grid", gap: 8, fontSize: 12 }}>
          <div style={{ padding: 10, borderRadius: 8, background: "#18181b", border: "1px solid #27272a", display: "flex", alignItems: "center", gap: 10 }}>
            {characterImageUrl && (
              <img
                src={characterImageUrl}
                alt={characterName}
                style={{ width: 36, height: 36, borderRadius: 8, objectFit: "cover" }}
              />
            )}
            <div>
              <div style={{ fontWeight: 600 }}>{characterName || "Avatar"}</div>
              <div style={{ fontSize: 11, color: "#a1a1aa" }}>Character · {aspectRatio}</div>
            </div>
          </div>
          <div style={{ padding: 10, borderRadius: 8, background: "#18181b", border: "1px solid #27272a" }}>
            <div style={{ fontWeight: 600 }}>Voice ({language.toUpperCase()})</div>
            <div style={{ fontSize: 11, color: "#a1a1aa" }}>Multilingual TTS / Voice Clone</div>
          </div>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {folder !== "root" && (
            <button
              type="button"
              onClick={() => setFolder("root")}
              style={{
                textAlign: "left",
                fontSize: 11,
                color: "#a5b4fc",
                background: "transparent",
                border: "none",
                cursor: "pointer",
                padding: 0,
              }}
            >
              ← Files &gt; {folder.toUpperCase()}
            </button>
          )}

          <input
            placeholder="Find an asset..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              padding: 7,
              borderRadius: 6,
              border: "1px solid #3f3f46",
              background: "#18181b",
              color: "#fafafa",
              fontSize: 12,
            }}
          />

          {folder === "root" && !search.trim() ? (
            <div style={{ display: "grid", gap: 6 }}>
              {(
                [
                  { key: "image", label: "Images", count: counts.image },
                  { key: "video", label: "Videos", count: counts.video },
                  { key: "audio", label: "Audio", count: counts.audio },
                ] as const
              ).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  data-testid={`files-folder-${f.key}`}
                  onClick={() => setFolder(f.key)}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "10px 12px",
                    borderRadius: 8,
                    border: "1px solid #27272a",
                    background: "#18181b",
                    color: "#fafafa",
                    fontSize: 12,
                    cursor: "pointer",
                  }}
                >
                  <span>{f.label}</span>
                  <span style={{ color: "#a1a1aa" }}>{f.count} &gt;</span>
                </button>
              ))}
            </div>
          ) : (
            <div style={{ display: "grid", gap: 6, maxHeight: 240, overflowY: "auto" }}>
              {visibleAssets.length === 0 ? (
                <p style={{ fontSize: 11, color: "#71717a", margin: 0 }}>No assets in this folder yet.</p>
              ) : (
                visibleAssets.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    data-testid={`asset-item-${a.id}`}
                    onClick={() => onSelectAsset(a)}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      padding: 8,
                      borderRadius: 8,
                      border: "1px solid #27272a",
                      background: "#18181b",
                      color: "#fafafa",
                      fontSize: 11,
                      textAlign: "left",
                      cursor: "pointer",
                    }}
                  >
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {a.title}
                    </span>
                    <span style={{ color: "#818cf8", flexShrink: 0 }}>View ↗</span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}

      <div style={{ borderTop: "1px solid #27272a", paddingTop: 10, display: "grid", gap: 6 }}>
        <strong style={{ fontSize: 12, color: "#d4d4d8" }}>Outputs ({variants.length})</strong>
        {variants.map((v) => (
          <div
            key={v.id}
            style={{
              padding: 8,
              borderRadius: 8,
              background: "#18181b",
              border: "1px solid #27272a",
              fontSize: 11,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 6,
            }}
          >
            <span>
              {v.variantLabel ?? "Master"} · {v.format}
            </span>
            {v.renderUrl && !v.renderUrl.includes("sceneflow.local") ? (
              <a
                href={v.renderUrl}
                target="_blank"
                rel="noreferrer"
                style={{ color: "#34d399", textDecoration: "none", fontWeight: 600 }}
              >
                ✓ Ready ↗
              </a>
            ) : (
              <span style={{ color: "#71717a" }}>Draft</span>
            )}
          </div>
        ))}
      </div>
    </aside>
  );
}
