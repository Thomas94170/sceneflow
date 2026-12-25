import {
  PGlite,
  vector,
  eq,
  createPgliteDrizzle,
  createWorkspaceWithPlaybook,
  createProjectWithInitialVariant,
  runMigrations,
  schema,
  type DrizzleDb,
} from "@sceneflow/db";
import type { ProviderRouter } from "@sceneflow/provider-router";
import { handleDirectorChat, handleVoicePreview } from "@/lib/studio-v3-handlers";
import { resetRateLimitsForTests } from "@/lib/rate-limit";

describe("Ticket 18 — Voice Preview (Listen & Approve) & Iterative Director Chat", () => {
  let db: DrizzleDb;
  let wsId: string;
  let projectId: string;

  beforeAll(async () => {
    const client = new PGlite({ extensions: { vector } });
    await runMigrations(client);
    db = createPgliteDrizzle(client);

    const { workspace } = await createWorkspaceWithPlaybook(db, {
      name: "Studio v3 WS",
      playbookType: "creator",
      ownerUserId: "v3_owner",
    });
    wsId = workspace.id;

    const { project } = await createProjectWithInitialVariant(db, {
      workspaceId: wsId,
      title: "SpaceX Starship",
      format: "9:16",
      sceneGraphJson: {
        projectId: "proj-v3",
        language: "en",
        rtl: false,
        fps: 30,
        aspectRatio: "9:16",
        characterId: "char-1",
        segments: [
          {
            id: "seg_intro",
            role: "intro",
            startMs: 0,
            endMs: 3000,
            scriptText: "First line hook",
            skipLipSyncOnFullBroll: false,
            words: [],
            citations: [],
          },
          {
            id: "seg_body",
            role: "body",
            startMs: 3000,
            endMs: 12000,
            scriptText: "Second line body explanation",
            skipLipSyncOnFullBroll: false,
            words: [],
            citations: [],
          },
        ],
      },
    });
    projectId = project.id;
  });

  beforeEach(() => {
    resetRateLimitsForTests();
  });

  it("blocks unauthorized workspace member with 403 on voice-preview and director-chat", async () => {
    const vRes = await handleVoicePreview(
      new Request(`http://localhost/api/projects/${projectId}/voice-preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: wsId, userId: "intruder" }),
      }),
      projectId,
      { db },
    );
    expect(vRes.status).toBe(403);

    const dRes = await handleDirectorChat(
      new Request(`http://localhost/api/projects/${projectId}/director-chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: wsId, userId: "intruder", prompt: "Make captions XL" }),
      }),
      projectId,
      { db },
    );
    expect(dRes.status).toBe(403);
  });

  it("synthesizes voice-preview without calling avatar lip-sync and persists audioUrls", async () => {
    let avatarCalled = false;
    const mockRouter = {
      getVoiceProvider: () => ({
        id: "mock-voice",
        tier: "open_source" as const,
        synthesize: async (input: { text: string }) => ({
          audioUrl: `https://r2.example.com/${encodeURIComponent(input.text.slice(0, 6))}.wav`,
          durationMs: 3500,
        }),
      }),
      getAvatarProvider: () => ({
        id: "mock-avatar",
        tier: "open_source" as const,
        renderTalkingHead: async () => {
          avatarCalled = true;
          return { videoUrl: "https://r2.example.com/v.mp4" };
        },
      }),
    } as unknown as ProviderRouter;

    const res = await handleVoicePreview(
      new Request(`http://localhost/api/projects/${projectId}/voice-preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: wsId, userId: "v3_owner" }),
      }),
      projectId,
      { db, router: mockRouter },
    );
    expect(res.status).toBe(200);
    expect(avatarCalled).toBe(false);

    const data = (await res.json()) as {
      totalDurationMs: number;
      wordCount: number;
      audioTracks: Array<{ segmentId: string; audioUrl: string; durationMs: number }>;
    };
    expect(data.audioTracks).toHaveLength(2);
    expect(data.totalDurationMs).toBe(7000);
    expect(data.wordCount).toBe(7);
  });

  it("applies iterative director-chat instruction and persists updated SceneGraph in DB", async () => {
    const res = await handleDirectorChat(
      new Request(`http://localhost/api/projects/${projectId}/director-chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: wsId,
          userId: "v3_owner",
          prompt: "Set captions to XL and shorten intro to 2.5s",
        }),
      }),
      projectId,
      { db, openRouterApiKey: "" },
    );
    expect(res.status).toBe(200);

    const data = (await res.json()) as {
      summary: string;
      tasks: string[];
      sceneGraph: { captionStyle?: { size?: string }; durationMode?: string; introDurationSec?: number };
    };
    expect(data.sceneGraph.captionStyle?.size).toBe("XL");
    expect(data.sceneGraph.durationMode).toBe("manual");
    expect(data.sceneGraph.introDurationSec).toBe(2.5);
    expect(data.tasks.length).toBeGreaterThan(0);

    const [row] = await db.select().from(schema.projects).where(eq(schema.projects.id, projectId));
    const persisted = row.sceneGraphJson as { captionStyle?: { size?: string } };
    expect(persisted.captionStyle?.size).toBe("XL");
  });

  it("enforces 429 rate limiting on director-chat", async () => {
    let lastStatus = 0;
    for (let i = 0; i < 21; i++) {
      const res = await handleDirectorChat(
        new Request(`http://localhost/api/projects/${projectId}/director-chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ workspaceId: wsId, userId: "v3_owner", prompt: "captions L" }),
        }),
        projectId,
        { db, openRouterApiKey: "" },
      );
      lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
  });
});
