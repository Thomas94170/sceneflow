import type { SceneSegment } from "@sceneflow/timeline-schema";
import { applyEditedScriptToSegments, canProceedToAvatar } from "./base-video-approval";

describe("Ticket 25 — Split Voice/Script vs Video Approval", () => {
  it("requires both voiceApproved and videoApproved before proceeding to Avatar", () => {
    expect(canProceedToAvatar({ voiceApproved: false, videoApproved: false })).toBe(false);
    expect(canProceedToAvatar({ voiceApproved: true, videoApproved: false })).toBe(false);
    expect(canProceedToAvatar({ voiceApproved: false, videoApproved: true })).toBe(false);
    expect(canProceedToAvatar({ voiceApproved: true, videoApproved: true })).toBe(true);
  });

  it("maps edited script lines back onto existing segments without losing timings", () => {
    const segments: SceneSegment[] = [
      {
        id: "seg-1",
        role: "intro",
        startMs: 0,
        endMs: 4000,
        scriptText: "Ancien hook",
        skipLipSyncOnFullBroll: false,
        words: [],
        citations: [],
      },
      {
        id: "seg-2",
        role: "body",
        startMs: 4000,
        endMs: 10000,
        scriptText: "Ancien corps",
        skipLipSyncOnFullBroll: true,
        words: [],
        citations: [],
      },
    ];

    const updated = applyEditedScriptToSegments(segments, "Nouveau hook\nNouveau corps");
    expect(updated[0].scriptText).toBe("Nouveau hook");
    expect(updated[0].startMs).toBe(0);
    expect(updated[1].scriptText).toBe("Nouveau corps");
    expect(updated[1].endMs).toBe(10000);
  });
});
