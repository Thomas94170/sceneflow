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
import { ProviderRouter } from "@sceneflow/provider-router";
import { InMemoryStorageCleaner } from "@/lib/storage";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import {
  handleCreateCharacter,
  handleDeleteCharacter,
  handleListCharacters,
  resetCharacterIdempotencyForTests,
} from "@/lib/library-handlers";

describe("Ticket 04 — Library Characters CRUD, ProviderRouter & Workspace Auth (HTTP + DB)", () => {
  let client: PGlite;
  let db: DrizzleDb;
  let wsAId: string;
  let wsBId: string;

  beforeAll(async () => {
    client = new PGlite({ extensions: { vector } });
    await runMigrations(client);
    db = createPgliteDrizzle(client);

    const resA = await createWorkspaceWithPlaybook(db, {
      name: "WS Alpha",
      playbookType: "creator",
      ownerUserId: "owner_a",
    });
    const resB = await createWorkspaceWithPlaybook(db, {
      name: "WS Beta",
      playbookType: "agency",
      ownerUserId: "owner_b",
    });
    wsAId = resA.workspace.id;
    wsBId = resB.workspace.id;
  });

  afterAll(async () => {
    await client.close();
  });

  it("creates, lists, and deletes a character while cleaning up R2 storage", async () => {
    const router = createDefaultProviderRouter();
    const storageCleaner = new InMemoryStorageCleaner();

    const createRes = await handleCreateCharacter(
      new Request("http://localhost/api/library/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: wsAId,
          userId: "owner_a",
          name: "Alex Anchor",
          prompt: "Modern tech presenter",
          language: "ar",
        }),
      }),
      { db, router, storageCleaner },
    );
    expect(createRes.status).toBe(201);
    const { character } = (await createRes.json()) as {
      character: { id: string; baseImageUrl: string; pulidEmbeddingRef: string };
    };
    expect(character.pulidEmbeddingRef).toContain("pulid_");

    const listRes = await handleListCharacters(
      new Request(`http://localhost/api/library/characters?workspaceId=${wsAId}&userId=owner_a`),
      { db },
    );
    expect(listRes.status).toBe(200);
    const { characters } = (await listRes.json()) as { characters: Array<{ id: string }> };
    expect(characters.some((c) => c.id === character.id)).toBe(true);

    // Reject unauthorized workspace access (owner_b trying to delete wsA's character)
    const forbiddenDel = await handleDeleteCharacter(
      new Request(`http://localhost/api/library/characters/${character.id}?workspaceId=${wsAId}&userId=owner_b`, {
        method: "DELETE",
      }),
      character.id,
      { db, storageCleaner },
    );
    expect(forbiddenDel.status).toBe(403);

    // Authorized delete removes DB row + R2 asset
    const delRes = await handleDeleteCharacter(
      new Request(`http://localhost/api/library/characters/${character.id}?workspaceId=${wsAId}&userId=owner_a`, {
        method: "DELETE",
      }),
      character.id,
      { db, storageCleaner },
    );
    expect(delRes.status).toBe(200);
    expect(storageCleaner.deletedUrls).toEqual([character.baseImageUrl]);

    const remaining = await db
      .select()
      .from(schema.libraryCharacters)
      .where(eq(schema.libraryCharacters.id, character.id));
    expect(remaining).toHaveLength(0);
  });

  it("rejects creating a character in a foreign workspace (403)", async () => {
    const res = await handleCreateCharacter(
      new Request("http://localhost/api/library/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: wsBId,
          userId: "owner_a",
          name: "Intruder",
          prompt: "Test",
        }),
      }),
      { db },
    );
    expect(res.status).toBe(403);
  });

  it("cleans up R2 image if TTS fails after character sheet generation and deduplicates idempotencyKey", async () => {
    resetRateLimitsForTests();
    resetCharacterIdempotencyForTests();

    const failingVoiceRouter = new ProviderRouter(
      [
        {
          id: "broken-tts",
          tier: "open_source",
          synthesize: async () => {
            throw new Error("503 TTS service down");
          },
        },
      ],
      [],
      [],
      [
        {
          id: "flux",
          tier: "open_source",
          generateCharacterSheet: async () => ({
            baseImageUrl: "https://r2.sceneflow.local/characters/orphan-sheet.png",
            pulidEmbeddingRef: "pulid_orphan",
          }),
        },
      ],
    );

    const cleaner = new InMemoryStorageCleaner();
    const failRes = await handleCreateCharacter(
      new Request("http://localhost/api/library/characters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: wsAId,
          userId: "owner_a",
          name: "Broken TTS Char",
          prompt: "Studio host",
          idempotencyKey: "char-fail-1",
        }),
      }),
      { db, router: failingVoiceRouter, storageCleaner: cleaner },
    );

    expect(failRes.status).toBe(400);
    expect(cleaner.deletedUrls).toEqual(["https://r2.sceneflow.local/characters/orphan-sheet.png"]);

    // Idempotency deduplication on success
    const reqInit = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workspaceId: wsAId,
        userId: "owner_a",
        name: "Idempotent Char",
        prompt: "Studio host",
        idempotencyKey: "char-idem-1",
      }),
    };
    const r1 = await handleCreateCharacter(new Request("http://localhost/api/library/characters", reqInit), { db });
    const r2 = await handleCreateCharacter(new Request("http://localhost/api/library/characters", reqInit), { db });
    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);
    const b1 = (await r1.json()) as { character: { id: string } };
    const b2 = (await r2.json()) as { character: { id: string } };
    expect(b1.character.id).toBe(b2.character.id);
  });
});
