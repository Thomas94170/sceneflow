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
import { handleCreateProject, handleRepurposeProject } from "@/lib/project-handlers";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import { resetRepurposeIdempotencyForTests } from "@/lib/repurpose-service";

describe("Ticket 10 — Multi-Repurposing Pack, Credit Saga & Checkpointing (HTTP + DB)", () => {
  let client: PGlite;
  let db: DrizzleDb;
  let workspaceId: string;
  const ownerUserId = "user-ticket10";

  beforeAll(async () => {
    client = new PGlite({ extensions: { vector } });
    await runMigrations(client);
    db = createPgliteDrizzle(client);

    const created = await createWorkspaceWithPlaybook(db, {
      name: "Repurpose Workspace",
      playbookType: "creator",
      ownerUserId,
      initialCredits: 10,
    });
    workspaceId = created.workspace.id;
  });

  beforeEach(() => {
    resetRateLimitsForTests();
    resetRepurposeIdempotencyForTests();
  });

  afterAll(async () => {
    await client.close();
  });

  it("creates 16:9 and carousel_4_5 variants without altering source 9:16 variant, and supports idempotencyKey", async () => {
    const createRes = await handleCreateProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          title: "Repurpose Source Video",
          briefText: "Hook! Body.",
          characterId: "char-1",
          aspectRatio: "9:16",
        }),
      }),
      { db },
    );
    const { project, variant: source916 } = (await createRes.json()) as {
      project: { id: string };
      variant: { id: string; format: string };
    };
    expect(source916.format).toBe("9:16");

    const repRes = await handleRepurposeProject(
      new Request(`http://localhost/api/projects/${project.id}/repurpose`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.1" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          formats: ["16:9", "carousel_4_5"],
          idempotencyKey: "rep-idem-1",
        }),
      }),
      project.id,
      { db },
    );
    expect(repRes.status).toBe(201);

    const dupRes = await handleRepurposeProject(
      new Request(`http://localhost/api/projects/${project.id}/repurpose`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.1" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          formats: ["16:9", "carousel_4_5"],
          idempotencyKey: "rep-idem-1",
        }),
      }),
      project.id,
      { db },
    );
    expect(dupRes.status).toBe(200);
    expect(((await dupRes.json()) as { deduplicated: boolean }).deduplicated).toBe(true);

    const allVariants = await db
      .select()
      .from(schema.projectVariants)
      .where(eq(schema.projectVariants.projectId, project.id));

    expect(allVariants.some((v) => v.id === source916.id && v.format === "9:16")).toBe(true);
    expect(allVariants.some((v) => v.format === "16:9")).toBe(true);
    expect(allVariants.some((v) => v.format === "carousel_4_5")).toBe(true);
  });

  it("refunds credits and cleans up partial R2 objects on permanent failure, then skips checkpointed 16:9 on resume", async () => {
    const wsCreated = await createWorkspaceWithPlaybook(db, {
      name: "Saga Refund Workspace",
      playbookType: "creator",
      ownerUserId,
      initialCredits: 5,
    });
    const wsId = wsCreated.workspace.id;

    const createRes = await handleCreateProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: wsId,
          userId: ownerUserId,
          title: "Saga Test",
          briefText: "Hook! Body.",
          characterId: "char-1",
        }),
      }),
      { db },
    );
    const { project } = (await createRes.json()) as { project: { id: string } };

    const deletedObjects: string[] = [];
    const failRes = await handleRepurposeProject(
      new Request(`http://localhost/api/projects/${project.id}/repurpose`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.2" },
        body: JSON.stringify({
          workspaceId: wsId,
          userId: ownerUserId,
          formats: ["16:9", "carousel_4_5"],
        }),
      }),
      project.id,
      {
        db,
        repurposeRenderer: async (_graph, format) => {
          if (format === "16:9") {
            return { renderUrl: "https://r2.sceneflow.local/partial-16-9.mp4" };
          }
          throw new Error("Carousel Satori crash");
        },
        storageCleaner: {
          async deleteObject(url) {
            deletedObjects.push(url);
          },
        },
      },
    );
    expect(failRes.status).toBe(400);
    expect(deletedObjects).toEqual(["https://r2.sceneflow.local/partial-16-9.mp4"]);

    const [wsAfterFail] = await db
      .select()
      .from(schema.workspaces)
      .where(eq(schema.workspaces.id, wsId));
    expect(wsAfterFail.creditBalance).toBe(5);

    // Resume with 16:9 already checkpointed -> only carousel_4_5 is rendered
    const renderedFormats: string[] = [];
    const resumeRes = await handleRepurposeProject(
      new Request(`http://localhost/api/projects/${project.id}/repurpose`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.3" },
        body: JSON.stringify({
          workspaceId: wsId,
          userId: ownerUserId,
          formats: ["16:9", "carousel_4_5"],
          completedCheckpointFormats: ["16:9"],
        }),
      }),
      project.id,
      {
        db,
        repurposeRenderer: async (_graph, format) => {
          renderedFormats.push(format);
          return { renderUrl: `https://r2.sceneflow.local/resumed-${format}.pdf` };
        },
      },
    );
    expect(resumeRes.status).toBe(201);
    expect(renderedFormats).toEqual(["carousel_4_5"]);
  });

  it("enforces hard cap (>3 formats -> 400) and rate limit (429)", async () => {
    const createRes = await handleCreateProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          title: "Cap & RL Test",
          briefText: "Hook! Body.",
          characterId: "char-1",
        }),
      }),
      { db },
    );
    const { project } = (await createRes.json()) as { project: { id: string } };

    const tooManyRes = await handleRepurposeProject(
      new Request(`http://localhost/api/projects/${project.id}/repurpose`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.4" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          formats: ["16:9", "carousel_4_5", "thumbnail_16_9", "16:9"],
        }),
      }),
      project.id,
      { db },
    );
    expect(tooManyRes.status).toBe(400);

    for (let i = 0; i < 10; i++) {
      await handleRepurposeProject(
        new Request(`http://localhost/api/projects/${project.id}/repurpose`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.99" },
          body: JSON.stringify({ workspaceId, userId: ownerUserId, formats: ["16:9"] }),
        }),
        project.id,
        { db },
      );
    }
    const rlRes = await handleRepurposeProject(
      new Request(`http://localhost/api/projects/${project.id}/repurpose`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.99" },
        body: JSON.stringify({ workspaceId, userId: ownerUserId, formats: ["16:9"] }),
      }),
      project.id,
      { db },
    );
    expect(rlRes.status).toBe(429);
  });
});
