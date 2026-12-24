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
import { handleCreateProject, handleListProjects } from "@/lib/project-handlers";

describe("Ticket 06 — Brief Composer & Director SceneGraph Compilation (HTTP + DB)", () => {
  let client: PGlite;
  let db: DrizzleDb;
  let workspaceId: string;
  const ownerUserId = "user-ticket06";

  beforeAll(async () => {
    client = new PGlite({ extensions: { vector } });
    await runMigrations(client);
    db = createPgliteDrizzle(client);

    const created = await createWorkspaceWithPlaybook(db, {
      name: "Creator Growth Studio",
      playbookType: "creator",
      ownerUserId,
    });
    workspaceId = created.workspace.id;
  });

  afterAll(async () => {
    await client.close();
  });

  it("compiles a brief into SceneGraph and creates projects (draft) + project_variants atomically", async () => {
    const res = await handleCreateProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          title: "Retention Hook Masterclass",
          briefText: "Wait 3 seconds before skipping! Most creators lose 60% of viewers in the intro.",
          characterId: "char-1",
          language: "fr",
          aspectRatio: "4:5",
        }),
      }),
      { db },
    );

    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      project: { id: string; status: string; title: string };
      variant: { id: string; variantLabel: string; format: string };
      sceneGraph: { segments: Array<{ role: string; startMs: number; endMs: number }> };
      systemPrompt: string;
    };

    expect(body.project.status).toBe("draft");
    expect(body.variant.variantLabel).toBe("A");
    expect(body.variant.format).toBe("carousel_4_5");
    expect(body.sceneGraph.segments[0].role).toBe("intro");
    expect(body.sceneGraph.segments[0].startMs).toBe(0);
    expect(body.sceneGraph.segments[0].endMs).toBe(3000);
    expect(body.systemPrompt).toContain("Playbook mode: creator");

    const variants = await db
      .select()
      .from(schema.projectVariants)
      .where(eq(schema.projectVariants.projectId, body.project.id));
    expect(variants).toHaveLength(1);

    const listRes = await handleListProjects(
      new Request(`http://localhost/api/projects?workspaceId=${workspaceId}&userId=${ownerUserId}`),
      { db },
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { projects: Array<{ id: string }> };
    expect(listBody.projects.some((p) => p.id === body.project.id)).toBe(true);
  });

  it("rejects invalid SceneGraph payload with 400 without creating orphan rows", async () => {
    const beforeProjects = await db.select().from(schema.projects);
    const res = await handleCreateProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          title: "Broken SceneGraph",
          sceneGraph: { invalid: true },
        }),
      }),
      { db },
    );

    expect(res.status).toBe(400);
    const afterProjects = await db.select().from(schema.projects);
    expect(afterProjects).toHaveLength(beforeProjects.length);
  });

  it("rejects foreign user with 403", async () => {
    const res = await handleCreateProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: "intruder-user",
          title: "Unauthorized",
          briefText: "Hello",
          characterId: "char-1",
        }),
      }),
      { db },
    );
    expect(res.status).toBe(403);
  });

  it("rejects non-UUID workspaceId and invalid sourceUrl with 400", async () => {
    const badListRes = await handleListProjects(
      new Request(`http://localhost/api/projects?workspaceId=not-a-uuid&userId=${ownerUserId}`),
      { db },
    );
    expect(badListRes.status).toBe(400);

    const badUrlRes = await handleCreateProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          title: "Bad URL",
          briefText: "Hello",
          sourceUrl: "not-a-url",
          characterId: "char-1",
        }),
      }),
      { db },
    );
    expect(badUrlRes.status).toBe(400);
  });
});
