import {
  PGlite,
  vector,
  eq,
  createPgliteDrizzle,
  createWorkspaceWithPlaybook,
  runMigrations,
  schema,
  type DrizzleDb,
} from "@sceneflow/db";
import { ProviderRouter, type AvatarProvider, type VoiceProvider } from "@sceneflow/provider-router";
import { handleCreateCharacter, handleUpdateCharacterPreview } from "@/lib/library-handlers";

describe("Ticket 29 — Zero-Waste Avatar Preview (Voice & On-Demand HeyGen)", () => {
  let client: PGlite;
  let db: DrizzleDb;
  let workspaceId: string;
  let avatarCalls = 0;

  beforeAll(async () => {
    client = new PGlite({ extensions: { vector } });
    await runMigrations(client);
    db = createPgliteDrizzle(client);

    const ws = await createWorkspaceWithPlaybook(db, {
      name: "Zero Waste WS",
      playbookType: "creator",
      ownerUserId: "zw_owner",
      initialCredits: 100,
    });
    workspaceId = ws.workspace.id;
    await db
      .update(schema.workspaces)
      .set({ planTier: "agency" })
      .where(eq(schema.workspaces.id, workspaceId));
  });

  afterAll(async () => {
    await client.close();
  });

  function makeRouter() {
    const voice: VoiceProvider = {
      id: "mock-voice",
      tier: "open_source",
      synthesize: async (input) => ({
        audioUrl: `https://cdn.example.com/audio-${input.language}.mp3`,
        durationMs: 2500,
      }),
    };
    const avatar: AvatarProvider = {
      id: "mock-heygen",
      tier: "premium",
      renderTalkingHead: async () => {
        avatarCalls += 1;
        return { videoUrl: "https://cdn.example.com/heygen-avatar.mp4" };
      },
    };
    return new ProviderRouter([voice], [avatar], []);
  }

  it("skips HeyGen on creation, allows free voice updates, and calls HeyGen only on heygen_video", async () => {
    const router = makeRouter();
    const createRes = await handleCreateCharacter(
      new Request("http://localhost/api/library/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: "zw_owner",
          name: "Thomas",
          language: "fr",
          avatarType: "video_twin",
          referenceVideoUrl: "https://cdn.example.com/twin.mp4",
          realPhotoUrl: "https://cdn.example.com/portrait.jpg",
          consentTranscript: "J'autorise",
          consentStatus: "verified",
        }),
      }),
      { db, router },
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { character: { id: string } };
    expect(avatarCalls).toBe(0);

    // Update voice language to zh without calling HeyGen
    const voiceRes = await handleUpdateCharacterPreview(
      new Request(`http://localhost/api/library/characters/${created.character.id}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: "zw_owner",
          action: "voice",
          language: "zh",
          voiceTone: "energetic",
        }),
      }),
      created.character.id,
      { db, router },
    );
    expect(voiceRes.status).toBe(200);
    const voiceData = (await voiceRes.json()) as {
      character: { voiceProviderConfig: { language: string; previewAudioUrl: string } };
    };
    expect(voiceData.character.voiceProviderConfig.language).toBe("zh");
    expect(voiceData.character.voiceProviderConfig.previewAudioUrl).toBe(
      "https://cdn.example.com/audio-zh.mp3",
    );
    expect(avatarCalls).toBe(0);

    // Explicitly trigger HeyGen video generation
    const hgRes = await handleUpdateCharacterPreview(
      new Request(`http://localhost/api/library/characters/${created.character.id}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: "zw_owner",
          action: "heygen_video",
        }),
      }),
      created.character.id,
      { db, router },
    );
    expect(hgRes.status).toBe(200);
    const hgData = (await hgRes.json()) as {
      character: { voiceProviderConfig: { generatedAvatarUrl?: string } };
    };
    expect(avatarCalls).toBe(1);
    expect(hgData.character.voiceProviderConfig.generatedAvatarUrl).toBe(
      "https://cdn.example.com/heygen-avatar.mp4",
    );
  });
});
