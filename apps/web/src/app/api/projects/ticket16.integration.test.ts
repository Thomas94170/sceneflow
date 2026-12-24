import { createHmac } from "node:crypto";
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
import { handleStripeWebhook } from "@/lib/billing-handlers";
import { handleCreateProject, handleRenderProject, resetAbHooksIdempotencyForTests } from "@/lib/project-handlers";
import { resetRateLimitsForTests } from "@/lib/rate-limit";

function signStripe(payload: string, secret: string): string {
  const ts = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", secret).update(`${ts}.${payload}`).digest("hex");
  return `t=${ts},v1=${sig}`;
}

describe("Ticket 16 — Plan-Tier Gating & 2x HeyGen Credit Multiplier (HTTP + DB)", () => {
  let client: PGlite;
  let db: DrizzleDb;
  let starterWsId: string;
  let growthWsId: string;
  const ownerId = "user-ticket16";

  beforeAll(async () => {
    client = new PGlite({ extensions: { vector } });
    await runMigrations(client);
    db = createPgliteDrizzle(client);

    const s = await createWorkspaceWithPlaybook(db, {
      name: "Starter WS",
      playbookType: "creator",
      ownerUserId: ownerId,
      initialCredits: 20,
    });
    const g = await createWorkspaceWithPlaybook(db, {
      name: "Growth WS",
      playbookType: "newsroom",
      ownerUserId: ownerId,
      initialCredits: 0,
    });
    starterWsId = s.workspace.id;
    growthWsId = g.workspace.id;

    // Upgrade Growth WS via Stripe webhook -> sets plan_tier = 'growth' and adds 45 credits
    const rawEvent = JSON.stringify({
      id: "evt_t16_growth",
      type: "checkout.session.completed",
      data: { object: { workspaceId: growthWsId, plan: "growth", credits: 45 } },
    });
    const secret = "whsec_t16";
    const whRes = await handleStripeWebhook(
      new Request("http://localhost/api/webhooks/stripe", {
        method: "POST",
        headers: { "Content-Type": "application/json", "stripe-signature": signStripe(rawEvent, secret) },
        body: rawEvent,
      }),
      { db, webhookSecret: secret },
    );
    expect(whRes.status).toBe(200);
  });

  beforeEach(() => {
    resetRateLimitsForTests();
    resetAbHooksIdempotencyForTests();
  });

  afterAll(async () => {
    await client.close();
  });

  it("blocks Starter workspace from using HeyGen (403) with 0 credits deducted", async () => {
    const pRes = await handleCreateProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: starterWsId,
          userId: ownerId,
          title: "Starter Video",
          briefText: "Hook! Body.",
          characterId: "char-1",
        }),
      }),
      { db },
    );
    const { project } = (await pRes.json()) as { project: { id: string } };

    const renderRes = await handleRenderProject(
      new Request(`http://localhost/api/projects/${project.id}/render`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: starterWsId,
          userId: ownerId,
          avatarEngine: "heygen",
        }),
      }),
      project.id,
      { db },
    );
    expect(renderRes.status).toBe(403);

    const [ws] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, starterWsId));
    expect(ws.creditBalance).toBe(20);
  });

  it("allows Growth workspace to use HeyGen Avatar III and deducts 2 credits (2x multiplier)", async () => {
    const pRes = await handleCreateProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: growthWsId,
          userId: ownerId,
          title: "Growth HeyGen Video",
          briefText: "Hook! Body.",
          characterId: "char-1",
        }),
      }),
      { db },
    );
    const { project } = (await pRes.json()) as { project: { id: string } };

    const renderRes = await handleRenderProject(
      new Request(`http://localhost/api/projects/${project.id}/render`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: growthWsId,
          userId: ownerId,
          voiceEngine: "elevenlabs",
          avatarEngine: "heygen",
        }),
      }),
      project.id,
      { db },
    );
    expect(renderRes.status).toBe(200);
    const body = (await renderRes.json()) as { creditBalance: number };
    expect(body.creditBalance).toBe(43); // 45 - 2 credits
  });
});
