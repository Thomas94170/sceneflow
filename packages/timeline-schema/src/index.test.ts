import { resolveSegmentDurationMs, SceneGraphSchema } from "./index";

describe("SceneGraphSchema", () => {
  it("validates a multilingual segmented scene graph with RTL and citations", () => {
    const parsed = SceneGraphSchema.parse({
      projectId: "proj_123",
      language: "ar",
      rtl: true,
      fps: 30,
      aspectRatio: "9:16",
      characterId: "char_01",
      segments: [
        {
          id: "seg_intro",
          role: "intro",
          variantLabel: "A",
          startMs: 0,
          endMs: 2800,
          scriptText: "Hook A",
          skipLipSyncOnFullBroll: false,
        },
        {
          id: "seg_body",
          role: "body",
          startMs: 2800,
          endMs: 15000,
          scriptText: "Body content",
          skipLipSyncOnFullBroll: true,
          citations: [
            {
              id: "cit_1",
              claimText: "80% retention lift",
              sourceTitle: "Internal Benchmark",
              sourceUrl: "https://example.com/study",
              verified: true,
              enabled: true,
              startMs: 3000,
              endMs: 6000,
            },
          ],
        },
      ],
    });

    expect(parsed.rtl).toBe(true);
    expect(parsed.segments).toHaveLength(2);
    expect(parsed.segments[1].skipLipSyncOnFullBroll).toBe(true);
  });

  it("rejects empty segments", () => {
    expect(() =>
      SceneGraphSchema.parse({
        projectId: "proj_empty",
        characterId: "char_01",
        segments: [],
      }),
    ).toThrow();
  });

  it("resolves auto, manual auto-extend, stop_on_speech_end, hold_until_target, and cut_at_sec", () => {
    const autoIntro = resolveSegmentDurationMs({
      role: "intro",
      startMs: 0,
      currentDurationMs: 3000,
      speechDurationMs: 4000,
      durationMode: "auto",
    });
    expect(autoIntro.durationMs).toBe(4300);
    expect(autoIntro.warning).toBeUndefined();

    const manualOver = resolveSegmentDurationMs({
      role: "intro",
      startMs: 0,
      currentDurationMs: 3000,
      speechDurationMs: 4000,
      durationMode: "manual",
      introDurationSec: 3,
    });
    expect(manualOver.durationMs).toBe(4300);
    expect(manualOver.warning).toContain("Intro auto-extended");

    const stopEarly = resolveSegmentDurationMs({
      role: "body",
      startMs: 4000,
      currentDurationMs: 12000,
      speechDurationMs: 16000,
      durationMode: "manual",
      targetDurationSec: 30,
      endBehavior: "stop_on_speech_end",
    });
    expect(stopEarly.durationMs).toBe(16300);

    const holdTarget = resolveSegmentDurationMs({
      role: "body",
      startMs: 4000,
      currentDurationMs: 12000,
      speechDurationMs: 16000,
      durationMode: "manual",
      targetDurationSec: 30,
      endBehavior: "hold_until_target",
    });
    expect(holdTarget.durationMs).toBe(26000);

    const cutAt25 = resolveSegmentDurationMs({
      role: "body",
      startMs: 4000,
      currentDurationMs: 12000,
      speechDurationMs: 16000,
      durationMode: "manual",
      targetDurationSec: 30,
      endBehavior: "cut_at_sec",
      cutAtSec: 25,
    });
    expect(cutAt25.durationMs).toBe(21000);
  });
});
