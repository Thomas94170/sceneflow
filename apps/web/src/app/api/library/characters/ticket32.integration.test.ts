import {
  PGlite,
  vector,
  eq,
  createPgliteDrizzle,
  createWorkspaceWithPlaybook,
  listCharactersByWorkspace,
  runMigrations,
  schema,
  updateCharacterAssets,
  type DrizzleDb,
} from "@sceneflow/db";
import {
  ProviderRouter,
  type AvatarProvider,
  type AvatarRenderInput,
  type VoiceProvider,
} from "@sceneflow/provider-router";
import {
  handleCreateCharacter,
  handleUpdateCharacterPreview,
  normalizePortraitCacheKey,
} from "@/lib/library-handlers";

describe("Ticket 32 — Persist & Reuse HeyGen Photo Avatar ID across retries and languages", () => {
  let client: PGlite;
  let db: DrizzleDb;
  let workspaceId: string;

  beforeAll(async () => {
    client = new PGlite({ extensions: { vector } });
    await runMigrations(client);
    db = createPgliteDrizzle(client);

    const ws = await createWorkspaceWithPlaybook(db, {
      name: "HeyGen Cache WS",
      playbookType: "creator",
      ownerUserId: "hg_owner",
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

  it("persists heygenAvatarId immediately on creation even if /v3/videos fails, then reuses it on retry and new languages", async () => {
    const receivedInputs: AvatarRenderInput[] = [];
    let photoAvatarCreations = 0;
    let shouldFailVideo = true;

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
      renderTalkingHead: async (input) => {
        receivedInputs.push(input);
        let resolvedAvatarId = input.externalAvatarId;
        if (!resolvedAvatarId) {
          photoAvatarCreations += 1;
          resolvedAvatarId = `av_created_${photoAvatarCreations}`;
          await input.onExternalAvatarCreated?.(resolvedAvatarId);
        }
        if (shouldFailVideo) {
          throw new Error("HeyGen /v3/videos transient 502");
        }
        return {
          videoUrl: `https://cdn.example.com/video-${resolvedAvatarId}-${receivedInputs.length}.mp4`,
          externalAvatarId: resolvedAvatarId,
        };
      },
    };

    const router = new ProviderRouter([voice], [avatar], []);

    // 1. Create twin (0 HeyGen calls)
    const createRes = await handleCreateCharacter(
      new Request("http://localhost/api/library/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: "hg_owner",
          name: "Thomas",
          language: "en",
          avatarType: "video_twin",
          referenceVideoUrl: "https://cdn.example.com/twin.mp4",
          realPhotoUrl: "https://r2.example.com/characters/portrait-1.jpg?X-Amz-Signature=sigA",
          consentTranscript: "J'autorise",
          consentStatus: "verified",
        }),
      }),
      { db, router },
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { character: { id: string } };
    expect(photoAvatarCreations).toBe(0);

    // 2. First heygen_video attempt FAILS during /v3/videos AFTER /v3/avatars succeeded
    const failRes = await handleUpdateCharacterPreview(
      new Request(`http://localhost/api/library/characters/${created.character.id}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, userId: "hg_owner", action: "heygen_video" }),
      }),
      created.character.id,
      { db, router },
    );
    expect(failRes.status).toBe(500);
    expect(photoAvatarCreations).toBe(1);

    // Verify heygenAvatarId was ALREADY persisted in DB despite the 500
    const charsAfterFail = await listCharactersByWorkspace(db, workspaceId);
    const afterFail = charsAfterFail.find((c) => c.id === created.character.id)!;
    const cfgAfterFail = (afterFail.voiceProviderConfig ?? {}) as {
      heygenAvatarId?: string;
      heygenAvatarIdsByPortrait?: Record<string, string>;
    };
    expect(cfgAfterFail.heygenAvatarId).toBe("av_created_1");
    expect(cfgAfterFail.heygenAvatarIdsByPortrait?.["https://r2.example.com/characters/portrait-1.jpg"]).toBe(
      "av_created_1",
    );

    // 3. Retry heygen_video -> must reuse av_created_1 without creating a new Photo Avatar!
    shouldFailVideo = false;
    const retryRes = await handleUpdateCharacterPreview(
      new Request(`http://localhost/api/library/characters/${created.character.id}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, userId: "hg_owner", action: "heygen_video" }),
      }),
      created.character.id,
      { db, router },
    );
    expect(retryRes.status).toBe(200);
    expect(photoAvatarCreations).toBe(1);
    expect(receivedInputs[1].externalAvatarId).toBe("av_created_1");

    // 4. Switch language to French & generate heygen_video -> still reuses av_created_1
    const frVoiceRes = await handleUpdateCharacterPreview(
      new Request(`http://localhost/api/library/characters/${created.character.id}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: "hg_owner",
          action: "voice",
          language: "fr",
        }),
      }),
      created.character.id,
      { db, router },
    );
    expect(frVoiceRes.status).toBe(200);

    const frHgRes = await handleUpdateCharacterPreview(
      new Request(`http://localhost/api/library/characters/${created.character.id}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, userId: "hg_owner", action: "heygen_video" }),
      }),
      created.character.id,
      { db, router },
    );
    expect(frHgRes.status).toBe(200);
    expect(photoAvatarCreations).toBe(1);
    expect(receivedInputs[2].externalAvatarId).toBe("av_created_1");

    // 5. Rotating R2 signed URL query params still hits the same cache key,
    // while non-R2 identity params (?id=a vs ?id=b) remain distinct
    expect(
      normalizePortraitCacheKey(
        "https://r2.example.com/characters/portrait-1.jpg?X-Amz-Signature=sigB&Expires=999",
      ),
    ).toBe("https://r2.example.com/characters/portrait-1.jpg");
    expect(normalizePortraitCacheKey("https://img.example.com/avatar?id=a")).not.toBe(
      normalizePortraitCacheKey("https://img.example.com/avatar?id=b"),
    );

    // 6. Changing portrait to a new R2 object path misses cache and creates a new Photo Avatar
    // while preserving the previous portrait's cached ID in heygenAvatarIdsByPortrait
    await updateCharacterAssets(db, {
      characterId: created.character.id,
      workspaceId,
      baseImageUrl: "https://r2.example.com/characters/portrait-2.jpg?X-Amz-Signature=sig2",
    });

    const newPortraitHgRes = await handleUpdateCharacterPreview(
      new Request(`http://localhost/api/library/characters/${created.character.id}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, userId: "hg_owner", action: "heygen_video" }),
      }),
      created.character.id,
      { db, router },
    );
    expect(newPortraitHgRes.status).toBe(200);
    expect(photoAvatarCreations).toBe(2);
    expect(receivedInputs[3].externalAvatarId).toBeUndefined();

    const charsAfter = await listCharactersByWorkspace(db, workspaceId);
    const afterPortrait = charsAfter.find((c) => c.id === created.character.id)!;
    const cfgAfter = (afterPortrait.voiceProviderConfig ?? {}) as {
      heygenAvatarId?: string;
      heygenAvatarIdsByPortrait?: Record<string, string>;
    };
    expect(cfgAfter.heygenAvatarId).toBe("av_created_2");
    expect(cfgAfter.heygenAvatarIdsByPortrait?.["https://r2.example.com/characters/portrait-1.jpg"]).toBe(
      "av_created_1",
    );
    expect(cfgAfter.heygenAvatarIdsByPortrait?.["https://r2.example.com/characters/portrait-2.jpg"]).toBe(
      "av_created_2",
    );
  });
});
