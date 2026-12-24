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
import {
  handleImportRetention,
  handlePatchDirectorRule,
  handlePromoteWinner,
} from "@/lib/analytics-handlers";
import {
  resetAnalyticsIdempotencyForTests,
  syncVariantsRetentionBatch,
  type ExternalProviderError,
} from "@/lib/analytics-service";
import { handleCreateAbHooks, handleCreateProject } from "@/lib/project-handlers";
import { resetRateLimitsForTests } from "@/lib/rate-limit";

describe("Ticket 09 — Retention Curve, Reliability Guardrails & Director Loop (HTTP + DB)", () => {
  let client: PGlite;
  let db: DrizzleDb;
  let workspaceId: string;
  const ownerUserId = "user-ticket09";

  beforeAll(async () => {
    client = new PGlite({ extensions: { vector } });
    await runMigrations(client);
    db = createPgliteDrizzle(client);

    const created = await createWorkspaceWithPlaybook(db, {
      name: "Retention Loop Studio",
      playbookType: "creator",
      ownerUserId,
      initialCredits: 10,
    });
    workspaceId = created.workspace.id;
  });

  beforeEach(() => {
    resetRateLimitsForTests();
    resetAnalyticsIdempotencyForTests();
  });

  afterAll(async () => {
    await client.close();
  });

  it("completes cross-table lifecycle: analytics_retention -> project_variants.is_winner -> director_rules", async () => {
    const projRes = await handleCreateProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          title: "Retention Test Video",
          briefText: "Hook A! Body text.",
          characterId: "char-1",
        }),
      }),
      { db },
    );
    const { project } = (await projRes.json()) as { project: { id: string } };

    const abRes = await handleCreateAbHooks(
      new Request(`http://localhost/api/projects/${project.id}/ab-hooks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, userId: ownerUserId }),
      }),
      project.id,
      { db },
    );
    const { variants } = (await abRes.json()) as { variants: Array<{ id: string; variantLabel: string }> };
    const variantB = variants.find((v) => v.variantLabel === "B")!;

    const importRes = await handleImportRetention(
      new Request("http://localhost/api/analytics/import-screenshot", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "1.2.3.4" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          variantId: variantB.id,
          platform: "tiktok",
          sourceType: "screenshot_vision",
          idempotencyKey: "idem-key-1",
        }),
      }),
      { db },
    );
    expect(importRes.status).toBe(201);

    // Idempotent duplicate call returns 200 without creating a second row
    const dupRes = await handleImportRetention(
      new Request("http://localhost/api/analytics/import-screenshot", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "1.2.3.4" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          variantId: variantB.id,
          platform: "tiktok",
          sourceType: "screenshot_vision",
          idempotencyKey: "idem-key-1",
        }),
      }),
      { db },
    );
    expect(dupRes.status).toBe(200);
    const dupBody = (await dupRes.json()) as { deduplicated: boolean };
    expect(dupBody.deduplicated).toBe(true);

    const retRows = await db
      .select()
      .from(schema.analyticsRetention)
      .where(eq(schema.analyticsRetention.variantId, variantB.id));
    expect(retRows).toHaveLength(1);

    // Promote variant B as winner -> updates project_variants.is_winner & inserts director_rules
    const winRes = await handlePromoteWinner(
      new Request(`http://localhost/api/projects/${project.id}/ab-hooks/winner`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          variantId: variantB.id,
          ruleText: "Lead with contrarian hook in first 2s.",
        }),
      }),
      project.id,
      { db },
    );
    expect(winRes.status).toBe(200);
    const winBody = (await winRes.json()) as {
      winner: { id: string; isWinner: boolean };
      rule: { id: string; source: string; ruleText: string };
    };
    expect(winBody.winner.isWinner).toBe(true);
    expect(winBody.rule.source).toBe("ab_test");

    // Edit rule via PATCH /api/director-rules
    const patchRes = await handlePatchDirectorRule(
      new Request("http://localhost/api/director-rules", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          ruleId: winBody.rule.id,
          isActive: false,
        }),
      }),
      { db },
    );
    expect(patchRes.status).toBe(200);
  });

  it("enforces bounded retries (3 on 5xx, 0 on 4xx), rate limit 429, and batch checkpointing", async () => {
    const projRes = await handleCreateProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          title: "Retry Batch Video",
          briefText: "Hook! Body.",
          characterId: "char-1",
        }),
      }),
      { db },
    );
    const { project } = (await projRes.json()) as { project: { id: string } };
    const abRes = await handleCreateAbHooks(
      new Request(`http://localhost/api/projects/${project.id}/ab-hooks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, userId: ownerUserId }),
      }),
      project.id,
      { db },
    );
    const { variants } = (await abRes.json()) as { variants: Array<{ id: string }> };

    // 1. Transient 503 retries up to 3 attempts and succeeds on 3rd
    let attempts5xx = 0;
    const retryRes = await handleImportRetention(
      new Request("http://localhost/api/analytics/import-screenshot", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "5.5.5.5" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          variantId: variants[0].id,
          platform: "youtube",
          sourceType: "oauth_api",
        }),
      }),
      {
        db,
        extractor: async () => {
          attempts5xx += 1;
          if (attempts5xx < 3) {
            const err = new Error("Service Unavailable") as ExternalProviderError;
            err.statusCode = 503;
            throw err;
          }
          return { retentionCurve: [{ second: 0, retentionPct: 100 }], views: 500, avgWatchTimeSec: 5 };
        },
      },
    );
    expect(retryRes.status).toBe(201);
    expect(attempts5xx).toBe(3);

    // 2. 4xx error makes 0 retries (1 attempt only)
    let attempts4xx = 0;
    const err4xxRes = await handleImportRetention(
      new Request("http://localhost/api/analytics/import-screenshot", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "6.6.6.6" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          variantId: variants[0].id,
          platform: "youtube",
          sourceType: "oauth_api",
        }),
      }),
      {
        db,
        extractor: async () => {
          attempts4xx += 1;
          const err = new Error("Bad Request from YouTube") as ExternalProviderError;
          err.statusCode = 400;
          throw err;
        },
      },
    );
    expect(err4xxRes.status).toBe(400);
    expect(attempts4xx).toBe(1);

    // 3. Batch checkpointing: variant 1 succeeds, variant 2 fails 4xx; retry only processes variant 2
    const calls: string[] = [];
    let failSecond = true;
    const checkpoint = new Set<string>();
    const batch1 = await syncVariantsRetentionBatch(
      db,
      {
        variants: [
          { variantId: variants[0].id, platform: "youtube" },
          { variantId: variants[1].id, platform: "youtube" },
        ],
        completedCheckpointIds: checkpoint,
      },
      async (inp) => {
        calls.push(inp.variantId);
        if (inp.variantId === variants[1].id && failSecond) {
          const err = new Error("Invalid token") as ExternalProviderError;
          err.statusCode = 401;
          throw err;
        }
        return { retentionCurve: [{ second: 0, retentionPct: 100 }], views: 100, avgWatchTimeSec: 4 };
      },
    );
    expect(batch1.synced).toHaveLength(1);
    expect(batch1.failed).toHaveLength(1);

    failSecond = false;
    calls.length = 0;
    const batch2 = await syncVariantsRetentionBatch(
      db,
      {
        variants: [
          { variantId: variants[0].id, platform: "youtube" },
          { variantId: variants[1].id, platform: "youtube" },
        ],
        completedCheckpointIds: checkpoint,
      },
      async (inp) => {
        calls.push(inp.variantId);
        return { retentionCurve: [{ second: 0, retentionPct: 100 }], views: 100, avgWatchTimeSec: 4 };
      },
    );
    expect(batch2.synced).toHaveLength(1);
    expect(calls).toEqual([variants[1].id]);

    // 4. Rate limit 429 after 15 requests from same IP
    for (let i = 0; i < 15; i++) {
      await handleImportRetention(
        new Request("http://localhost/api/analytics/import-screenshot", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "7.7.7.7" },
          body: JSON.stringify({
            workspaceId,
            userId: ownerUserId,
            variantId: variants[0].id,
            platform: "youtube",
          }),
        }),
        { db },
      );
    }
    const rateLimited = await handleImportRetention(
      new Request("http://localhost/api/analytics/import-screenshot", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "7.7.7.7" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          variantId: variants[0].id,
          platform: "youtube",
        }),
      }),
      { db },
    );
    expect(rateLimited.status).toBe(429);
  });
});
