import {
  PGlite,
  vector,
  createPgliteDrizzle,
  createWorkspaceWithPlaybook,
  runMigrations,
  type DrizzleDb,
} from "@sceneflow/db";
import { handleGetBillingStatus } from "@/lib/billing-handlers";
import { handleListCharacters } from "@/lib/library-handlers";
import { handleListProjects } from "@/lib/project-handlers";
import { handleListWorkspaces } from "@/lib/route-handlers";

describe("Ticket 20 — Strict Workspace RBAC & Cross-Tenant Isolation", () => {
  let db: DrizzleDb;
  let wsUserA: string;
  let wsUserB: string;

  beforeAll(async () => {
    const client = new PGlite({ extensions: { vector } });
    await runMigrations(client);
    db = createPgliteDrizzle(client);

    const a = await createWorkspaceWithPlaybook(db, {
      name: "Thomas Starter Studio",
      playbookType: "creator",
      ownerUserId: "user_a_thomas",
      initialCredits: 20,
    });
    wsUserA = a.workspace.id;

    const b = await createWorkspaceWithPlaybook(db, {
      name: "My Workspace 1",
      playbookType: "agency",
      ownerUserId: "user_b_other",
      initialCredits: 1043,
    });
    wsUserB = b.workspace.id;
  });

  it("rejects GET /api/workspaces without userId (401) so other users' workspaces never leak", async () => {
    const res = await handleListWorkspaces(new Request("http://localhost/api/workspaces"), { db });
    expect(res.status).toBe(401);
  });

  it("returns ONLY the authenticated user's own workspace and blocks cross-tenant reads (403)", async () => {
    const resA = await handleListWorkspaces(
      new Request("http://localhost/api/workspaces?userId=user_a_thomas"),
      { db },
    );
    expect(resA.status).toBe(200);
    const dataA = (await resA.json()) as { workspaces: Array<{ id: string; name: string }> };
    expect(dataA.workspaces).toHaveLength(1);
    expect(dataA.workspaces[0].id).toBe(wsUserA);
    expect(dataA.workspaces.some((w) => w.id === wsUserB)).toBe(false);

    // Cross-tenant isolation checks (User A accessing User B's billing, characters, projects -> 403)
    const billRes = await handleGetBillingStatus(
      new Request(`http://localhost/api/billing?workspaceId=${wsUserB}&userId=user_a_thomas`),
      { db },
    );
    expect(billRes.status).toBe(403);

    const charRes = await handleListCharacters(
      new Request(`http://localhost/api/library/characters?workspaceId=${wsUserB}&userId=user_a_thomas`),
      { db },
    );
    expect(charRes.status).toBe(403);

    const projRes = await handleListProjects(
      new Request(`http://localhost/api/projects?workspaceId=${wsUserB}&userId=user_a_thomas`),
      { db },
    );
    expect(projRes.status).toBe(403);
  });
});
