import {
  PGlite,
  vector,
  eq,
  createPgliteDrizzle,
  createWorkspaceWithPlaybook,
  getWorkspaceIntegrationSecret,
  runMigrations,
  schema,
  type DrizzleDb,
  type SocialProvider,
} from "@sceneflow/db";
import { handleCreateProject } from "@/lib/project-handlers";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import { handleApproveProject } from "@/lib/review-handlers";
import {
  handleListIntegrations,
  handleSchedulePublish,
  handleUpsertIntegration,
} from "@/lib/social-handlers";
import {
  resetSocialPublishIdempotencyForTests,
  type PlatformPublishError,
} from "@/lib/social-publish-service";
import { decryptOAuthToken } from "@/lib/token-vault";

describe("Ticket 13 — Social OAuth Vault, Content Calendar & Guardrails (HTTP + DB)", () => {
  let client: PGlite;
  let db: DrizzleDb;
  let workspaceA: string;
  let workspaceB: string;
  const userA = "user-a-13";
  const userB = "user-b-13";

  beforeAll(async () => {
    client = new PGlite({ extensions: { vector } });
    await runMigrations(client);
    db = createPgliteDrizzle(client);

    const a = await createWorkspaceWithPlaybook(db, {
      name: "Agency A",
      playbookType: "agency",
      ownerUserId: userA,
    });
    const b = await createWorkspaceWithPlaybook(db, {
      name: "Agency B",
      playbookType: "agency",
      ownerUserId: userB,
    });
    workspaceA = a.workspace.id;
    workspaceB = b.workspace.id;
  });

  beforeEach(() => {
    resetRateLimitsForTests();
    resetSocialPublishIdempotencyForTests();
  });

  afterAll(async () => {
    await client.close();
  });

  it("encrypts OAuth tokens with AES-256-GCM and isolates integrations per workspace", async () => {
    const saveRes = await handleUpsertIntegration(
      new Request("http://localhost/api/integrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: workspaceA,
          userId: userA,
          provider: "youtube",
          accessToken: "ya29.secret-token-A",
          externalAccountName: "@agency_a",
        }),
      }),
      { db },
    );
    expect(saveRes.status).toBe(201);

    const rawRow = await getWorkspaceIntegrationSecret(db, workspaceA, "youtube");
    expect(rawRow).not.toBeNull();
    expect(rawRow!.encryptedAccessToken).not.toContain("ya29.secret-token-A");
    expect(decryptOAuthToken(rawRow!.encryptedAccessToken)).toBe("ya29.secret-token-A");

    // Workspace B cannot list Workspace A's integrations (403) and has none of its own
    const forbidden = await handleListIntegrations(
      new Request(`http://localhost/api/integrations?workspaceId=${workspaceA}&userId=${userB}`),
      { db },
    );
    expect(forbidden.status).toBe(403);

    const listB = await handleListIntegrations(
      new Request(`http://localhost/api/integrations?workspaceId=${workspaceB}&userId=${userB}`),
      { db },
    );
    expect(((await listB.json()) as { integrations: unknown[] }).integrations).toHaveLength(0);
  });

  it("rejects unapproved project (409), publishes approved project, and updates status + published_post_url", async () => {
    const createRes = await handleCreateProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: workspaceA,
          userId: userA,
          title: "Scheduled Launch Video",
          briefText: "Hook! Body.",
          characterId: "char-1",
        }),
      }),
      { db },
    );
    const { project } = (await createRes.json()) as { project: { id: string } };

    // Unapproved -> 409
    const unapprovedRes = await handleSchedulePublish(
      new Request("http://localhost/api/calendar/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "13.0.0.1" },
        body: JSON.stringify({
          workspaceId: workspaceA,
          userId: userA,
          projectId: project.id,
          platforms: ["youtube", "tiktok"],
        }),
      }),
      { db },
    );
    expect(unapprovedRes.status).toBe(409);

    // Approve project
    await handleApproveProject(
      new Request(`http://localhost/api/projects/${project.id}/approve`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: workspaceA, userId: userA }),
      }),
      project.id,
      { db },
    );

    // Publish with idempotencyKey + checkpointing
    const publishCalls: string[] = [];
    const checkpoint = new Set<SocialProvider>();
    const pubRes = await handleSchedulePublish(
      new Request("http://localhost/api/calendar/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "13.0.0.2" },
        body: JSON.stringify({
          workspaceId: workspaceA,
          userId: userA,
          projectId: project.id,
          platforms: ["youtube", "tiktok"],
          idempotencyKey: "sched-idem-1",
        }),
      }),
      {
        db,
        completedPlatforms: checkpoint,
        publisher: async (inp) => {
          publishCalls.push(inp.platform);
          return { postUrl: `https://${inp.platform}.com/post/${inp.projectId}` };
        },
      },
    );
    expect(pubRes.status).toBe(201);
    expect(publishCalls).toEqual(["youtube", "tiktok"]);

    const [dbProj] = await db.select().from(schema.projects).where(eq(schema.projects.id, project.id));
    expect(dbProj.status).toBe("published");
    const variants = await db
      .select()
      .from(schema.projectVariants)
      .where(eq(schema.projectVariants.projectId, project.id));
    expect(variants[0].publishedPostUrl).toBe(`https://youtube.com/post/${project.id}`);

    // Retry with same idempotencyKey + checkpoint -> 0 new external calls
    publishCalls.length = 0;
    await handleApproveProject(
      new Request(`http://localhost/api/projects/${project.id}/approve`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: workspaceA, userId: userA }),
      }),
      project.id,
      { db },
    );
    const retryRes = await handleSchedulePublish(
      new Request("http://localhost/api/calendar/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "13.0.0.3" },
        body: JSON.stringify({
          workspaceId: workspaceA,
          userId: userA,
          projectId: project.id,
          platforms: ["youtube", "tiktok"],
          idempotencyKey: "sched-idem-1",
        }),
      }),
      {
        db,
        completedPlatforms: checkpoint,
        publisher: async (inp) => {
          publishCalls.push(inp.platform);
          return { postUrl: "should-not-run" };
        },
      },
    );
    expect(retryRes.status).toBe(201);
    expect(publishCalls).toHaveLength(0);
  });

  it("enforces bounded retries (3 on 5xx, 0 on OAuth 401/403) and rate limit 429", async () => {
    const createRes = await handleCreateProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: workspaceA,
          userId: userA,
          title: "Retry Guardrail Video",
          briefText: "Hook! Body.",
          characterId: "char-1",
        }),
      }),
      { db },
    );
    const { project } = (await createRes.json()) as { project: { id: string } };
    await handleApproveProject(
      new Request(`http://localhost/api/projects/${project.id}/approve`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: workspaceA, userId: userA }),
      }),
      project.id,
      { db },
    );

    let oauthAttempts = 0;
    const authErrRes = await handleSchedulePublish(
      new Request("http://localhost/api/calendar/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "13.0.0.4" },
        body: JSON.stringify({
          workspaceId: workspaceA,
          userId: userA,
          projectId: project.id,
          platforms: ["tiktok"],
        }),
      }),
      {
        db,
        publisher: async () => {
          oauthAttempts += 1;
          const err = new Error("OAuth Token Expired") as PlatformPublishError;
          err.statusCode = 401;
          throw err;
        },
      },
    );
    expect(authErrRes.status).toBe(401);
    expect(oauthAttempts).toBe(1);

    let serverErrAttempts = 0;
    const retry5xxRes = await handleSchedulePublish(
      new Request("http://localhost/api/calendar/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "13.0.0.5" },
        body: JSON.stringify({
          workspaceId: workspaceA,
          userId: userA,
          projectId: project.id,
          platforms: ["youtube"],
        }),
      }),
      {
        db,
        publisher: async () => {
          serverErrAttempts += 1;
          if (serverErrAttempts < 3) {
            const err = new Error("Upstream 503") as PlatformPublishError;
            err.statusCode = 503;
            throw err;
          }
          return { postUrl: "https://youtube.com/shorts/recovered" };
        },
      },
    );
    expect(retry5xxRes.status).toBe(201);
    expect(serverErrAttempts).toBe(3);

    for (let i = 0; i < 10; i++) {
      await handleSchedulePublish(
        new Request("http://localhost/api/calendar/schedule", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "13.0.0.99" },
          body: JSON.stringify({ workspaceId: workspaceA, userId: userA, projectId: project.id }),
        }),
        { db },
      );
    }
    const rlRes = await handleSchedulePublish(
      new Request("http://localhost/api/calendar/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "13.0.0.99" },
        body: JSON.stringify({ workspaceId: workspaceA, userId: userA, projectId: project.id }),
      }),
      { db },
    );
    expect(rlRes.status).toBe(429);
  });
});
