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

  it("validates brollTracks and captionStyle (S/M/L/XL + xPct/yPct)", () => {
    const parsed = SceneGraphSchema.parse({
      projectId: "proj_v2",
      characterId: "char_01",
      captionStyle: { size: "XL", xPct: 50, yPct: 25 },
      brollTracks: [
        {
          id: "broll_1",
          url: "https://player.vimeo.com/external/demo.mp4",
          title: "City Timelapse",
          source: "pexels",
          startMs: 4000,
          endMs: 9000,
          fit: "cover",
          audioMode: "duck_20db",
          showAvatarMedallion: true,
          startOffsetSec: 0,
        },
      ],
      segments: [
        {
          id: "seg_intro",
          role: "intro",
          startMs: 0,
          endMs: 4000,
          scriptText: "Hook",
        },
      ],
    });

    expect(parsed.captionStyle?.size).toBe("XL");
    expect(parsed.captionStyle?.yPct).toBe(25);
    expect(parsed.brollTracks).toHaveLength(1);
    expect(parsed.brollTracks?.[0].source).toBe("pexels");
  });

  it("supports mediaType 'image' on brollTracks for Unsplash and uploaded photos", () => {
    const parsed = SceneGraphSchema.parse({
      projectId: "proj_img",
      characterId: "char_01",
      brollTracks: [
        {
          id: "b_img",
          url: "https://images.unsplash.com/photo-1.jpg",
          title: "Unsplash Studio",
          source: "unsplash",
          mediaType: "image",
          startMs: 1000,
          endMs: 5000,
        },
      ],
      segments: [{ id: "s1", role: "intro", startMs: 0, endMs: 5000, scriptText: "Hi" }],
    });

    expect(parsed.brollTracks?.[0].mediaType).toBe("image");
    expect(parsed.brollTracks?.[0].source).toBe("unsplash");
  });

  it("supports 1:1 aspectRatio and per-segment language, voiceId, and avatarDisplayMode", () => {
    const parsed = SceneGraphSchema.parse({
      projectId: "proj_t23",
      characterId: "char_twin",
      aspectRatio: "1:1",
      segments: [
        {
          id: "app_1",
          role: "intro",
          startMs: 0,
          endMs: 4000,
          scriptText: "Bonjour à tous",
          language: "fr",
          voiceId: "voice_fr_1",
          avatarDisplayMode: "medallion",
        },
        {
          id: "app_2",
          role: "body",
          startMs: 4000,
          endMs: 9000,
          scriptText: "Now let's switch to English",
          language: "en",
          voiceId: "voice_en_1",
          avatarDisplayMode: "focus_cut",
        },
      ],
    });

    expect(parsed.aspectRatio).toBe("1:1");
    expect(parsed.segments[0].language).toBe("fr");
    expect(parsed.segments[0].avatarDisplayMode).toBe("medallion");
    expect(parsed.segments[1].language).toBe("en");
    expect(parsed.segments[1].avatarDisplayMode).toBe("focus_cut");
  });
});
