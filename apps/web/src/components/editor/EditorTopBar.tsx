"use client";

import Link from "next/link";
import type { AspectRatio } from "@sceneflow/timeline-schema";

interface EditorTopBarProps {
  projectId: string;
  projectTitle: string;
  aspectRatio: AspectRatio;
  onChangeAspectRatio: (ratio: AspectRatio) => void;
  saving: boolean;
  rendering: boolean;
  hasUnsavedChanges?: boolean;
  renderUrl?: string | null;
  reviewPath?: string | null;
  onSave: () => void;
  onExport: () => void;
  onCreateReviewLink: () => void;
}

const RATIOS: AspectRatio[] = ["16:9", "9:16", "1:1", "4:5"];

export function EditorTopBar({
  projectId,
  projectTitle,
  aspectRatio,
  onChangeAspectRatio,
  saving,
  rendering,
  hasUnsavedChanges,
  renderUrl,
  reviewPath,
  onSave,
  onExport,
  onCreateReviewLink,
}: EditorTopBarProps) {
  return (
    <header
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        padding: "10px 16px",
        borderBottom: "1px solid #27272a",
        background: "#111115",
        flexWrap: "wrap",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
        <Link
          href="/dashboard"
          style={{
            color: "#a1a1aa",
            fontSize: 13,
            textDecoration: "none",
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
          }}
        >
          ← Projets
        </Link>
        <span style={{ color: "#3f3f46" }}>&gt;</span>
        <strong
          style={{
            fontSize: 14,
            color: "#fafafa",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
            maxWidth: 260,
          }}
        >
          {projectTitle || "Projet sans titre"}
        </strong>
      </div>

      <div
        role="group"
        aria-label="Format vidéo"
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 4,
          padding: 3,
          borderRadius: 8,
          background: "#18181b",
          border: "1px solid #27272a",
        }}
      >
        {RATIOS.map((ratio) => {
          const active = aspectRatio === ratio;
          return (
            <button
              key={ratio}
              type="button"
              onClick={() => onChangeAspectRatio(ratio)}
              style={{
                padding: "4px 10px",
                borderRadius: 6,
                border: "none",
                background: active ? "#27272a" : "transparent",
                color: active ? "#fafafa" : "#71717a",
                fontSize: 12,
                fontWeight: active ? 700 : 500,
                cursor: "pointer",
              }}
            >
              {ratio}
            </button>
          );
        })}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span style={{ fontSize: 12, color: hasUnsavedChanges ? "#f59e0b" : "#10b981" }}>
          ● {saving ? "Enregistrement..." : hasUnsavedChanges ? "Modifié" : "Enregistré"}
        </span>

        <button
          type="button"
          onClick={onSave}
          disabled={saving}
          style={{
            padding: "6px 12px",
            borderRadius: 8,
            border: "1px solid #3f3f46",
            background: "#18181b",
            color: "#fafafa",
            fontSize: 12,
            fontWeight: 600,
            cursor: saving ? "not-allowed" : "pointer",
          }}
        >
          Enregistrer
        </button>

        {reviewPath ? (
          <Link
            href={reviewPath}
            style={{
              padding: "6px 12px",
              borderRadius: 8,
              border: "1px solid #3f3f46",
              background: "#18181b",
              color: "#a5b4fc",
              fontSize: 12,
              fontWeight: 600,
              textDecoration: "none",
            }}
          >
            Review →
          </Link>
        ) : (
          <button
            type="button"
            onClick={onCreateReviewLink}
            style={{
              padding: "6px 12px",
              borderRadius: 8,
              border: "1px solid #3f3f46",
              background: "#18181b",
              color: "#d4d4d8",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Partager Review
          </button>
        )}

        {renderUrl && !renderUrl.includes("sceneflow.local") && (
          <a
            href={renderUrl}
            download={`sceneflow-${projectId}.mp4`}
            style={{
              padding: "6px 12px",
              borderRadius: 8,
              border: "1px solid #065f46",
              background: "#064e3b",
              color: "#34d399",
              fontSize: 12,
              fontWeight: 700,
              textDecoration: "none",
            }}
          >
            Télécharger MP4
          </a>
        )}

        <button
          type="button"
          onClick={onExport}
          disabled={rendering}
          style={{
            padding: "7px 16px",
            borderRadius: 999,
            border: "none",
            background: rendering ? "#3f3f46" : "#fafafa",
            color: rendering ? "#a1a1aa" : "#09090b",
            fontSize: 12,
            fontWeight: 700,
            cursor: rendering ? "not-allowed" : "pointer",
          }}
        >
          {rendering ? "Export en cours..." : "Exporter"}
        </button>
      </div>
    </header>
  );
}
