"use client";

import type { BrollTrackClip, SceneSegment } from "@sceneflow/timeline-schema";

interface ProofClip {
  id: string;
  claimText: string;
  sourceTitle?: string;
  overlayEnabled: boolean;
  timecodeStartMs: number;
  timecodeEndMs: number;
}

interface MultiTrackTimelineProps {
  playheadMs: number;
  totalDurationMs: number;
  brollTracks: BrollTrackClip[];
  segments: SceneSegment[];
  claims?: ProofClip[];
  onSeek: (ms: number) => void;
  onAddAvatarAppearance: () => void;
  onSplitAtPlayhead?: () => void;
}

export function MultiTrackTimeline({
  playheadMs,
  totalDurationMs,
  brollTracks,
  segments,
  claims = [],
  onSeek,
  onAddAvatarAppearance,
  onSplitAtPlayhead,
}: MultiTrackTimelineProps) {
  const safeDuration = Math.max(totalDurationMs, 10_000);
  const seconds = Math.ceil(safeDuration / 1000);
  const playheadPct = Math.min(100, Math.max(0, (playheadMs / safeDuration) * 100));

  return (
    <section
      style={{
        borderTop: "1px solid #27272a",
        background: "#0c0c0f",
        padding: "10px 16px 14px",
        display: "grid",
        gap: 10,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            type="button"
            onClick={onAddAvatarAppearance}
            style={{
              padding: "5px 10px",
              borderRadius: 999,
              border: "1px solid #27272a",
              background: "#18181b",
              color: "#e4e4e7",
              fontSize: 11,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            + Apparition Avatar
          </button>
          {onSplitAtPlayhead && (
            <button
              type="button"
              onClick={onSplitAtPlayhead}
              style={{
                padding: "5px 10px",
                borderRadius: 999,
                border: "1px solid #27272a",
                background: "#18181b",
                color: "#e4e4e7",
                fontSize: 11,
                fontWeight: 600,
                cursor: "pointer",
              }}
              title="Couper les clips à la tête de lecture"
            >
              ✂️ Couper ici
            </button>
          )}
          <span style={{ fontSize: 11, color: "#71717a" }}>
            Cliquez sur la règle pour déplacer la tête de lecture
          </span>
        </div>
        <span style={{ fontSize: 11, color: "#71717a" }}>
          Durée totale : {(safeDuration / 1000).toFixed(1)}s
        </span>
      </div>

      {/* Ruler */}
      <div
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const pct = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
          onSeek(Math.round(pct * safeDuration));
        }}
        style={{
          position: "relative",
          height: 22,
          borderBottom: "1px solid #27272a",
          display: "flex",
          justifyContent: "space-between",
          fontSize: 10,
          color: "#71717a",
          cursor: "pointer",
          userSelect: "none",
        }}
      >
        {Array.from({ length: Math.min(seconds + 1, 11) }).map((_, i) => {
          const tSec = Math.round((i * seconds) / Math.min(seconds, 10));
          return (
            <span key={i}>
              0:{String(tSec).padStart(2, "0")}
            </span>
          );
        })}
        <div
          style={{
            position: "absolute",
            left: `${playheadPct}%`,
            top: 0,
            bottom: -76,
            width: 2,
            background: "#fafafa",
            pointerEvents: "none",
            zIndex: 10,
          }}
        />
      </div>

      {/* Track 1: Base Video / Templates */}
      <div
        style={{
          position: "relative",
          height: 32,
          borderRadius: 6,
          background: "#18181b",
          border: "1px solid #27272a",
          overflow: "hidden",
        }}
      >
        {brollTracks.map((clip) => {
          const leftPct = (clip.startMs / safeDuration) * 100;
          const widthPct = Math.max(4, ((clip.endMs - clip.startMs) / safeDuration) * 100);
          return (
            <div
              key={clip.id}
              onClick={() => onSeek(clip.startMs)}
              style={{
                position: "absolute",
                left: `${leftPct}%`,
                width: `${widthPct}%`,
                top: 2,
                bottom: 2,
                borderRadius: 4,
                background: "#1e3a8a",
                border: "1px solid #3b82f6",
                color: "#dbeafe",
                fontSize: 10,
                fontWeight: 600,
                padding: "0 6px",
                display: "flex",
                alignItems: "center",
                overflow: "hidden",
                whiteSpace: "nowrap",
                cursor: "pointer",
              }}
            >
              🎞 {clip.mediaType === "image" ? "🖼 " : ""}{clip.title}
            </div>
          );
        })}
      </div>

      {/* Track 2: Avatar Appearances */}
      <div
        style={{
          position: "relative",
          height: 32,
          borderRadius: 6,
          background: "#18181b",
          border: "1px solid #27272a",
          overflow: "hidden",
        }}
      >
        {segments.map((seg, idx) => {
          const leftPct = (seg.startMs / safeDuration) * 100;
          const widthPct = Math.max(5, ((seg.endMs - seg.startMs) / safeDuration) * 100);
          const isFocus = seg.avatarDisplayMode === "focus_cut";
          return (
            <div
              key={seg.id}
              onClick={() => onSeek(seg.startMs)}
              style={{
                position: "absolute",
                left: `${leftPct}%`,
                width: `${widthPct}%`,
                top: 2,
                bottom: 2,
                borderRadius: 4,
                background: isFocus ? "#581c87" : "#065f46",
                border: isFocus ? "1px solid #a855f7" : "1px solid #10b981",
                color: "#fafafa",
                fontSize: 10,
                fontWeight: 600,
                padding: "0 6px",
                display: "flex",
                alignItems: "center",
                overflow: "hidden",
                whiteSpace: "nowrap",
                cursor: "pointer",
              }}
            >
              🧑 #{idx + 1} · {(seg.language ?? "fr").toUpperCase()} ·{" "}
              {isFocus ? "Focus" : "Médaillon"}
            </div>
          );
        })}
      </div>
      {/* Track 3: Fact-Check Proofs (when any) */}
      {claims.filter((c) => c.overlayEnabled).length > 0 && (
        <div
          style={{
            position: "relative",
            height: 26,
            borderRadius: 6,
            background: "#18181b",
            border: "1px solid #27272a",
            overflow: "hidden",
          }}
        >
          {claims
            .filter((c) => c.overlayEnabled)
            .map((claim) => {
              const leftPct = (claim.timecodeStartMs / safeDuration) * 100;
              const widthPct = Math.max(
                4,
                ((claim.timecodeEndMs - claim.timecodeStartMs) / safeDuration) * 100,
              );
              return (
                <div
                  key={claim.id}
                  onClick={() => onSeek(claim.timecodeStartMs)}
                  style={{
                    position: "absolute",
                    left: `${leftPct}%`,
                    width: `${widthPct}%`,
                    top: 2,
                    bottom: 2,
                    borderRadius: 4,
                    background: "#78350f",
                    border: "1px solid #f59e0b",
                    color: "#fef3c7",
                    fontSize: 10,
                    fontWeight: 600,
                    padding: "0 6px",
                    display: "flex",
                    alignItems: "center",
                    overflow: "hidden",
                    whiteSpace: "nowrap",
                    cursor: "pointer",
                  }}
                >
                  ✓ {claim.sourceTitle ?? claim.claimText}
                </div>
              );
            })}
        </div>
      )}
    </section>
  );
}
