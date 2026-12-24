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
import { handleCreateAbHooks, handleCreateProject, handleRenderProject } from "@/lib/project-handlers";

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
    expect(ledgerRows.some((r) => r.reason === `ab_hooks:${project.id}` && r.delta === -1)).toBe(true);
  });
});
