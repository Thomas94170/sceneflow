"use client";

import { useRef, useState } from "react";
import type { AspectRatio, BrollTrackClip, CaptionStyle, SceneSegment } from "@sceneflow/timeline-schema";

interface BrandKitStyle {
  primaryColor?: string;
  accentColor?: string;
  fontFamily?: string;
  logoUrl?: string;
}

interface ClaimPreviewItem {
  id: string;
  claimText: string;
  sourceTitle?: string;
  sourceUrl: string | null;
  overlayEnabled: boolean;
  timecodeStartMs: number;
  timecodeEndMs: number;
}

interface EditorPreviewPlayerProps {
  aspectRatio: AspectRatio;
  playheadMs: number;
  totalDurationMs: number;
  playing: boolean;
  activeSegment?: SceneSegment;
  activeBroll?: BrollTrackClip;
  activeClaims?: ClaimPreviewItem[];
  avatarMediaUrl?: string | null;
  captionStyle?: CaptionStyle;
  brandKit?: BrandKitStyle;
  onTogglePlay: () => void;
  onSeek: (ms: number) => void;
  onChangeCaptionPosition?: (xPct: number, yPct: number) => void;
}

function formatTimecode(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const s = String(totalSec % 60).padStart(2, "0");
  const f = String(Math.floor((ms % 1000) / 33)).padStart(2, "0");
  return `00:${m}:${s}:${f}`;
}

export function EditorPreviewPlayer({
  aspectRatio,
  playheadMs,
  totalDurationMs,
  playing,
  activeSegment,
  activeBroll,
  activeClaims = [],
  avatarMediaUrl,
  captionStyle,
  brandKit,
  onTogglePlay,
  onSeek,
  onChangeCaptionPosition,
}: EditorPreviewPlayerProps) {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [draggingCaption, setDraggingCaption] = useState(false);
  const isFocusCut = activeSegment?.avatarDisplayMode === "focus_cut";
  const ratioMap: Record<AspectRatio, string> = {
    "9:16": "9 / 16",
    "16:9": "16 / 9",
    "1:1": "1 / 1",
    "4:5": "4 / 5",
  };

  const fontSizePx =
    captionStyle?.size === "XL"
      ? 22
      : captionStyle?.size === "L"
        ? 18
        : captionStyle?.size === "S"
          ? 12
          : 15;

  return (
    <section
      style={{
        display: "flex",
        flexDirection: "column",
        background: "#09090b",
        height: "100%",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 16,
          minHeight: 0,
        }}
      >
        <div
          ref={canvasRef}
          onMouseMove={(e) => {
            if (!draggingCaption || !canvasRef.current || !onChangeCaptionPosition) return;
            const rect = canvasRef.current.getBoundingClientRect();
            const xPct = Math.min(95, Math.max(5, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
            const yPct = Math.min(92, Math.max(8, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
            onChangeCaptionPosition(xPct, yPct);
          }}
          onMouseUp={() => setDraggingCaption(false)}
          onMouseLeave={() => setDraggingCaption(false)}
          style={{
            position: "relative",
            height: "100%",
            maxHeight: 420,
            aspectRatio: ratioMap[aspectRatio],
            background: "#000000",
            borderRadius: 10,
            border: "1px solid #27272a",
            overflow: "hidden",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {/* Base Video / B-Roll Layer (paused/hidden during focus_cut) */}
          {!isFocusCut && activeBroll?.url && (
            activeBroll.mediaType === "image" ? (
              <img
                src={activeBroll.url}
                alt={activeBroll.title}
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            ) : (
              <video
                src={activeBroll.url}
                muted
                loop
                playsInline
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            )
          )}

          {/* Focus Cut: Fullscreen Avatar Mode */}
          {isFocusCut && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                background: "#18181b",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
              }}
            >
              {avatarMediaUrl ? (
                <img
                  src={avatarMediaUrl}
                  alt="Avatar Focus"
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              ) : (
                <span style={{ fontSize: 13, color: "#a5b4fc", fontWeight: 700 }}>
                  Focus Avatar IA ({(activeSegment?.language ?? "fr").toUpperCase()})
                </span>
              )}
              <span
                style={{
                  position: "absolute",
                  top: 10,
                  left: 10,
                  padding: "3px 8px",
                  borderRadius: 6,
                  background: brandKit?.primaryColor ?? "#6366f1",
                  color: "#fff",
                  fontSize: 10,
                  fontWeight: 700,
                }}
              >
                FOCUS AVATAR · {(activeSegment?.language ?? "fr").toUpperCase()}
              </span>
            </div>
          )}

          {/* Medallion PiP Mode */}
          {!isFocusCut && activeSegment && (
            <div
              style={{
                position: "absolute",
                bottom: 14,
                right: 14,
                width: 68,
                height: 68,
                borderRadius:
                  activeSegment.avatarOverlay?.shape === "rounded_rect" ? 12 : 999,
                border: `2px solid ${brandKit?.primaryColor ?? "#6366f1"}`,
                background: "#18181b",
                overflow: "hidden",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {avatarMediaUrl ? (
                <img
                  src={avatarMediaUrl}
                  alt="Avatar"
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              ) : (
                <span style={{ fontSize: 10, color: "#e4e4e7", fontWeight: 700 }}>
                  {(activeSegment.language ?? "fr").toUpperCase()}
                </span>
              )}
            </div>
          )}

          {/* Active Fact-Check Proof Badges */}
          {activeClaims.length > 0 && (
            <div
              style={{
                position: "absolute",
                top: 12,
                right: 12,
                left: 12,
                display: "grid",
                gap: 4,
                pointerEvents: "none",
              }}
            >
              {activeClaims.slice(0, 2).map((c) => (
                <div
                  key={c.id}
                  style={{
                    padding: "4px 8px",
                    borderRadius: 6,
                    background: "rgba(9, 9, 11, 0.85)",
                    borderLeft: `3px solid ${brandKit?.accentColor ?? "#10b981"}`,
                    fontFamily: brandKit?.fontFamily ?? "Noto Sans",
                    fontSize: 10,
                    color: "#fafafa",
                  }}
                >
                  <strong>Source :</strong> {c.sourceTitle ?? c.claimText}
                </div>
              ))}
            </div>
          )}

          {/* Brand Kit Caption Overlay (Draggable) */}
          {activeSegment?.scriptText && (
            <div
              onMouseDown={() => {
                if (onChangeCaptionPosition) setDraggingCaption(true);
              }}
              title="Glisser pour déplacer les sous-titres"
              style={{
                position: "absolute",
                left: `${captionStyle?.xPct ?? 50}%`,
                top: `${captionStyle?.yPct ?? 72}%`,
                transform: "translate(-50%, -50%)",
                maxWidth: "86%",
                padding: "4px 10px",
                borderRadius: 6,
                background: "rgba(9, 9, 11, 0.78)",
                border: draggingCaption ? "1px dashed #6366f1" : "1px solid transparent",
                color: "#ffffff",
                fontFamily: brandKit?.fontFamily ?? "Noto Sans",
                fontSize: fontSizePx,
                fontWeight: 700,
                textAlign: "center",
                cursor: onChangeCaptionPosition ? "grab" : "default",
                userSelect: "none",
              }}
            >
              {activeSegment.scriptText}
            </div>
          )}
        </div>
      </div>

      {/* Transport Bar */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "8px 18px",
          borderTop: "1px solid #1f1f24",
          fontSize: 12,
          color: "#a1a1aa",
        }}
      >
        <span style={{ fontVariantNumeric: "tabular-nums" }}>{formatTimecode(playheadMs)}</span>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <button
            type="button"
            onClick={() => onSeek(0)}
            style={{ background: "transparent", border: "none", color: "#d4d4d8", cursor: "pointer" }}
            title="Début"
          >
            ⏮
          </button>
          <button
            type="button"
            onClick={onTogglePlay}
            style={{
              width: 34,
              height: 34,
              borderRadius: 999,
              border: "none",
              background: "#fafafa",
              color: "#09090b",
              fontWeight: 800,
              cursor: "pointer",
            }}
          >
            {playing ? "❚❚" : "▶"}
          </button>
          <button
            type="button"
            onClick={() => onSeek(totalDurationMs)}
            style={{ background: "transparent", border: "none", color: "#d4d4d8", cursor: "pointer" }}
            title="Fin"
          >
            ⏭
          </button>
        </div>
        <span style={{ fontVariantNumeric: "tabular-nums" }}>
          {formatTimecode(totalDurationMs)}
        </span>
      </div>
    </section>
  );
}
