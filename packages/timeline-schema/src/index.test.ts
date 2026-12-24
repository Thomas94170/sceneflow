import { SceneGraphSchema } from "./index";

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
});
