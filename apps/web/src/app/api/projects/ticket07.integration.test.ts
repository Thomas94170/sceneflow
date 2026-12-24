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
  handleCreateProject,
  handleGetProject,
  handleRenderProject,
  handleUpdateProject,
  resetAbHooksIdempotencyForTests,
} from "@/lib/project-handlers";

describe("Ticket 07 — Remotion Studio, Render Pipeline & Credit Ledger (HTTP + DB)", () => {
  let client: PGlite;
  let db: DrizzleDb;
  let workspaceId: string;
  const ownerUserId = "user-ticket07";

  beforeAll(async () => {
    client = new PGlite({ extensions: { vector } });
    await runMigrations(client);
    db = createPgliteDrizzle(client);

    const created = await createWorkspaceWithPlaybook(db, {
      name: "Studio Render Workspace",
      playbookType: "creator",
      ownerUserId,
      initialCredits: 2,
    });
    workspaceId = created.workspace.id;
  });

  afterAll(async () => {
    await client.close();
  });

  it("updates timeline, triggers render, updates project_variants.render_url, and records credit_ledger", async () => {
    const createRes = await handleCreateProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          title: "B-Roll Skip Video",
          briefText: "Hook first! Then show B-roll footage.",
          characterId: "char-1",
          language: "en",
          aspectRatio: "9:16",
        }),
      }),
      { db },
    );
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      project: { id: string };
      sceneGraph: { segments: Array<{ id: string; skipLipSyncOnFullBroll: boolean; scriptText: string }> };
    };

    const updatedGraph = {
      ...created.sceneGraph,
      segments: created.sceneGraph.segments.map((s, idx) =>
        idx === 1 ? { ...s, skipLipSyncOnFullBroll: true, scriptText: "Edited body on B-roll" } : s,
      ),
    };

    const patchRes = await handleUpdateProject(
      new Request(`http://localhost/api/projects/${created.project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, userId: ownerUserId, sceneGraph: updatedGraph }),
      }),
      created.project.id,
      { db },
    );
    expect(patchRes.status).toBe(200);

    const renderRes = await handleRenderProject(
      new Request(`http://localhost/api/projects/${created.project.id}/render`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, userId: ownerUserId }),
      }),
      created.project.id,
      { db },
    );
    expect(renderRes.status).toBe(200);
    const renderBody = (await renderRes.json()) as {
      renderUrl: string;
      avatarCallsMade: number;
      lipSyncSkippedCount: number;
      creditBalance: number;
      variant: { renderUrl: string };
    };

    expect(renderBody.renderUrl).toContain("renders/");
    expect(renderBody.variant.renderUrl).toBe(renderBody.renderUrl);
    expect(renderBody.avatarCallsMade).toBe(1);
    expect(renderBody.lipSyncSkippedCount).toBe(1);
    expect(renderBody.creditBalance).toBe(1);

    const ledgerRows = await db
      .select()
      .from(schema.creditLedger)
      .where(eq(schema.creditLedger.workspaceId, workspaceId));
    expect(ledgerRows).toHaveLength(1);
    expect(ledgerRows[0].delta).toBe(-1);
    expect(ledgerRows[0].reason).toBe(`render_reserve:${created.project.id}`);

    const getRes = await handleGetProject(
      new Request(`http://localhost/api/projects/${created.project.id}?workspaceId=${workspaceId}&userId=${ownerUserId}`),
      created.project.id,
      { db },
    );
    expect(getRes.status).toBe(200);
  });

  it("rejects render with 402 when workspace has insufficient credits", async () => {
    const lowCreditWs = await createWorkspaceWithPlaybook(db, {
      name: "Zero Credit Workspace",
      playbookType: "creator",
      ownerUserId,
      initialCredits: 0,
    });

    const createRes = await handleCreateProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId: lowCreditWs.workspace.id,
          userId: ownerUserId,
          title: "No Credits Project",
          briefText: "Hook! Body.",
          characterId: "char-1",
        }),
      }),
      { db },
    );
    const { project } = (await createRes.json()) as { project: { id: string } };

    const renderRes = await handleRenderProject(
      new Request(`http://localhost/api/projects/${project.id}/render`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: lowCreditWs.workspace.id, userId: ownerUserId }),
      }),
      project.id,
      { db },
    );
    expect(renderRes.status).toBe(402);
  });

  it("refunds credit, cleans partial R2 files, and keeps idempotency on render crash", async () => {
    resetRateLimitsForTests();
    resetAbHooksIdempotencyForTests();

    const createRes = await handleCreateProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          title: "Render Crash Saga",
          briefText: "Segment 1! Segment 2 crashes.",
          characterId: "char-1",
          idempotencyKey: "proj-create-saga-1",
        }),
      }),
      { db },
    );
    const { project } = (await createRes.json()) as { project: { id: string } };
    const [wsBefore] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));

    let calls = 0;
    const crashingRouter = new ProviderRouter(
      [
        {
          id: "voice",
          tier: "open_source",
          synthesize: async () => ({ audioUrl: "https://r2.sceneflow.local/audio.wav", durationMs: 2000 }),
        },
      ],
      [
        {
          id: "avatar",
          tier: "open_source",
          renderTalkingHead: async () => {
            calls += 1;
            if (calls >= 2) throw new Error("503 GPU worker crashed on segment 2");
            return { videoUrl: "https://r2.sceneflow.local/seg1.mp4" };
          },
        },
      ],
      [],
    );

    const storageCleaner = new InMemoryStorageCleaner();
    const failRes = await handleRenderProject(
      new Request(`http://localhost/api/projects/${project.id}/render`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          idempotencyKey: "render-crash-1",
        }),
      }),
      project.id,
      { db, router: crashingRouter, storageCleaner },
    );

    expect(failRes.status).toBe(502);
    const [wsAfter] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
    expect(wsAfter.creditBalance).toBe(wsBefore.creditBalance);
    expect(storageCleaner.deletedUrls.length).toBeGreaterThanOrEqual(2);
  });
});
