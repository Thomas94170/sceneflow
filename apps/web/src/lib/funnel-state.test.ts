import {
  EMPTY_FUNNEL_PROGRESS,
  getFunnelStepHref,
  getNextRequiredStep,
  isStepCompleted,
  isStepUnlocked,
  type FunnelProgress,
} from "./funnel-state";

describe("Ticket 23 — Gated Funnel State", () => {
  it("locks all steps after workspace until each previous step is validated", () => {
    const empty: FunnelProgress = { ...EMPTY_FUNNEL_PROGRESS };
    expect(isStepUnlocked(empty, "workspace")).toBe(true);
    expect(isStepUnlocked(empty, "brand")).toBe(false);
    expect(isStepUnlocked(empty, "base_video")).toBe(false);
    expect(isStepUnlocked(empty, "avatar")).toBe(false);
    expect(isStepUnlocked(empty, "editor")).toBe(false);
    expect(getNextRequiredStep(empty)).toBe("workspace");
  });

  it("unlocks steps strictly in sequence: workspace -> brand -> base_video -> avatar -> editor", () => {
    const s1: FunnelProgress = { ...EMPTY_FUNNEL_PROGRESS, workspaceId: "ws-1" };
    expect(isStepCompleted(s1, "workspace")).toBe(true);
    expect(isStepUnlocked(s1, "brand")).toBe(true);
    expect(isStepUnlocked(s1, "base_video")).toBe(false);
    expect(getNextRequiredStep(s1)).toBe("brand");

    const s2: FunnelProgress = { ...s1, brandValidated: true };
    expect(isStepUnlocked(s2, "base_video")).toBe(true);
    expect(isStepUnlocked(s2, "avatar")).toBe(false);
    expect(getNextRequiredStep(s2)).toBe("base_video");

    const s3: FunnelProgress = { ...s2, baseVideoApproved: true, baseVideoProjectId: "proj-1" };
    expect(isStepUnlocked(s3, "avatar")).toBe(true);
    expect(isStepUnlocked(s3, "editor")).toBe(false);
    expect(getNextRequiredStep(s3)).toBe("avatar");

    const s4: FunnelProgress = {
      ...s3,
      avatarValidated: true,
      avatarCharacterId: "char-1",
      avatarVoiceId: "voice-1",
    };
    expect(isStepUnlocked(s4, "editor")).toBe(true);
    expect(getNextRequiredStep(s4)).toBe("editor");
    expect(getFunnelStepHref("editor", s4)).toBe("/projects/proj-1/edit");
  });

  it("keeps editor locked if base video was rejected/unapproved even when projectId exists", () => {
    const unapproved: FunnelProgress = {
      workspaceId: "ws-1",
      brandValidated: true,
      baseVideoProjectId: "proj-1",
      baseVideoApproved: false,
      avatarValidated: true,
      avatarCharacterId: "char-1",
    };
    expect(isStepUnlocked(unapproved, "avatar")).toBe(false);
    expect(isStepUnlocked(unapproved, "editor")).toBe(false);
    expect(getNextRequiredStep(unapproved)).toBe("base_video");
  });
});
