"use client";

import { useState } from "react";
import { VideoUploadInput } from "@/components/VideoUploadInput";
import type {
  AvatarDisplayMode,
  BrollTrackClip,
  CaptionSize,
  LanguageCode,
  SceneSegment,
} from "@sceneflow/timeline-schema";

export type MediaBinTab = "medias" | "subtitles" | "avatar" | "factcheck";

interface StockItem {
  id: string;
  title: string;
  url: string;
  durationSec: number;
  source: "pexels" | "pixabay" | "unsplash";
}

interface ClaimItem {
  id: string;
  claimText: string;
  sourceTitle?: string;
  sourceUrl: string | null;
  verificationStatus: "verified" | "unverified";
  overlayEnabled: boolean;
  timecodeStartMs: number;
  timecodeEndMs: number;
}

interface MediaBinPanelProps {
  workspaceId?: string;
  userId?: string;
  brollTracks: BrollTrackClip[];
  segments: SceneSegment[];
  captionSize: CaptionSize;
  claims: ClaimItem[];
  factChecking: boolean;
  onAddBrollClip: (clip: Omit<BrollTrackClip, "id">) => void;
  onInsertImageAtPlayhead?: (input: {
    url: string;
    title: string;
    source: "upload" | "pexels" | "pixabay" | "unsplash";
  }) => void;
  onRemoveBrollClip: (id: string) => void;
  onChangeCaptionSize: (size: CaptionSize) => void;
  onAddAvatarAppearance: () => void;
  onUpdateSegment: (id: string, patch: Partial<SceneSegment>) => void;
  onRemoveSegment: (id: string) => void;
  onRunFactCheck: () => void;
  onToggleClaimOverlay: (claimId: string, enabled: boolean) => void;
}

const LANGUAGES: Array<{ code: LanguageCode; label: string }> = [
  { code: "fr", label: "Français" },
  { code: "en", label: "English" },
  { code: "es", label: "Español" },
  { code: "de", label: "Deutsch" },
  { code: "ar", label: "العربية (RTL)" },
  { code: "pt", label: "Português" },
  { code: "ja", label: "日本語" },
  { code: "zh", label: "中文" },
];

export function MediaBinPanel({
  workspaceId,
  userId,
  brollTracks,
  segments,
  captionSize,
  claims,
  factChecking,
  onAddBrollClip,
  onInsertImageAtPlayhead,
  onRemoveBrollClip,
  onChangeCaptionSize,
  onAddAvatarAppearance,
  onUpdateSegment,
  onRemoveSegment,
  onRunFactCheck,
  onToggleClaimOverlay,
}: MediaBinPanelProps) {
  const [activeTab, setActiveTab] = useState<MediaBinTab>("medias");
  const [mediaFilter, setMediaFilter] = useState<"all" | "video" | "image">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [stockResults, setStockResults] = useState<StockItem[]>([]);
  const [searching, setSearching] = useState(false);

  async function handleStockSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    try {
      const res = await fetch(
        `/api/media/search?q=${encodeURIComponent(searchQuery.trim())}&limit=6`,
      );
      const data = (await res.json()) as { items?: StockItem[] };
      setStockResults(data.items ?? []);
    } catch {
      setStockResults([]);
    } finally {
      setSearching(false);
    }
  }

  const filteredClips = brollTracks.filter((clip) => {
    if (mediaFilter === "video") return clip.mediaType !== "image";
    if (mediaFilter === "image") return clip.mediaType === "image";
    return true;
  });

  const tabButtonStyle = (tab: MediaBinTab): React.CSSProperties => ({
    flex: 1,
    padding: "8px 6px",
    fontSize: 12,
    fontWeight: activeTab === tab ? 700 : 500,
    border: "none",
    borderBottom: activeTab === tab ? "2px solid #6366f1" : "2px solid transparent",
    background: "transparent",
    color: activeTab === tab ? "#fafafa" : "#71717a",
    cursor: "pointer",
  });

  return (
    <aside
      style={{
        display: "flex",
        flexDirection: "column",
        borderRight: "1px solid #27272a",
        background: "#111115",
        height: "100%",
        overflow: "hidden",
      }}
    >
      <div style={{ display: "flex", borderBottom: "1px solid #27272a" }}>
        <button type="button" style={tabButtonStyle("medias")} onClick={() => setActiveTab("medias")}>
          Médias
        </button>
        <button type="button" style={tabButtonStyle("avatar")} onClick={() => setActiveTab("avatar")}>
          Avatar ({segments.length})
        </button>
        <button
          type="button"
          style={tabButtonStyle("subtitles")}
          onClick={() => setActiveTab("subtitles")}
        >
          Sous-titres
        </button>
        <button
          type="button"
          style={tabButtonStyle("factcheck")}
          onClick={() => setActiveTab("factcheck")}
        >
          Preuves
        </button>
      </div>

      <div style={{ padding: 14, overflowY: "auto", flex: 1, display: "grid", gap: 12, alignContent: "start" }}>
        {activeTab === "medias" && (
          <>
            <div style={{ display: "flex", gap: 6 }}>
              {(["all", "video", "image"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setMediaFilter(f)}
                  style={{
                    padding: "4px 10px",
                    borderRadius: 999,
                    border: "1px solid #27272a",
                    background: mediaFilter === f ? "#27272a" : "transparent",
                    color: mediaFilter === f ? "#fafafa" : "#a1a1aa",
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {f === "all" ? "Tous" : f === "video" ? "Vidéo" : "Images"}
                </button>
              ))}
            </div>

            <form onSubmit={handleStockSearch} style={{ display: "flex", gap: 6 }}>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher un média stock..."
                style={{
                  flex: 1,
                  padding: "7px 10px",
                  borderRadius: 8,
                  border: "1px solid #27272a",
                  background: "#18181b",
                  color: "#fafafa",
                  fontSize: 12,
                }}
              />
              <button
                type="submit"
                disabled={searching}
                style={{
                  padding: "7px 10px",
                  borderRadius: 8,
                  border: "none",
                  background: "#6366f1",
                  color: "#fff",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {searching ? "..." : "OK"}
              </button>
            </form>

            {workspaceId && userId && (
              <VideoUploadInput
                workspaceId={workspaceId}
                userId={userId}
                label="+ Uploader ma vidéo"
                onUploaded={(publicUrl) =>
                  onAddBrollClip({
                    url: publicUrl,
                    title: "Vidéo uploadée",
                    source: "upload",
                    mediaType: "video",
                    startMs: 0,
                    endMs: 5000,
                    fit: "cover",
                    audioMode: "mute",
                    showAvatarMedallion: true,
                    startOffsetSec: 0,
                  })
                }
              />
            )}

            {stockResults.length > 0 && (
              <div style={{ display: "grid", gap: 6 }}>
                <span style={{ fontSize: 11, color: "#a1a1aa" }}>Résultats stock :</span>
                {stockResults.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      padding: 8,
                      borderRadius: 8,
                      background: "#18181b",
                      border: "1px solid #27272a",
                      fontSize: 12,
                    }}
                  >
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {item.title}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (item.source === "unsplash" && onInsertImageAtPlayhead) {
                          onInsertImageAtPlayhead({
                            url: item.url,
                            title: item.title,
                            source: item.source,
                          });
                        } else {
                          onAddBrollClip({
                            url: item.url,
                            title: item.title,
                            source: item.source,
                            mediaType: item.source === "unsplash" ? "image" : "video",
                            startMs: 0,
                            endMs: Math.max(3000, item.durationSec * 1000),
                            fit: "cover",
                            audioMode: "mute",
                            showAvatarMedallion: true,
                            startOffsetSec: 0,
                          });
                        }
                      }}
                      style={{
                        padding: "4px 8px",
                        borderRadius: 6,
                        border: "none",
                        background: "#10b981",
                        color: "#09090b",
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      {item.source === "unsplash" ? "+ Image ici" : "+ Ajouter"}
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: "grid", gap: 8 }}>
              <span style={{ fontSize: 11, color: "#a1a1aa" }}>
                Médias du projet ({filteredClips.length})
              </span>
              {filteredClips.length === 0 ? (
                <p style={{ fontSize: 12, color: "#71717a" }}>Aucun média dans ce dossier.</p>
              ) : (
                filteredClips.map((clip) => (
                  <div
                    key={clip.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      padding: 8,
                      borderRadius: 8,
                      background: "#18181b",
                      border: "1px solid #27272a",
                      fontSize: 12,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, color: "#fafafa", truncate: "ellipsis" } as React.CSSProperties}>
                        {clip.title}
                      </div>
                      <div style={{ fontSize: 11, color: "#71717a" }}>
                        {(clip.startMs / 1000).toFixed(1)}s – {(clip.endMs / 1000).toFixed(1)}s · {clip.source}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveBrollClip(clip.id)}
                      style={{
                        background: "transparent",
                        border: "none",
                        color: "#f43f5e",
                        fontSize: 12,
                        cursor: "pointer",
                      }}
                    >
                      ✕
                    </button>
                  </div>
                ))
              )}
            </div>
          </>
        )}

        {activeTab === "avatar" && (
          <div style={{ display: "grid", gap: 12 }}>
            <button
              type="button"
              onClick={onAddAvatarAppearance}
              style={{
                padding: "8px 12px",
                borderRadius: 8,
                border: "1px dashed #6366f1",
                background: "#1e1b4b",
                color: "#c7d2fe",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              + Ajouter une apparition Avatar
            </button>

            {segments.map((seg, idx) => (
              <div
                key={seg.id}
                style={{
                  padding: 10,
                  borderRadius: 10,
                  background: "#18181b",
                  border: "1px solid #27272a",
                  display: "grid",
                  gap: 8,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong style={{ fontSize: 12 }}>
                    Apparition #{idx + 1} ({(seg.startMs / 1000).toFixed(1)}s–{(seg.endMs / 1000).toFixed(1)}s)
                  </strong>
                  {segments.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onRemoveSegment(seg.id)}
                      style={{ background: "transparent", border: "none", color: "#f43f5e", fontSize: 11, cursor: "pointer" }}
                    >
                      Supprimer
                    </button>
                  )}
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                  <select
                    value={seg.language ?? "fr"}
                    onChange={(e) => onUpdateSegment(seg.id, { language: e.target.value as LanguageCode })}
                    style={{
                      padding: 6,
                      borderRadius: 6,
                      border: "1px solid #3f3f46",
                      background: "#09090b",
                      color: "#fafafa",
                      fontSize: 11,
                    }}
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.label}
                      </option>
                    ))}
                  </select>

                  <select
                    value={seg.avatarDisplayMode ?? "medallion"}
                    onChange={(e) =>
                      onUpdateSegment(seg.id, {
                        avatarDisplayMode: e.target.value as AvatarDisplayMode,
                      })
                    }
                    style={{
                      padding: 6,
                      borderRadius: 6,
                      border: "1px solid #3f3f46",
                      background: "#09090b",
                      color: "#fafafa",
                      fontSize: 11,
                    }}
                  >
                    <option value="medallion">Médaillon (PiP)</option>
                    <option value="focus_cut">Focus Avatar (Cut)</option>
                  </select>
                </div>

                <textarea
                  rows={2}
                  value={seg.scriptText}
                  onChange={(e) => onUpdateSegment(seg.id, { scriptText: e.target.value })}
                  placeholder="Script de cette apparition..."
                  style={{
                    width: "100%",
                    padding: 8,
                    borderRadius: 6,
                    border: "1px solid #3f3f46",
                    background: "#09090b",
                    color: "#fafafa",
                    fontSize: 12,
                    resize: "vertical",
                  }}
                />
              </div>
            ))}
          </div>
        )}

        {activeTab === "subtitles" && (
          <div style={{ display: "grid", gap: 10 }}>
            <span style={{ fontSize: 12, color: "#a1a1aa" }}>Taille des sous-titres :</span>
            <div style={{ display: "flex", gap: 6 }}>
              {(["S", "M", "L", "XL"] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => onChangeCaptionSize(sz)}
                  style={{
                    flex: 1,
                    padding: "8px 0",
                    borderRadius: 8,
                    border: captionSize === sz ? "1px solid #6366f1" : "1px solid #27272a",
                    background: captionSize === sz ? "#312e81" : "#18181b",
                    color: "#fafafa",
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  {sz}
                </button>
              ))}
            </div>
            <p style={{ fontSize: 11, color: "#71717a" }}>
              Glissez directement les sous-titres sur la vidéo pour ajuster leur position.
            </p>
          </div>
        )}

        {activeTab === "factcheck" && (
          <div style={{ display: "grid", gap: 10 }}>
            <button
              type="button"
              onClick={onRunFactCheck}
              disabled={factChecking}
              style={{
                padding: "9px 12px",
                borderRadius: 8,
                border: "none",
                background: factChecking ? "#3f3f46" : "#6366f1",
                color: "#fff",
                fontSize: 12,
                fontWeight: 700,
                cursor: factChecking ? "not-allowed" : "pointer",
              }}
            >
              {factChecking ? "Analyse en cours..." : "Run Fact-Check (Optionnel)"}
            </button>

            {claims.length === 0 ? (
              <p style={{ fontSize: 12, color: "#71717a" }}>
                Aucune preuve ajoutée. Optionnel : lancez le Fact-Check si votre vidéo cite des faits.
              </p>
            ) : (
              claims.map((claim) => (
                <label
                  key={claim.id}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 8,
                    padding: 8,
                    borderRadius: 8,
                    background: "#18181b",
                    border: "1px solid #27272a",
                    fontSize: 12,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={claim.overlayEnabled}
                    onChange={(e) => onToggleClaimOverlay(claim.id, e.target.checked)}
                  />
                  <div>
                    <div style={{ color: "#fafafa", fontWeight: 600 }}>{claim.claimText}</div>
                    <div style={{ fontSize: 11, color: "#10b981" }}>
                      {claim.sourceTitle ?? claim.sourceUrl ?? "Source vérifiée"}
                    </div>
                  </div>
                </label>
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
