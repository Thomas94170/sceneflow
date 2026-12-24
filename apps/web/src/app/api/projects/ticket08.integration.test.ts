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
import { ProviderRouter } from "@sceneflow/provider-router";
import { InMemoryStorageCleaner } from "@/lib/storage";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import {
  handleCreateAbHooks,
  handleCreateProject,
  handleRenderProject,
  resetAbHooksIdempotencyForTests,
} from "@/lib/project-handlers";

describe("Ticket 08 — A/B Hooks Lab & Segmented FFmpeg Concatenation (HTTP + DB)", () => {
  let client: PGlite;
  let db: DrizzleDb;
  let workspaceId: string;
  const ownerUserId = "user-ticket08";

  beforeAll(async () => {
    client = new PGlite({ extensions: { vector } });
    await runMigrations(client);
    db = createPgliteDrizzle(client);

    const created = await createWorkspaceWithPlaybook(db, {
      name: "AB Hooks Workspace",
      playbookType: "creator",
      ownerUserId,
      initialCredits: 10,
    });
    workspaceId = created.workspace.id;
  });

  afterAll(async () => {
    await client.close();
  });

  it("creates 3 project_variants (A, B, C) without re-rendering cached body and logs credit_ledger", async () => {
    const createRes = await handleCreateProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          title: "AB Hook Test Video",
          briefText: "Original hook! Detailed body explanation.",
          characterId: "char-1",
          language: "en",
          aspectRatio: "9:16",
        }),
      }),
      { db },
    );
    expect(createRes.status).toBe(201);
    const { project } = (await createRes.json()) as { project: { id: string } };

    // First render caches the body segment
    const renderRes = await handleRenderProject(
      new Request(`http://localhost/api/projects/${project.id}/render`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, userId: ownerUserId }),
      }),
      project.id,
      { db },
    );
    expect(renderRes.status).toBe(200);

    // Now generate 3 A/B hooks — bodyGpuCallsMade must be 0
    const abRes = await handleCreateAbHooks(
      new Request(`http://localhost/api/projects/${project.id}/ab-hooks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          hooks: [
            { label: "A", hookText: "Hook A: Original" },
            { label: "B", hookText: "Hook B: Contrarian" },
            { label: "C", hookText: "Hook C: Question?" },
          ],
        }),
      }),
      project.id,
      { db },
    );

    expect(abRes.status).toBe(201);
    const abBody = (await abRes.json()) as {
      variants: Array<{ variantLabel: string; renderUrl: string }>;
      introGpuCallsMade: number;
      bodyGpuCallsMade: number;
      creditBalance: number;
    };

    expect(abBody.variants).toHaveLength(3);
    expect(abBody.variants.map((v) => v.variantLabel).sort()).toEqual(["A", "B", "C"]);
    expect(abBody.introGpuCallsMade).toBe(3);
    expect(abBody.bodyGpuCallsMade).toBe(0);
    expect(abBody.creditBalance).toBe(8);

    const dbVariants = await db
      .select()
      .from(schema.projectVariants)
      .where(eq(schema.projectVariants.projectId, project.id));
    expect(dbVariants).toHaveLength(3);

    const ledgerRows = await db
      .select()
      .from(schema.creditLedger)
      .where(eq(schema.creditLedger.workspaceId, workspaceId));
    expect(ledgerRows.some((r) => r.reason === `ab_hooks_reserve:${project.id}` && r.delta === -1)).toBe(true);
  });

  it("rolls back all variants, refunds credit, and cleans R2 files if Variant C crashes mid-pipeline", async () => {
    resetRateLimitsForTests();
    resetAbHooksIdempotencyForTests();

    const createRes = await handleCreateProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          title: "Crash Rollback Video",
          briefText: "Testing atomicity when Variant C fails",
          language: "en",
          characterId: "char-1",
        }),
      }),
      { db },
    );
    const { project } = (await createRes.json()) as { project: { id: string } };
    const [wsBefore] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));

    const crashingRouter = new ProviderRouter(
      [
        {
          id: "voice",
          tier: "open_source",
          synthesize: async (input) => ({
            audioUrl: `https://r2.sceneflow.local/audio-${encodeURIComponent(input.text)}.wav`,
            durationMs: 2500,
          }),
        },
      ],
      [
        {
          id: "avatar",
          tier: "open_source",
          renderTalkingHead: async (input) => {
            if (input.audioUrl.includes("3-second%20secret")) {
              throw new Error("503 GPU worker crashed on Variant C");
            }
            return { videoUrl: `https://r2.sceneflow.local/partial-${Date.now()}.mp4` };
          },
        },
      ],
      [],
    );

    const storageCleaner = new InMemoryStorageCleaner();
    const failRes = await handleCreateAbHooks(
      new Request(`http://localhost/api/projects/${project.id}/ab-hooks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          idempotencyKey: "crash-test-key-1",
        }),
      }),
      project.id,
      { db, router: crashingRouter, storageCleaner },
    );

    expect(failRes.status).toBe(502);
    const failBody = (await failRes.json()) as { refunded: boolean };
    expect(failBody.refunded).toBe(true);

    const dbVariants = await db
      .select()
      .from(schema.projectVariants)
      .where(eq(schema.projectVariants.projectId, project.id));
    expect(dbVariants.filter((v) => v.renderUrl !== null)).toHaveLength(0);

    const [wsAfter] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
    expect(wsAfter.creditBalance).toBe(wsBefore.creditBalance);
    expect(storageCleaner.deletedUrls.length).toBeGreaterThanOrEqual(2);
  });

  it("deduplicates double-clicks with idempotencyKey without extra GPU calls or credits", async () => {
    resetRateLimitsForTests();
    resetAbHooksIdempotencyForTests();

    const createRes = await handleCreateProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          title: "Idempotent Video",
          briefText: "Testing double click protection",
          language: "en",
          characterId: "char-1",
        }),
      }),
      { db },
    );
    const { project } = (await createRes.json()) as { project: { id: string } };
    const [wsBefore] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));

    const reqInit = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workspaceId,
        userId: ownerUserId,
        idempotencyKey: "same-click-uuid",
      }),
    };

    const first = await handleCreateAbHooks(
      new Request(`http://localhost/api/projects/${project.id}/ab-hooks`, reqInit),
      project.id,
      { db },
    );
    expect(first.status).toBe(201);

    const second = await handleCreateAbHooks(
      new Request(`http://localhost/api/projects/${project.id}/ab-hooks`, reqInit),
      project.id,
      { db },
    );
    expect(second.status).toBe(201);

    const [wsAfter] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
    expect(wsAfter.creditBalance).toBe(wsBefore.creditBalance - 1);
  });
});
