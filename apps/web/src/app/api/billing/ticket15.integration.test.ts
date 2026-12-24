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
  computeStripeTestSignature,
  handleCreateCheckoutSession,
  handleStripeWebhook,
  resetBillingIdempotencyForTests,
} from "@/lib/billing-handlers";
import { handleCreateProject, handleRenderProject } from "@/lib/project-handlers";
import { resetRateLimitsForTests } from "@/lib/rate-limit";

describe("Ticket 15 — Stripe Billing, Idempotent Webhooks & Atomic Credit Concurrency (HTTP + DB)", () => {
  let client: PGlite;
  let db: DrizzleDb;
  let workspaceId: string;
  const ownerUserId = "user-ticket15";
  const stripeSecret = "whsec_test_ticket15";

  beforeAll(async () => {
    client = new PGlite({ extensions: { vector } });
    await runMigrations(client);
    db = createPgliteDrizzle(client);

    const created = await createWorkspaceWithPlaybook(db, {
      name: "Stripe Billing Studio",
      playbookType: "agency",
      ownerUserId,
      initialCredits: 0,
    });
    workspaceId = created.workspace.id;
  });

  beforeEach(() => {
    resetRateLimitsForTests();
    resetBillingIdempotencyForTests();
  });

  afterAll(async () => {
    await client.close();
  });

  it("processes Stripe webhook idempotently in a single atomic transaction, even when Resend fails", async () => {
    const rawEvent = JSON.stringify({
      id: "evt_stripe_001",
      type: "checkout.session.completed",
      data: {
        object: {
          workspaceId,
          plan: "pro",
          credits: 200,
          customerEmail: "client@agency.com",
        },
      },
    });
    const sig = computeStripeTestSignature(rawEvent, stripeSecret);

    // Invalid signature -> 400 immediately
    const badSigRes = await handleStripeWebhook(
      new Request("http://localhost/api/webhooks/stripe", {
        method: "POST",
        headers: { "Content-Type": "application/json", "stripe-signature": "t=1,v1=bad" },
        body: rawEvent,
      }),
      { db, webhookSecret: stripeSecret },
    );
    expect(badSigRes.status).toBe(400);

    // Valid signature + failing Resend sandbox -> still 200 and commits +200 credits atomically!
    const okRes = await handleStripeWebhook(
      new Request("http://localhost/api/webhooks/stripe", {
        method: "POST",
        headers: { "Content-Type": "application/json", "stripe-signature": sig },
        body: rawEvent,
      }),
      {
        db,
        webhookSecret: stripeSecret,
        emailProvider: {
          async send() {
            throw new Error("You can only send testing emails to your own email address");
          },
        },
      },
    );
    expect(okRes.status).toBe(200);
    const okBody = (await okRes.json()) as {
      deduplicated: boolean;
      creditBalance: number;
      emailSent: boolean;
    };
    expect(okBody.deduplicated).toBe(false);
    expect(okBody.creditBalance).toBe(200);
    expect(okBody.emailSent).toBe(false);

    // Duplicate event.id -> deduplicated: true, balance stays 200
    const dupRes = await handleStripeWebhook(
      new Request("http://localhost/api/webhooks/stripe", {
        method: "POST",
        headers: { "Content-Type": "application/json", "stripe-signature": sig },
        body: rawEvent,
      }),
      { db, webhookSecret: stripeSecret },
    );
    expect(dupRes.status).toBe(200);
    const dupBody = (await dupRes.json()) as { deduplicated: boolean; creditBalance: number };
    expect(dupBody.deduplicated).toBe(true);
    expect(dupBody.creditBalance).toBe(200);

    const ledgerRows = await db
      .select()
      .from(schema.creditLedger)
      .where(eq(schema.creditLedger.stripeEventId, "evt_stripe_001"));
    expect(ledgerRows).toHaveLength(1);
  });

  it("prevents concurrent render requests from driving credit_balance negative and enforces checkout guardrails", async () => {
    const wsCreated = await createWorkspaceWithPlaybook(db, {
      name: "Concurrency Guard Workspace",
      playbookType: "creator",
      ownerUserId,
      initialCredits: 2,
    });
    const wsId = wsCreated.workspace.id;

    const projRes = await handleCreateProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: wsId,
          userId: ownerUserId,
          title: "Concurrent Render Video",
          briefText: "Hook! Body.",
          characterId: "char-1",
        }),
      }),
      { db },
    );
    const { project } = (await projRes.json()) as { project: { id: string } };

    // Fire 5 concurrent renders when balance is 2 -> only 2 succeed, 3 get 402, balance never < 0
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        handleRenderProject(
          new Request(`http://localhost/api/projects/${project.id}/render`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-forwarded-for": `15.0.0.${i}` },
            body: JSON.stringify({ workspaceId: wsId, userId: ownerUserId }),
          }),
          project.id,
          { db },
        ),
      ),
    );

    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(2);
    expect(statuses.filter((s) => s === 402)).toHaveLength(3);

    const [wsAfter] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, wsId));
    expect(wsAfter.creditBalance).toBe(0);

    // Checkout idempotency + rate limit 429
    const ck1 = await handleCreateCheckoutSession(
      new Request("http://localhost/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "15.1.1.1" },
        body: JSON.stringify({ workspaceId: wsId, userId: ownerUserId, plan: "creator", idempotencyKey: "ck-1" }),
      }),
      { db },
    );
    expect(ck1.status).toBe(201);
    const ck2 = await handleCreateCheckoutSession(
      new Request("http://localhost/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "15.1.1.1" },
        body: JSON.stringify({ workspaceId: wsId, userId: ownerUserId, plan: "creator", idempotencyKey: "ck-1" }),
      }),
      { db },
    );
    expect(ck2.status).toBe(200);
    expect(((await ck2.json()) as { deduplicated: boolean }).deduplicated).toBe(true);

    for (let i = 0; i < 8; i++) {
      await handleCreateCheckoutSession(
        new Request("http://localhost/api/billing/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "15.1.1.1" },
          body: JSON.stringify({ workspaceId: wsId, userId: ownerUserId, plan: "creator" }),
        }),
        { db },
      );
    }
    const rlRes = await handleCreateCheckoutSession(
      new Request("http://localhost/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "15.1.1.1" },
        body: JSON.stringify({ workspaceId: wsId, userId: ownerUserId, plan: "creator" }),
      }),
      { db },
    );
    expect(rlRes.status).toBe(429);
  });
});
