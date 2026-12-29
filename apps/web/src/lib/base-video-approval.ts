import type { SceneSegment } from "@sceneflow/timeline-schema";

export interface SplitApprovalState {
  voiceApproved: boolean;
  videoApproved: boolean;
}

export function canProceedToAvatar(state: SplitApprovalState): boolean {
  return Boolean(state.voiceApproved && state.videoApproved);
}

export function applyEditedScriptToSegments(
  segments: SceneSegment[],
  editedScriptText: string,
): SceneSegment[] {
  const lines = editedScriptText
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0 || segments.length === 0) return segments;

  return segments.map((seg, idx) => {
    const nextText =
      lines.length === segments.length
        ? lines[idx]
        : idx === segments.length - 1
          ? lines.slice(idx).join(" ") || seg.scriptText
          : lines[idx] || seg.scriptText;
    return {
      ...seg,
      scriptText: nextText,
    };
  });
}
