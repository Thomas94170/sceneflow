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
  handleFactCheckProject,
  handleToggleCitationOverlay,
} from "@/lib/fact-check-handlers";
import {
  MAX_CLAIMS_PER_CHECK,
  resetFactCheckIdempotencyForTests,
  type VerifiedClaimResult,
} from "@/lib/fact-check-service";
import { handleCreateProject } from "@/lib/project-handlers";
import { resetRateLimitsForTests } from "@/lib/rate-limit";

describe("Ticket 11 — Fact-Checking (Brave + RAG), Citation Overlays & Guardrails (HTTP + DB)", () => {
  let client: PGlite;
  let db: DrizzleDb;
  let workspaceId: string;
  const ownerUserId = "user-ticket11";

  beforeAll(async () => {
    client = new PGlite({ extensions: { vector } });
    await runMigrations(client);
    db = createPgliteDrizzle(client);

    const created = await createWorkspaceWithPlaybook(db, {
      name: "Newsroom FactCheck Studio",
      playbookType: "newsroom",
      ownerUserId,
    });
    workspaceId = created.workspace.id;
  });

  beforeEach(() => {
    resetRateLimitsForTests();
    resetFactCheckIdempotencyForTests();
  });

  afterAll(async () => {
    await client.close();
  });

  it("populates claims_citations, syncs scene_graph_json, and toggles overlay_enabled across both tables", async () => {
    const createRes = await handleCreateProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          title: "AI Retention Study",
          briefText: "Short hooks boost retention by 42% in 2026. Always verify sources before publishing.",
          characterId: "char-1",
        }),
      }),
      { db },
    );
    const { project } = (await createRes.json()) as { project: { id: string } };

    const fcRes = await handleFactCheckProject(
      new Request(`http://localhost/api/projects/${project.id}/fact-check`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "11.0.0.1" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          idempotencyKey: "fc-idem-1",
          ragSources: [
            {
              title: "Internal Video Benchmark 2026",
              url: "https://research.sceneflow.ai/benchmark-2026",
              content: "Short hooks boost retention by 42% across mobile feeds.",
            },
          ],
        }),
      }),
      project.id,
      { db },
    );

    expect(fcRes.status).toBe(200);
    const fcBody = (await fcRes.json()) as {
      claims: Array<{ id: string; verificationStatus: string; overlayEnabled: boolean }>;
      sceneGraph: { segments: Array<{ citations: Array<{ id: string; enabled: boolean }> }> };
    };
    expect(fcBody.claims.length).toBeGreaterThanOrEqual(2);
    expect(fcBody.claims[0].verificationStatus).toBe("verified");
    expect(fcBody.claims[0].overlayEnabled).toBe(true);

    // Idempotent duplicate call
    const dupRes = await handleFactCheckProject(
      new Request(`http://localhost/api/projects/${project.id}/fact-check`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "11.0.0.1" },
        body: JSON.stringify({ workspaceId, userId: ownerUserId, idempotencyKey: "fc-idem-1" }),
      }),
      project.id,
      { db },
    );
    expect(((await dupRes.json()) as { deduplicated: boolean }).deduplicated).toBe(true);

    // Toggle overlay_enabled to false -> updates both claims_citations and projects.scene_graph_json
    const targetId = fcBody.claims[0].id;
    const toggleRes = await handleToggleCitationOverlay(
      new Request(`http://localhost/api/projects/${project.id}/citations/${targetId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          overlayEnabled: false,
        }),
      }),
      project.id,
      targetId,
      { db },
    );
    expect(toggleRes.status).toBe(200);

    const [dbClaim] = await db
      .select()
      .from(schema.claimsCitations)
      .where(eq(schema.claimsCitations.id, targetId));
    expect(dbClaim.overlayEnabled).toBe(false);

    const [dbProj] = await db
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.id, project.id));
    const sg = dbProj.sceneGraphJson as {
      segments: Array<{ citations: Array<{ id: string; enabled: boolean }> }>;
    };
    const matchingCit = sg.segments.flatMap((s) => s.citations).find((c) => c.id === targetId);
    expect(matchingCit?.enabled).toBe(false);
  });

  it("enforces MAX_CLAIMS_PER_CHECK=20, retries on 429/5xx, checkpointing, and route rate limit 429", async () => {
    const manySentences = Array.from({ length: 28 }, (_, i) => `Claim number ${i + 1} is verifiable.`).join(" ");
    const createRes = await handleCreateProject(
      new Request("http://localhost/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId: ownerUserId,
          title: "Many Claims Video",
          briefText: manySentences,
          characterId: "char-1",
        }),
      }),
      { db },
    );
    const { project } = (await createRes.json()) as { project: { id: string } };

    let searchAttempts = 0;
    const checkpoint = new Map<string, VerifiedClaimResult>();
    const fcRes = await handleFactCheckProject(
      new Request(`http://localhost/api/projects/${project.id}/fact-check`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "11.0.0.2" },
        body: JSON.stringify({ workspaceId, userId: ownerUserId }),
      }),
      project.id,
      {
        db,
        completedCheckpointClaims: checkpoint,
        searchProvider: {
          id: "mock-brave",
          async search(query) {
            searchAttempts += 1;
            if (searchAttempts === 1) {
              const err = new Error("Rate limited") as Error & { statusCode?: number };
              err.statusCode = 429;
              throw err;
            }
            return [{ title: "Brave Source", url: `https://brave.com/?q=${encodeURIComponent(query)}`, snippet: "ok" }];
          },
        },
      },
    );

    expect(fcRes.status).toBe(200);
    const body1 = (await fcRes.json()) as { claims: unknown[] };
    expect(body1.claims).toHaveLength(MAX_CLAIMS_PER_CHECK);

    // Resume with checkpoint populated -> 0 new Brave Search calls
    let resumedCalls = 0;
    const resumeRes = await handleFactCheckProject(
      new Request(`http://localhost/api/projects/${project.id}/fact-check`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "11.0.0.3" },
        body: JSON.stringify({ workspaceId, userId: ownerUserId }),
      }),
      project.id,
      {
        db,
        completedCheckpointClaims: checkpoint,
        searchProvider: {
          id: "mock-brave",
          async search() {
            resumedCalls += 1;
            return [];
          },
        },
      },
    );
    expect(resumeRes.status).toBe(200);
    const resumeBody = (await resumeRes.json()) as { skippedFromCheckpoint: number };
    expect(resumeBody.skippedFromCheckpoint).toBe(MAX_CLAIMS_PER_CHECK);
    expect(resumedCalls).toBe(0);

    // Route rate limit 429 after 10 calls
    for (let i = 0; i < 10; i++) {
      await handleFactCheckProject(
        new Request(`http://localhost/api/projects/${project.id}/fact-check`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "11.0.0.99" },
          body: JSON.stringify({ workspaceId, userId: ownerUserId }),
        }),
        project.id,
        { db, completedCheckpointClaims: checkpoint },
      );
    }
    const rlRes = await handleFactCheckProject(
      new Request(`http://localhost/api/projects/${project.id}/fact-check`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "11.0.0.99" },
        body: JSON.stringify({ workspaceId, userId: ownerUserId }),
      }),
      project.id,
      { db, completedCheckpointClaims: checkpoint },
    );
    expect(rlRes.status).toBe(429);
  });
});
