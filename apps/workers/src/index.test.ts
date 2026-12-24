import { ProviderRouter } from "@sceneflow/provider-router";
import type { SceneGraph } from "@sceneflow/timeline-schema";
import { runAbHooksSegmentedRender, runSegmentedRenderJob } from "./index";

describe("runSegmentedRenderJob (Ticket 07 — B-Roll Lip-Sync Skip)", () => {
  it("skips AvatarProvider.renderTalkingHead for segments with skipLipSyncOnFullBroll: true", async () => {
    const avatarCalls: string[] = [];
    const voiceCalls: string[] = [];

    const mockRouter = new ProviderRouter(
      [
        {
          id: "mock-voice",
          tier: "open_source",
          async synthesize(input) {
            voiceCalls.push(input.text);
            return { audioUrl: `https://r2.sceneflow.local/audio/${voiceCalls.length}.wav`, durationMs: 2000 };
          },
        },
      ],
      [
        {
          id: "mock-avatar",
          tier: "open_source",
          async renderTalkingHead(input) {
            avatarCalls.push(input.audioUrl);
            return { videoUrl: `https://r2.sceneflow.local/avatar/${avatarCalls.length}.mp4` };
          },
        },
      ],
      [],
    );

    const sceneGraph: SceneGraph = {
      projectId: "proj-broll-test",
      language: "en",
      rtl: false,
      fps: 30,
      aspectRatio: "9:16",
      characterId: "char-1",
      segments: [
        {
          id: "seg-intro",
          role: "intro",
          startMs: 0,
          endMs: 3000,
          scriptText: "Wait three seconds!",
          skipLipSyncOnFullBroll: false,
          words: [],
          citations: [],
        },
        {
          id: "seg-body-broll",
          role: "body",
          startMs: 3000,
          endMs: 10000,
          scriptText: "Here is full-screen B-roll footage.",
          skipLipSyncOnFullBroll: true,
          words: [],
          citations: [],
        },
      ],
    };

    const result = await runSegmentedRenderJob({
      sceneGraph,
      router: mockRouter,
      uploadToR2: async (key) => `https://cdn.sceneflow.local/${key}`,
    });

    expect(result.status).toBe("completed");
    expect(voiceCalls).toHaveLength(2);
    expect(avatarCalls).toHaveLength(1);
    expect(result.avatarCallsMade).toBe(1);
    expect(result.lipSyncSkippedCount).toBe(1);
    expect(result.updatedSceneGraph.segments[0].avatarVideoUrl).toBeDefined();
    expect(result.updatedSceneGraph.segments[1].avatarVideoUrl).toBeUndefined();
    expect(result.updatedSceneGraph.segments[0].words.length).toBeGreaterThan(0);
    expect(result.renderUrl).toContain("https://cdn.sceneflow.local/renders/");
  });

  it("renders only 3 intro hooks without re-rendering cached body in runAbHooksSegmentedRender", async () => {
    const avatarCalls: string[] = [];
    const mockRouter = new ProviderRouter(
      [
        {
          id: "mock-voice",
          tier: "open_source",
          async synthesize(input) {
            return { audioUrl: `https://r2.sceneflow.local/audio/${encodeURIComponent(input.text)}.wav`, durationMs: 2500 };
          },
        },
      ],
      [
        {
          id: "mock-avatar",
          tier: "open_source",
          async renderTalkingHead(input) {
            avatarCalls.push(input.audioUrl);
            return { videoUrl: `https://r2.sceneflow.local/avatar/${avatarCalls.length}.mp4` };
          },
        },
      ],
      [],
    );

    const sceneGraph: SceneGraph = {
      projectId: "proj-ab",
      language: "en",
      rtl: false,
      fps: 30,
      aspectRatio: "9:16",
      characterId: "char-1",
      segments: [
        {
          id: "seg-intro",
          role: "intro",
          startMs: 0,
          endMs: 3000,
          scriptText: "Hook A",
          skipLipSyncOnFullBroll: false,
          words: [],
          citations: [],
        },
        {
          id: "seg-body",
          role: "body",
          startMs: 3000,
          endMs: 15000,
          scriptText: "Cached body segment",
          skipLipSyncOnFullBroll: false,
          avatarVideoUrl: "https://r2.sceneflow.local/body.mp4",
          words: [],
          citations: [],
        },
      ],
    };

    const res = await runAbHooksSegmentedRender({
      sceneGraph,
      bodyAlreadyRendered: true,
      hooks: [
        { label: "A", hookText: "Hook A" },
        { label: "B", hookText: "Hook B" },
        { label: "C", hookText: "Hook C" },
      ],
      router: mockRouter,
    });

    expect(res.variants).toHaveLength(3);
    expect(res.introGpuCallsMade).toBe(3);
    expect(res.bodyGpuCallsMade).toBe(0);
    expect(avatarCalls).toHaveLength(3);
  });
});
