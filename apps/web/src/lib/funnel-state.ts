export type FunnelStepId = "workspace" | "brand" | "base_video" | "avatar" | "editor";

export interface FunnelStepMeta {
  id: FunnelStepId;
  order: number;
  label: string;
  shortLabel: string;
}

export const FUNNEL_STEPS: readonly FunnelStepMeta[] = [
  { id: "workspace", order: 1, label: "1. Workspace", shortLabel: "Workspace" },
  { id: "brand", order: 2, label: "2. Brand Kit", shortLabel: "Brand Kit" },
  { id: "base_video", order: 3, label: "3. Vidéo de base", shortLabel: "Vidéo" },
  { id: "avatar", order: 4, label: "4. Avatar IA", shortLabel: "Avatar" },
  { id: "editor", order: 5, label: "5. Éditeur NLE", shortLabel: "Éditeur" },
] as const;

export interface FunnelProgress {
  workspaceId?: string;
  brandValidated: boolean;
  baseVideoProjectId?: string;
  baseVideoApproved: boolean;
  avatarCharacterId?: string;
  avatarVoiceId?: string;
  avatarValidated: boolean;
}

export const EMPTY_FUNNEL_PROGRESS: FunnelProgress = {
  brandValidated: false,
  baseVideoApproved: false,
  avatarValidated: false,
};

export function isStepCompleted(progress: FunnelProgress, step: FunnelStepId): boolean {
  switch (step) {
    case "workspace":
      return Boolean(progress.workspaceId);
    case "brand":
      return Boolean(progress.workspaceId && progress.brandValidated);
    case "base_video":
      return Boolean(
        progress.workspaceId &&
          progress.brandValidated &&
          progress.baseVideoApproved &&
          progress.baseVideoProjectId,
      );
    case "avatar":
      return Boolean(
        progress.workspaceId &&
          progress.brandValidated &&
          progress.baseVideoApproved &&
          progress.baseVideoProjectId &&
          progress.avatarValidated &&
          progress.avatarCharacterId,
      );
    case "editor":
      return false;
  }
}

export function isStepUnlocked(progress: FunnelProgress, step: FunnelStepId): boolean {
  switch (step) {
    case "workspace":
      return true;
    case "brand":
      return isStepCompleted(progress, "workspace");
    case "base_video":
      return isStepCompleted(progress, "brand");
    case "avatar":
      return isStepCompleted(progress, "base_video");
    case "editor":
      return isStepCompleted(progress, "avatar");
  }
}

export function getNextRequiredStep(progress: FunnelProgress): FunnelStepId {
  if (!isStepCompleted(progress, "workspace")) return "workspace";
  if (!isStepCompleted(progress, "brand")) return "brand";
  if (!isStepCompleted(progress, "base_video")) return "base_video";
  if (!isStepCompleted(progress, "avatar")) return "avatar";
  return "editor";
}

export function getFunnelStepHref(step: FunnelStepId, progress: FunnelProgress): string {
  switch (step) {
    case "workspace":
      return "/workspaces";
    case "brand":
      return "/library/brand";
    case "base_video":
      return "/dashboard";
    case "avatar":
      return "/library/characters";
    case "editor":
      return progress.baseVideoProjectId
        ? `/projects/${encodeURIComponent(progress.baseVideoProjectId)}/edit`
        : "/dashboard";
  }
}

function storageKey(workspaceId?: string): string {
  return `sceneflow_funnel_${workspaceId || "default"}`;
}

export function readFunnelProgress(workspaceId?: string): FunnelProgress {
  if (typeof window === "undefined") {
    return { ...EMPTY_FUNNEL_PROGRESS, workspaceId };
  }
  try {
    const raw = window.localStorage.getItem(storageKey(workspaceId));
    if (!raw) return { ...EMPTY_FUNNEL_PROGRESS, workspaceId };
    const parsed = JSON.parse(raw) as Partial<FunnelProgress>;
    return {
      ...EMPTY_FUNNEL_PROGRESS,
      ...parsed,
      workspaceId: workspaceId ?? parsed.workspaceId,
    };
  } catch {
    return { ...EMPTY_FUNNEL_PROGRESS, workspaceId };
  }
}

export function saveFunnelProgress(
  workspaceId: string | undefined,
  patch: Partial<FunnelProgress>,
): FunnelProgress {
  const current = readFunnelProgress(workspaceId);
  const next: FunnelProgress = {
    ...current,
    ...patch,
    workspaceId: workspaceId ?? patch.workspaceId ?? current.workspaceId,
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(storageKey(next.workspaceId), JSON.stringify(next));
    } catch {
      // Ignore storage quota errors in restricted environments.
    }
  }
  return next;
}
