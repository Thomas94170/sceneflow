import {
  PGlite,
  vector,
  eq,
  createPgliteDrizzle,
  createWorkspaceWithPlaybook,
  runMigrations,
  schema,
  upsertWorkspaceMemberRole,
  type DrizzleDb,
} from "@sceneflow/db";
import { handleCreateProject } from "@/lib/project-handlers";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import {
  createReviewToken,
  handleApproveProject,
  handlePostReviewComment,
  handlePublishProject,
  resetReviewIdempotencyForTests,
} from "@/lib/review-handlers";

describe("Ticket 12 — Collaborative Review, RBAC, Publish Gate & Guardrails (HTTP + DB)", () => {
  let client: PGlite;
  let db: DrizzleDb;
  let workspaceId: string;
  const adminUserId = "user-admin-12";
  const creatorUserId = "user-creator-12";
  const reviewerUserId = "user-reviewer-12";

  beforeAll(async () => {
    client = new PGlite({ extensions: { vector } });
    await runMigrations(client);
    db = createPgliteDrizzle(client);

    const created = await createWorkspaceWithPlaybook(db, {
      name: "Agency Review Workspace",
      playbookType: "agency",
      ownerUserId: adminUserId,
    });
    workspaceId = created.workspace.id;

    await upsertWorkspaceMemberRole(db, { workspaceId, userId: creatorUserId, role: "creator" });
    await upsertWorkspaceMemberRole(db, { workspaceId, userId: reviewerUserId, role: "reviewer" });
  });

  beforeEach(() => {
    resetRateLimitsForTests();
    resetReviewIdempotencyForTests();
  });

  afterAll(async () => {
    await client.close();
  });

  it("enforces full lifecycle: draft -> in_review -> 409 publish -> RBAC approve -> 200 publish", async () => {
    const createRes = await handleCreateProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: adminUserId,
          title: "Client Approval Video",
          briefText: "Hook! Body.",
          characterId: "char-1",
        }),
      }),
      { db },
    );
    const { project } = (await createRes.json()) as { project: { id: string; status: string } };
    expect(project.status).toBe("draft");

    const token = createReviewToken(project.id, workspaceId);

    // 1. Client posts timecode comment (transitions draft -> in_review), Resend retries 3x non-blocking
    let emailAttempts = 0;
    const commentRes = await handlePostReviewComment(
      new Request(`http://localhost/api/review/${token}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "12.0.0.1" },
        body: JSON.stringify({
          authorName: "Client Alice",
          timecodeMs: 4500,
          layerTarget: "captions",
          body: "Make caption bigger at 4.5s",
          notifyEmail: "agency@sceneflow.ai",
          idempotencyKey: "cmt-1",
        }),
      }),
      token,
      {
        db,
        emailProvider: {
          async send() {
            emailAttempts += 1;
            throw new Error("Resend temporary outage");
          },
        },
      },
    );
    expect(commentRes.status).toBe(201);
    const commentBody = (await commentRes.json()) as {
      projectStatus: string;
      emailNotification: { sent: boolean; attempts: number };
    };
    expect(commentBody.projectStatus).toBe("in_review");
    expect(emailAttempts).toBe(3);
    expect(commentBody.emailNotification.sent).toBe(false);

    // Idempotent duplicate comment returns 200
    const dupComment = await handlePostReviewComment(
      new Request(`http://localhost/api/review/${token}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "12.0.0.1" },
        body: JSON.stringify({
          authorName: "Client Alice",
          timecodeMs: 4500,
          body: "Make caption bigger at 4.5s",
          idempotencyKey: "cmt-1",
        }),
      }),
      token,
      { db },
    );
    expect(dupComment.status).toBe(200);

    // 2. Publish blocked with 409 Conflict before approval
    const blockedPublish = await handlePublishProject(
      new Request(`http://localhost/api/projects/${project.id}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, userId: adminUserId }),
      }),
      project.id,
      { db },
    );
    expect(blockedPublish.status).toBe(409);

    // 3. Creator cannot approve (403); Reviewer can approve (200)
    const creatorApprove = await handleApproveProject(
      new Request(`http://localhost/api/projects/${project.id}/approve`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, userId: creatorUserId }),
      }),
      project.id,
      { db },
    );
    expect(creatorApprove.status).toBe(403);

    const reviewerApprove = await handleApproveProject(
      new Request(`http://localhost/api/projects/${project.id}/approve`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, userId: reviewerUserId, idempotencyKey: "app-1" }),
      }),
      project.id,
      { db },
    );
    expect(reviewerApprove.status).toBe(200);

    // Revoke approval returns status to in_review and re-locks publish gate (409)
    const revokeRes = await handleApproveProject(
      new Request(`http://localhost/api/projects/${project.id}/approve`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reviewToken: token, action: "revoke" }),
      }),
      project.id,
      { db },
    );
    expect(revokeRes.status).toBe(200);
    expect(((await revokeRes.json()) as { project: { status: string } }).project.status).toBe("in_review");

    const reblockedPublish = await handlePublishProject(
      new Request(`http://localhost/api/projects/${project.id}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, userId: adminUserId }),
      }),
      project.id,
      { db },
    );
    expect(reblockedPublish.status).toBe(409);

    // Re-approve before publishing
    const reApprove = await handleApproveProject(
      new Request(`http://localhost/api/projects/${project.id}/approve`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, userId: reviewerUserId }),
      }),
      project.id,
      { db },
    );
    expect(reApprove.status).toBe(200);

    // 4. Publish succeeds (200) and updates projects.status + project_variants.published_post_url
    const publishRes = await handlePublishProject(
      new Request(`http://localhost/api/projects/${project.id}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: adminUserId,
          publishedPostUrl: "https://youtube.com/shorts/demo123",
        }),
      }),
      project.id,
      { db },
    );
    expect(publishRes.status).toBe(200);

    const [dbProj] = await db.select().from(schema.projects).where(eq(schema.projects.id, project.id));
    expect(dbProj.status).toBe("published");

    const variants = await db
      .select()
      .from(schema.projectVariants)
      .where(eq(schema.projectVariants.projectId, project.id));
    expect(variants[0].publishedPostUrl).toBe("https://youtube.com/shorts/demo123");
  });

  it("enforces rate limiting (429) on public review comment endpoint", async () => {
    const createRes = await handleCreateProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: adminUserId,
          title: "Spam Test",
          briefText: "Hook! Body.",
          characterId: "char-1",
        }),
      }),
      { db },
    );
    const { project } = (await createRes.json()) as { project: { id: string } };
    const token = createReviewToken(project.id, workspaceId);

    for (let i = 0; i < 20; i++) {
      await handlePostReviewComment(
        new Request(`http://localhost/api/review/${token}/comments`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "12.0.0.99" },
          body: JSON.stringify({ authorName: "Bot", body: `Spam ${i}` }),
        }),
        token,
        { db },
      );
    }

    const blocked = await handlePostReviewComment(
      new Request(`http://localhost/api/review/${token}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "12.0.0.99" },
        body: JSON.stringify({ authorName: "Bot", body: "Spam 21" }),
      }),
      token,
      { db },
    );
    expect(blocked.status).toBe(429);
  });
});
