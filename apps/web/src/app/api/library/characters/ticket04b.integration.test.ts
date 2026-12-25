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
import { createDefaultProviderRouter } from "@sceneflow/provider-router";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import {
  handleCreateCharacter,
  handleListCharacters,
  resetCharacterIdempotencyForTests,
} from "@/lib/library-handlers";
import { handlePresignUpload } from "@/lib/upload-handlers";

describe("Ticket 04b — Animated Video Avatar Twin (Plan Gating, Calibration Bounds & Persistence)", () => {
  let client: PGlite;
  let db: DrizzleDb;
  let starterWsId: string;
  let growthWsId: string;
  let agencyWsId: string;

  beforeAll(async () => {
    client = new PGlite({ extensions: { vector } });
    await runMigrations(client);
    db = createPgliteDrizzle(client);

    const starter = await createWorkspaceWithPlaybook(db, {
      name: "Starter WS",
      playbookType: "creator",
      ownerUserId: "user_starter",
    });
    starterWsId = starter.workspace.id;

    const growth = await createWorkspaceWithPlaybook(db, {
      name: "Growth WS",
      playbookType: "creator",
      ownerUserId: "user_growth",
    });
    growthWsId = growth.workspace.id;
    await db
      .update(schema.workspaces)
      .set({ planTier: "growth" })
      .where(eq(schema.workspaces.id, growthWsId));

    const agency = await createWorkspaceWithPlaybook(db, {
      name: "Agency WS",
      playbookType: "agency",
      ownerUserId: "user_agency",
    });
    agencyWsId = agency.workspace.id;
    await db
      .update(schema.workspaces)
      .set({ planTier: "agency" })
      .where(eq(schema.workspaces.id, agencyWsId));
  });

  afterAll(async () => {
    await client.close();
  });

  beforeEach(() => {
    resetRateLimitsForTests();
    resetCharacterIdempotencyForTests();
  });

  it("rejects Video Twin creation on starter plan with 403 PLAN_UPGRADE_REQUIRED, while allowing synthetic persona", async () => {
    const res = await handleCreateCharacter(
      new Request("http://localhost/api/library/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: starterWsId,
          userId: "user_starter",
          name: "Starter Twin",
          avatarType: "video_twin",
          referenceVideoUrl: "https://r2.sceneflow.local/uploads/twin.webm",
          consentTranscript: "I authorize SceneFlow to create my digital twin.",
          calibrationDurationSec: 35,
        }),
      }),
      { db, router: createDefaultProviderRouter() },
    );

    expect(res.status).toBe(403);
    const body = (await res.json()) as { code?: string };
    expect(body.code).toBe("PLAN_UPGRADE_REQUIRED");

    const synthRes = await handleCreateCharacter(
      new Request("http://localhost/api/library/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: starterWsId,
          userId: "user_starter",
          name: "Starter Synthetic",
          prompt: "studio presenter",
        }),
      }),
      { db, router: createDefaultProviderRouter() },
    );
    expect(synthRes.status).toBe(201);
  });

  it("enforces calibration bounds (20s–90s, <= 150 MB) on avatar_calibration presign", async () => {
    const tooShort = await handlePresignUpload(
      new Request("http://localhost/api/uploads/presign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: growthWsId,
          userId: "user_growth",
          purpose: "avatar_calibration",
          fileName: "short.webm",
          fileSizeBytes: 10 * 1024 * 1024,
          durationSec: 12,
        }),
      }),
      {
        db,
        createPresignedPutUrl: async (key) => ({
          uploadUrl: `https://r2.test/${key}`,
          publicUrl: `https://cdn.test/${key}`,
        }),
      },
    );
    expect(tooShort.status).toBe(400);

    const tooLong = await handlePresignUpload(
      new Request("http://localhost/api/uploads/presign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: growthWsId,
          userId: "user_growth",
          purpose: "avatar_calibration",
          fileName: "long.mp4",
          fileSizeBytes: 50 * 1024 * 1024,
          durationSec: 105,
        }),
      }),
      { db },
    );
    expect(tooLong.status).toBe(400);

    const tooLarge = await handlePresignUpload(
      new Request("http://localhost/api/uploads/presign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: growthWsId,
          userId: "user_growth",
          purpose: "avatar_calibration",
          fileName: "huge.mp4",
          fileSizeBytes: 160 * 1024 * 1024,
          durationSec: 45,
        }),
      }),
      { db },
    );
    expect(tooLarge.status).toBe(400);

    const valid = await handlePresignUpload(
      new Request("http://localhost/api/uploads/presign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: growthWsId,
          userId: "user_growth",
          purpose: "avatar_calibration",
          fileName: "valid-twin.mp4",
          fileSizeBytes: 120 * 1024 * 1024,
          durationSec: 45,
        }),
      }),
      {
        db,
        createPresignedPutUrl: async (key) => ({
          uploadUrl: `https://r2.test/${key}`,
          publicUrl: `https://cdn.test/${key}`,
        }),
      },
    );
    expect(valid.status).toBe(201);
  });

  it("rejects Video Twin without spoken consent (403) and enforces Growth plan limit of 2 Video Twins", async () => {
    const noConsent = await handleCreateCharacter(
      new Request("http://localhost/api/library/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: growthWsId,
          userId: "user_growth",
          name: "No Consent Twin",
          avatarType: "video_twin",
          referenceVideoUrl: "https://cdn.test/twin1.mp4",
          calibrationDurationSec: 40,
        }),
      }),
      { db, router: createDefaultProviderRouter() },
    );
    expect(noConsent.status).toBe(403);

    for (const i of [1, 2]) {
      const ok = await handleCreateCharacter(
        new Request("http://localhost/api/library/characters", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            workspaceId: growthWsId,
            userId: "user_growth",
            name: `Growth Twin ${i}`,
            avatarType: "video_twin",
            referenceVideoUrl: `https://cdn.test/twin-${i}.mp4`,
            consentTranscript: "I authorize SceneFlow to create my digital twin.",
            calibrationDurationSec: 45,
          }),
        }),
        { db, router: createDefaultProviderRouter() },
      );
      expect(ok.status).toBe(201);
    }

    const third = await handleCreateCharacter(
      new Request("http://localhost/api/library/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: growthWsId,
          userId: "user_growth",
          name: "Growth Twin 3",
          avatarType: "video_twin",
          referenceVideoUrl: "https://cdn.test/twin-3.mp4",
          consentTranscript: "I authorize SceneFlow to create my digital twin.",
          calibrationDurationSec: 45,
        }),
      }),
      { db, router: createDefaultProviderRouter() },
    );
    expect(third.status).toBe(403);
    const thirdBody = (await third.json()) as { code?: string };
    expect(thirdBody.code).toBe("VIDEO_TWIN_LIMIT_REACHED");
  });

  it("persists referenceVideoUrl, extractedVoiceRefUrl, and consentTranscript for Agency Video Twin", async () => {
    const createRes = await handleCreateCharacter(
      new Request("http://localhost/api/library/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: agencyWsId,
          userId: "user_agency",
          name: "Thomas Founder Twin",
          language: "fr",
          avatarType: "video_twin",
          referenceVideoUrl: "https://cdn.test/thomas-twin.webm",
          extractedVoiceRefUrl: "https://cdn.test/thomas-twin.webm",
          consentTranscript: "Je soussigné Thomas, autorise SceneFlow à créer mon jumeau vidéo et vocal.",
          calibrationDurationSec: 50,
        }),
      }),
      { db, router: createDefaultProviderRouter() },
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      character: {
        avatarType: string;
        referenceVideoUrl: string;
        extractedVoiceRefUrl: string;
        consentTranscript: string;
      };
    };
    expect(created.character.avatarType).toBe("video_twin");
    expect(created.character.referenceVideoUrl).toBe("https://cdn.test/thomas-twin.webm");
    expect(created.character.extractedVoiceRefUrl).toBe("https://cdn.test/thomas-twin.webm");
    expect(created.character.consentTranscript).toContain("Thomas");

    const listRes = await handleListCharacters(
      new Request(`http://localhost/api/library/characters?workspaceId=${agencyWsId}&userId=user_agency`),
      { db },
    );
    expect(listRes.status).toBe(200);
    const listed = (await listRes.json()) as { characters: Array<{ referenceVideoUrl: string }> };
    expect(listed.characters[0]?.referenceVideoUrl).toBe("https://cdn.test/thomas-twin.webm");
  });
});
