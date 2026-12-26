"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  FUNNEL_STEPS,
  getFunnelStepHref,
  isStepCompleted,
  isStepUnlocked,
  readFunnelProgress,
  type FunnelProgress,
  type FunnelStepId,
} from "@/lib/funnel-state";

interface FunnelStepperProps {
  currentStep: FunnelStepId;
  workspaceId?: string;
  /** Optional live overrides so parent pages reflect newly validated state immediately */
  progressOverride?: Partial<FunnelProgress>;
}

export function FunnelStepper({
  currentStep,
  workspaceId,
  progressOverride,
}: FunnelStepperProps) {
  const [progress, setProgress] = useState<FunnelProgress>(() => ({
    ...readFunnelProgress(workspaceId),
    ...progressOverride,
    workspaceId: workspaceId ?? progressOverride?.workspaceId,
  }));

  useEffect(() => {
    const stored = readFunnelProgress(workspaceId);
    setProgress({
      ...stored,
      ...progressOverride,
      workspaceId: workspaceId ?? progressOverride?.workspaceId ?? stored.workspaceId,
    });
  }, [workspaceId, progressOverride]);

  return (
    <nav
      aria-label="Funnel de création SceneFlow"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        flexWrap: "wrap",
        padding: "10px 14px",
        borderRadius: 12,
        background: "#111115",
        border: "1px solid #27272a",
        marginBottom: 20,
      }}
    >
      {FUNNEL_STEPS.map((step, idx) => {
        const completed = isStepCompleted(progress, step.id);
        const unlocked = isStepUnlocked(progress, step.id);
        const isCurrent = step.id === currentStep;
        const href = getFunnelStepHref(step.id, progress);

        const pillStyle: React.CSSProperties = {
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          padding: "6px 12px",
          borderRadius: 999,
          fontSize: 12,
          fontWeight: isCurrent ? 700 : 600,
          textDecoration: "none",
          border: isCurrent
            ? "1px solid #6366f1"
            : completed
              ? "1px solid #065f46"
              : "1px solid #27272a",
          background: isCurrent
            ? "#312e81"
            : completed
              ? "#064e3b"
              : "#18181b",
          color: isCurrent
            ? "#ffffff"
            : completed
              ? "#34d399"
              : unlocked
                ? "#e4e4e7"
                : "#71717a",
          cursor: unlocked ? "pointer" : "not-allowed",
          opacity: unlocked ? 1 : 0.6,
        };

        return (
          <div key={step.id} style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            {unlocked ? (
              <Link href={href} style={pillStyle}>
                <span>{completed ? "✓" : isCurrent ? "●" : "○"}</span>
                <span>{step.label}</span>
              </Link>
            ) : (
              <span style={pillStyle} title="Validez l'étape précédente pour débloquer">
                <span>🔒</span>
                <span>{step.label}</span>
              </span>
            )}
            {idx < FUNNEL_STEPS.length - 1 && (
              <span style={{ color: "#3f3f46", fontSize: 12 }}>→</span>
            )}
          </div>
        );
      })}
    </nav>
  );
}
