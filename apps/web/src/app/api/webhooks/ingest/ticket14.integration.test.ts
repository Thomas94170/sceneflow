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
import { handleWebhookIngest } from "@/lib/ingestion-handlers";
import {
  computeWebhookSignature,
  pollExternalFeedWithCheckpointing,
} from "@/lib/ingestion-service";
import { resetRateLimitsForTests } from "@/lib/rate-limit";

describe("Ticket 14 — Zero-Friction Ingestion, HMAC Webhooks & Draft-First Cap (HTTP + DB)", () => {
  let client: PGlite;
  let db: DrizzleDb;
  let workspaceId: string;
  const ownerUserId = "user-ticket14";
  const secret = "test-webhook-secret";

  beforeAll(async () => {
    client = new PGlite({ extensions: { vector } });
    await runMigrations(client);
    db = createPgliteDrizzle(client);

    const created = await createWorkspaceWithPlaybook(db, {
      name: "Automation Workspace",
      playbookType: "business",
      ownerUserId,
    });
    workspaceId = created.workspace.id;
  });

  beforeEach(() => {
    resetRateLimitsForTests();
  });

  afterAll(async () => {
    await client.close();
  });

  it("validates HMAC, enforces external_id idempotency, and enforces auto_render_monthly_cap", async () => {
    const payload = JSON.stringify({
      sourceTrigger: "webhook",
      externalId: "notion-page-001",
      title: "Product Release 2.0",
      briefText: "Ship faster with SceneFlow! Here are the 3 key updates.",
      autoRenderRequested: true,
    });

    // 1. Invalid signature -> 401
    const badSig = await handleWebhookIngest(
      new Request(`http://localhost/api/webhooks/ingest/${workspaceId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-sceneflow-signature": "bad-sig" },
        body: payload,
      }),
      workspaceId,
      { db, webhookSecret: secret },
    );
    expect(badSig.status).toBe(401);

    // 2. Valid HMAC -> 201 draft project
    const sig = computeWebhookSignature(payload, secret);
    const okRes = await handleWebhookIngest(
      new Request(`http://localhost/api/webhooks/ingest/${workspaceId}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-sceneflow-signature": sig,
          "x-forwarded-for": "14.0.0.1",
        },
        body: payload,
      }),
      workspaceId,
      { db, webhookSecret: secret },
    );
    expect(okRes.status).toBe(201);
    const okBody = (await okRes.json()) as {
      project: { id: string; status: string; externalId: string };
      deduplicated: boolean;
      gpuAutoRenderAllowed: boolean;
    };
    expect(okBody.project.status).toBe("draft");
    expect(okBody.deduplicated).toBe(false);
    expect(okBody.gpuAutoRenderAllowed).toBe(true);

    // 3. Duplicate external_id -> 200 deduplicated, no new row
    const dupRes = await handleWebhookIngest(
      new Request(`http://localhost/api/webhooks/ingest/${workspaceId}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-sceneflow-signature": sig,
          "x-forwarded-for": "14.0.0.2",
        },
        body: payload,
      }),
      workspaceId,
      { db, webhookSecret: secret },
    );
    expect(dupRes.status).toBe(200);
    expect(((await dupRes.json()) as { deduplicated: boolean }).deduplicated).toBe(true);

    const dbProjects = await db
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.workspaceId, workspaceId));
    expect(dbProjects).toHaveLength(1);

    // 4. Lower cap to 1 -> next webhook creates draft with gpuAutoRenderAllowed: false
    await db
      .update(schema.workspaces)
      .set({ autoRenderMonthlyCap: 1 })
      .where(eq(schema.workspaces.id, workspaceId));

    const payload2 = JSON.stringify({
      sourceTrigger: "slack",
      externalId: "slack-msg-002",
      title: "Over Cap Item",
      briefText: "Should stay draft-only without GPU spend.",
      autoRenderRequested: true,
    });
    const sig2 = computeWebhookSignature(payload2, secret);
    const capRes = await handleWebhookIngest(
      new Request(`http://localhost/api/webhooks/ingest/${workspaceId}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-sceneflow-signature": sig2,
          "x-forwarded-for": "14.0.0.3",
        },
        body: payload2,
      }),
      workspaceId,
      { db, webhookSecret: secret },
    );
    expect(capRes.status).toBe(201);
    const capBody = (await capRes.json()) as { capReached: boolean; gpuAutoRenderAllowed: boolean };
    expect(capBody.capReached).toBe(true);
    expect(capBody.gpuAutoRenderAllowed).toBe(false);
  });

  it("retries transient RSS fetch up to 3 attempts, checkpoints items, and enforces 429 rate limit", async () => {
    let fetchAttempts = 0;
    const checkpoint = new Set<string>();

    const rss1 = await pollExternalFeedWithCheckpointing(db, {
      workspaceId,
      sourceTrigger: "rss",
      completedItemIds: checkpoint,
      itemsFetcher: async () => {
        fetchAttempts += 1;
        if (fetchAttempts < 3) throw new Error("RSS timeout 504");
        return [
          { externalId: "rss-1", title: "RSS Item 1", briefText: "First RSS summary." },
          { externalId: "rss-2", title: "RSS Item 2", briefText: "Second RSS summary." },
        ];
      },
    });

    expect(fetchAttempts).toBe(3);
    expect(rss1.ingested).toHaveLength(2);
    expect(rss1.skippedFromCheckpoint).toBe(0);

    // Poll again -> both items skipped from checkpoint
    const rss2 = await pollExternalFeedWithCheckpointing(db, {
      workspaceId,
      sourceTrigger: "rss",
      completedItemIds: checkpoint,
      itemsFetcher: async () => [
        { externalId: "rss-1", title: "RSS Item 1", briefText: "First RSS summary." },
        { externalId: "rss-2", title: "RSS Item 2", briefText: "Second RSS summary." },
      ],
    });
    expect(rss2.ingested).toHaveLength(0);
    expect(rss2.skippedFromCheckpoint).toBe(2);

    // Rate limit 429 after 20 calls
    const rlBody = JSON.stringify({ externalId: "rl", title: "RL", briefText: "RL" });
    const rlSig = computeWebhookSignature(rlBody, secret);
    for (let i = 0; i < 20; i++) {
      await handleWebhookIngest(
        new Request(`http://localhost/api/webhooks/ingest/${workspaceId}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-sceneflow-signature": rlSig,
            "x-forwarded-for": "14.0.0.99",
          },
          body: rlBody,
        }),
        workspaceId,
        { db, webhookSecret: secret },
      );
    }
    const blocked = await handleWebhookIngest(
      new Request(`http://localhost/api/webhooks/ingest/${workspaceId}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-sceneflow-signature": rlSig,
          "x-forwarded-for": "14.0.0.99",
        },
        body: rlBody,
      }),
      workspaceId,
      { db, webhookSecret: secret },
    );
    expect(blocked.status).toBe(429);
  });
});
