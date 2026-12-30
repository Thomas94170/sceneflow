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

describe("Ticket 30 — Multi-Language Avatar & Voice Cache", () => {
  let client: PGlite;
  let db: DrizzleDb;
  let workspaceId: string;
  let voiceCalls = 0;
  let avatarCalls = 0;

  beforeAll(async () => {
    client = new PGlite({ extensions: { vector } });
    await runMigrations(client);
    db = createPgliteDrizzle(client);

    const ws = await createWorkspaceWithPlaybook(db, {
      name: "MultiLang WS",
      playbookType: "creator",
      ownerUserId: "ml_owner",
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
      synthesize: async (input) => {
        voiceCalls += 1;
        return {
          audioUrl: `https://cdn.example.com/audio-${input.language}-${voiceCalls}.mp3`,
          durationMs: 2500,
        };
      },
    };
    const avatar: AvatarProvider = {
      id: "mock-heygen",
      tier: "premium",
      renderTalkingHead: async (input) => {
        avatarCalls += 1;
        return { videoUrl: `https://cdn.example.com/heygen-${avatarCalls}-${encodeURIComponent(input.audioUrl).slice(0, 12)}.mp4` };
      },
    };
    return new ProviderRouter([voice], [avatar], []);
  }

  it("preserves generated HeyGen videos & audio per language and restores cached languages at 0 cost", async () => {
    const router = makeRouter();

    // 1. Create twin in zh (1 voice call, 0 avatar calls)
    const createRes = await handleCreateCharacter(
      new Request("http://localhost/api/library/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: "ml_owner",
          name: "Thomas",
          language: "zh",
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
    expect(voiceCalls).toBe(1);
    expect(avatarCalls).toBe(0);

    // 2. Generate HeyGen video for zh
    const hgZhRes = await handleUpdateCharacterPreview(
      new Request(`http://localhost/api/library/characters/${created.character.id}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, userId: "ml_owner", action: "heygen_video" }),
      }),
      created.character.id,
      { db, router },
    );
    expect(hgZhRes.status).toBe(200);
    const hgZhData = (await hgZhRes.json()) as {
      character: {
        voiceProviderConfig: {
          generatedAvatarUrl: string;
          generatedAvatarsByLang: Record<string, string>;
        };
      };
    };
    const zhVideoUrl = hgZhData.character.voiceProviderConfig.generatedAvatarUrl;
    expect(hgZhData.character.voiceProviderConfig.generatedAvatarsByLang.zh).toBe(zhVideoUrl);
    expect(avatarCalls).toBe(1);

    // 3. Switch to en -> generates en voice, keeps zh video in map
    const enVoiceRes = await handleUpdateCharacterPreview(
      new Request(`http://localhost/api/library/characters/${created.character.id}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: "ml_owner",
          action: "voice",
          language: "en",
        }),
      }),
      created.character.id,
      { db, router },
    );
    expect(enVoiceRes.status).toBe(200);
    expect(voiceCalls).toBe(2);

    // 4. Generate HeyGen video for en
    const hgEnRes = await handleUpdateCharacterPreview(
      new Request(`http://localhost/api/library/characters/${created.character.id}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, userId: "ml_owner", action: "heygen_video" }),
      }),
      created.character.id,
      { db, router },
    );
    expect(hgEnRes.status).toBe(200);
    const hgEnData = (await hgEnRes.json()) as {
      character: {
        voiceProviderConfig: {
          generatedAvatarUrl: string;
          generatedAvatarsByLang: Record<string, string>;
        };
      };
    };
    expect(hgEnData.character.voiceProviderConfig.generatedAvatarsByLang.zh).toBe(zhVideoUrl);
    expect(hgEnData.character.voiceProviderConfig.generatedAvatarsByLang.en).toBe(
      hgEnData.character.voiceProviderConfig.generatedAvatarUrl,
    );
    expect(avatarCalls).toBe(2);

    // 5. Switch back to zh -> restores cached zh audio + zh video with 0 extra calls!
    const backZhRes = await handleUpdateCharacterPreview(
      new Request(`http://localhost/api/library/characters/${created.character.id}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: "ml_owner",
          action: "voice",
          language: "zh",
        }),
      }),
      created.character.id,
      { db, router },
    );
    expect(backZhRes.status).toBe(200);
    const backZhData = (await backZhRes.json()) as {
      cached?: boolean;
      character: { voiceProviderConfig: { generatedAvatarUrl: string } };
    };
    expect(backZhData.cached).toBe(true);
    expect(backZhData.character.voiceProviderConfig.generatedAvatarUrl).toBe(zhVideoUrl);
    expect(voiceCalls).toBe(2);
    expect(avatarCalls).toBe(2);
  });
});
