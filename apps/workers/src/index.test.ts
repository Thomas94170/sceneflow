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

  it("retries transient GPU errors up to 3 attempts and resumes from checkpoint without re-running completed hooks", async () => {
    let cAttempts = 0;
    const gpuCalls: string[] = [];

    const flakyRouter = new ProviderRouter(
      [
        {
          id: "mock-voice",
          tier: "open_source",
          synthesize: async (input) => ({
            audioUrl: `https://r2.sceneflow.local/audio-${encodeURIComponent(input.text)}.wav`,
            durationMs: 2500,
          }),
        },
      ],
      [
        {
          id: "mock-avatar",
          tier: "open_source",
          renderTalkingHead: async (input) => {
            gpuCalls.push(input.audioUrl);
            if (input.audioUrl.includes("Hook%20C")) {
              cAttempts += 1;
              if (cAttempts <= 3) {
                throw new Error("503 Service Unavailable transient GPU timeout");
              }
            }
            return { videoUrl: `https://r2.sceneflow.local/head-${gpuCalls.length}.mp4` };
          },
        },
      ],
      [],
    );

    const sceneGraph: SceneGraph = {
      projectId: "proj_checkpoint",
      language: "en",
      rtl: false,
      fps: 30,
      aspectRatio: "9:16",
      characterId: "char_1",
      segments: [
        { id: "intro", role: "intro", startMs: 0, endMs: 2500, scriptText: "Hook A", skipLipSyncOnFullBroll: false, words: [], citations: [] },
        { id: "body", role: "body", startMs: 2500, endMs: 9000, scriptText: "Body", skipLipSyncOnFullBroll: false, avatarVideoUrl: "https://r2.sceneflow.local/body.mp4", words: [], citations: [] },
      ],
    };

    const checkpoint = { completedHooks: {}, generatedUrls: [] as string[] };
    const hooks = [
      { label: "A" as const, hookText: "Hook A" },
      { label: "B" as const, hookText: "Hook B" },
      { label: "C" as const, hookText: "Hook C" },
    ];

    // First run: A & B succeed, C fails after 3 bounded attempts (1 + 2 retries)
    await expect(
      runAbHooksSegmentedRender({
        sceneGraph,
        bodyAlreadyRendered: true,
        hooks,
        router: flakyRouter,
        checkpoint,
        retryBackoffMs: 0,
      }),
    ).rejects.toThrow("503 Service Unavailable");

    expect(cAttempts).toBe(3);
    expect(Object.keys(checkpoint.completedHooks).sort()).toEqual(["A", "B"]);
    const callsBeforeResume = gpuCalls.length;

    // Resume with checkpoint: A & B are skipped, only C runs (1 call)
    const resumed = await runAbHooksSegmentedRender({
      sceneGraph,
      bodyAlreadyRendered: true,
      hooks,
      router: flakyRouter,
      checkpoint,
      retryBackoffMs: 0,
    });

    expect(resumed.variants).toHaveLength(3);
    expect(gpuCalls.length - callsBeforeResume).toBe(1);
    expect(resumed.introGpuCallsMade).toBe(1);
  });

  it("rejects > 3 hooks immediately with NonRetryablePipelineError", async () => {
    const sceneGraph: SceneGraph = {
      projectId: "proj_cap",
      language: "en",
      rtl: false,
      fps: 30,
      aspectRatio: "9:16",
      characterId: "char_1",
      segments: [{ id: "intro", role: "intro", startMs: 0, endMs: 2500, scriptText: "Hook", skipLipSyncOnFullBroll: false, words: [], citations: [] }],
    };

    await expect(
      runAbHooksSegmentedRender({
        sceneGraph,
        bodyAlreadyRendered: true,
        hooks: [
          { label: "A", hookText: "1" },
          { label: "B", hookText: "2" },
          { label: "C", hookText: "3" },
          { label: "A", hookText: "4" },
        ],
      }),
    ).rejects.toThrow("hooks count must be between 1 and 3");
  });

  it("tracks pipMedallionCount when brollMediaUrl + avatarOverlay.enabled is true and skips when disabled", async () => {
    const avatarCalls: string[] = [];
    const mockRouter = new ProviderRouter(
      [
        {
          id: "mock-voice",
          tier: "open_source",
          async synthesize() {
            return { audioUrl: "https://r2.sceneflow.local/audio/v.wav", durationMs: 2000 };
          },
        },
      ],
      [
        {
          id: "mock-avatar",
          tier: "open_source",
          async renderTalkingHead(input) {
            avatarCalls.push(input.audioUrl);
            return { videoUrl: "https://r2.sceneflow.local/avatar/pip.mp4" };
          },
        },
      ],
      [],
    );

    const sceneGraph: SceneGraph = {
      projectId: "proj-pip",
      language: "en",
      rtl: false,
      fps: 30,
      aspectRatio: "9:16",
      characterId: "char-1",
      segments: [
        {
          id: "seg-pip",
          role: "intro",
          startMs: 0,
          endMs: 3000,
          scriptText: "Look at this demo!",
          skipLipSyncOnFullBroll: false,
          brollMediaUrl: "https://r2.sceneflow.local/uploads/demo.mp4",
          avatarOverlay: { enabled: true, shape: "circle", position: "bottom-right", size: "M" },
          backgroundAudioMode: "duck_20db",
          backgroundFit: "contain",
          startOffsetSec: 0,
          words: [],
          citations: [],
        },
        {
          id: "seg-no-pip",
          role: "body",
          startMs: 3000,
          endMs: 10000,
          scriptText: "Original video audio only.",
          skipLipSyncOnFullBroll: false,
          brollMediaUrl: "https://r2.sceneflow.local/uploads/demo.mp4",
          avatarOverlay: { enabled: false, shape: "circle", position: "bottom-right", size: "M" },
          backgroundAudioMode: "original_only",
          backgroundFit: "contain",
          startOffsetSec: 3,
          words: [],
          citations: [],
        },
      ],
    };

    const result = await runSegmentedRenderJob({ sceneGraph, router: mockRouter });
    expect(result.pipMedallionCount).toBe(1);
    expect(result.avatarCallsMade).toBe(1);
    expect(result.lipSyncSkippedCount).toBe(1);
    expect(avatarCalls).toHaveLength(1);
  });

  it("resumes runSegmentedRenderJob from segment checkpoint without re-running completed segments", async () => {
    let seg2Attempts = 0;
    const avatarCalls: string[] = [];

    const flakyRouter = new ProviderRouter(
      [
        {
          id: "voice",
          tier: "open_source",
          synthesize: async (input) => ({
            audioUrl: `https://r2.sceneflow.local/audio-${encodeURIComponent(input.text)}.wav`,
            durationMs: 2000,
          }),
        },
      ],
      [
        {
          id: "avatar",
          tier: "open_source",
          renderTalkingHead: async (input) => {
            avatarCalls.push(input.audioUrl);
            if (input.audioUrl.includes("Seg2")) {
              seg2Attempts += 1;
              if (seg2Attempts <= 3) throw new Error("503 transient error on Seg2");
            }
            return { videoUrl: `https://r2.sceneflow.local/seg-${avatarCalls.length}.mp4` };
          },
        },
      ],
      [],
    );

    const sceneGraph: SceneGraph = {
      projectId: "proj_seg_resume",
      language: "en",
      rtl: false,
      fps: 30,
      aspectRatio: "9:16",
      characterId: "char_1",
      segments: [
        { id: "s1", role: "intro", startMs: 0, endMs: 2000, scriptText: "Seg1", skipLipSyncOnFullBroll: false, words: [], citations: [] },
        { id: "s2", role: "body", startMs: 2000, endMs: 5000, scriptText: "Seg2", skipLipSyncOnFullBroll: false, words: [], citations: [] },
      ],
    };

    const checkpoint = { completedSegments: {}, generatedUrls: [] as string[] };
    await expect(
      runSegmentedRenderJob({ sceneGraph, router: flakyRouter, checkpoint, retryBackoffMs: 0 }),
    ).rejects.toThrow("503 transient error on Seg2");

    expect(Object.keys(checkpoint.completedSegments)).toEqual(["s1"]);
    const callsBeforeResume = avatarCalls.length;

    const resumed = await runSegmentedRenderJob({
      sceneGraph,
      router: flakyRouter,
      checkpoint,
      retryBackoffMs: 0,
    });
    expect(resumed.status).toBe("completed");
    expect(avatarCalls.length - callsBeforeResume).toBe(1);
  });

  it("invokes composeVideo with brollTracks, captionStyle, and timed citations when present", async () => {
    const composeCalls: Array<{
      baseVideoUrl: string;
      brollCount: number;
      captionSize?: string;
      citationsCount: number;
    }> = [];

    const mockRouter = {
      getVoiceProvider: () => ({
        id: "mock-voice",
        tier: "open_source" as const,
        synthesize: async () => ({ audioUrl: "https://r2.example.com/audio.wav", durationMs: 4000 }),
      }),
      getAvatarProvider: () => ({
        id: "mock-avatar",
        tier: "open_source" as const,
        renderTalkingHead: async () => ({ videoUrl: "https://r2.example.com/base.mp4" }),
      }),
      getSearchProvider: () => ({ id: "mock", search: async () => [] }),
      getCharacterImageProvider: () => ({
        id: "mock-img",
        tier: "open_source" as const,
        generateCharacterSheet: async () => ({ baseImageUrl: "https://r2.example.com/c.png", pulidEmbeddingRef: "p" }),
      }),
    } as never;

    const sceneGraph: SceneGraph = {
      projectId: "proj-compose",
      language: "en",
      rtl: false,
      fps: 30,
      aspectRatio: "9:16",
      characterId: "char-1",
      captionStyle: { size: "L", xPct: 50, yPct: 30 },
      brollTracks: [
        {
          id: "b1",
          url: "https://cdn.example.com/broll.mp4",
          title: "B-Roll 1",
          source: "pexels",
          startMs: 1000,
          endMs: 3500,
          fit: "cover",
          audioMode: "mute",
          showAvatarMedallion: true,
          startOffsetSec: 0,
        },
      ],
      segments: [
        {
          id: "s1",
          role: "intro",
          startMs: 0,
          endMs: 4000,
          scriptText: "Hello SceneFlow world",
          skipLipSyncOnFullBroll: false,
          words: [],
          citations: [
            {
              id: "c1",
              claimText: "99% speed",
              sourceTitle: "Benchmark 2026",
              sourceUrl: "https://example.com",
              verified: true,
              enabled: true,
              startMs: 500,
              endMs: 3000,
            },
          ],
        },
      ],
    };

    const result = await runSegmentedRenderJob({
      sceneGraph,
      router: mockRouter,
      composeVideo: async (input) => {
        composeCalls.push({
          baseVideoUrl: input.baseVideoUrl,
          brollCount: input.brollTracks.length,
          captionSize: input.captionStyle?.size,
          citationsCount: input.citations.length,
        });
        return { videoUrl: "https://r2.example.com/composed-final.mp4" };
      },
    });

    expect(composeCalls).toHaveLength(1);
    expect(composeCalls[0].brollCount).toBe(1);
    expect(composeCalls[0].captionSize).toBe("L");
    expect(composeCalls[0].citationsCount).toBe(1);
    expect(result.renderUrl).toBe("https://r2.example.com/composed-final.mp4");
  });
});
