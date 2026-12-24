import {
  PGlite,
  vector,
  eq,
  createPgliteDrizzle,
  runMigrations,
  schema,
  type DrizzleDb,
} from "@sceneflow/db";
import { InMemoryEmailProvider } from "@/lib/email";
import { resetRateLimitsForTests } from "@/lib/rate-limit";
import {
  handleSignup,
  handleLogin,
  handleResetPassword,
  handleCreateWorkspace,
} from "@/lib/route-handlers";

describe("Ticket 02 — Auth, Resend, Rate Limiting & Playbook Onboarding (HTTP + DB)", () => {
  let client: PGlite;
  let db: DrizzleDb;
  let emailProvider: InMemoryEmailProvider;

  beforeAll(async () => {
    client = new PGlite({ extensions: { vector } });
    await runMigrations(client);
    db = createPgliteDrizzle(client);
  });

  beforeEach(() => {
    resetRateLimitsForTests();
    emailProvider = new InMemoryEmailProvider();
  });

  afterAll(async () => {
    await client.close();
  });

  it("completes signup -> login -> reset-password -> workspace onboarding across direct & adjacent DB tables", async () => {
    const signupReq = new Request("http://localhost/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "1.1.1.1" },
      body: JSON.stringify({ email: "founder@sceneflow.ai", password: "StrongPassword123" }),
    });
    const signupRes = await handleSignup(signupReq, { db, emailProvider });
    expect(signupRes.status).toBe(201);
    const { user } = (await signupRes.json()) as { user: { id: string; email: string } };

    // Assert Resend email + auth_tokens row
    expect(emailProvider.sent).toHaveLength(1);
    expect(emailProvider.sent[0].subject).toContain("Verify your SceneFlow account");
    const tokens = await db.select().from(schema.authTokens).where(eq(schema.authTokens.userId, user.id));
    expect(tokens).toHaveLength(1);
    expect(tokens[0].purpose).toBe("verify_email");

    // Login valid & invalid
    const badLogin = await handleLogin(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "founder@sceneflow.ai", password: "WrongPassword" }),
      }),
      { db },
    );
    expect(badLogin.status).toBe(401);

    const goodLogin = await handleLogin(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "founder@sceneflow.ai", password: "StrongPassword123" }),
      }),
      { db },
    );
    expect(goodLogin.status).toBe(200);

    // Reset password sends Resend email + inserts reset_password token
    const resetRes = await handleResetPassword(
      new Request("http://localhost/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "founder@sceneflow.ai" }),
      }),
      { db, emailProvider },
    );
    expect(resetRes.status).toBe(200);
    expect(emailProvider.sent).toHaveLength(2);
    expect(emailProvider.sent[1].subject).toContain("Reset your SceneFlow password");

    // Create workspace with newsroom playbook -> asserts workspaces + workspace_members + director_rules
    const wsRes = await handleCreateWorkspace(
      new Request("http://localhost/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Global News Desk",
          playbookType: "newsroom",
          ownerUserId: user.id,
        }),
      }),
      { db },
    );
    expect(wsRes.status).toBe(201);
    const { workspace } = (await wsRes.json()) as { workspace: { id: string } };

    const members = await db
      .select()
      .from(schema.workspaceMembers)
      .where(eq(schema.workspaceMembers.workspaceId, workspace.id));
    expect(members).toHaveLength(1);
    expect(members[0].role).toBe("admin");

    const rules = await db
      .select()
      .from(schema.directorRules)
      .where(eq(schema.directorRules.workspaceId, workspace.id));
    expect(rules.length).toBeGreaterThanOrEqual(2);
    expect(rules[0].ruleText).toContain("citations");
  });

  it("enforces rate limiting (429) on repeated signup requests", async () => {
    for (let i = 0; i < 10; i++) {
      await handleSignup(
        new Request("http://localhost/api/auth/signup", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-forwarded-for": "9.9.9.9" },
          body: JSON.stringify({ email: `rl${i}@test.com`, password: "Password123" }),
        }),
        { db, emailProvider },
      );
    }

    const blocked = await handleSignup(
      new Request("http://localhost/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "9.9.9.9" },
        body: JSON.stringify({ email: "rl11@test.com", password: "Password123" }),
      }),
      { db, emailProvider },
    );
    expect(blocked.status).toBe(429);
  });

  it("rejects invalid playbook with 400 without creating orphan rows", async () => {
    const beforeWs = await db.select().from(schema.workspaces);
    const badWs = await handleCreateWorkspace(
      new Request("http://localhost/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Invalid", playbookType: "invalid_mode", ownerUserId: "u1" }),
      }),
      { db },
    );
    expect(badWs.status).toBe(400);
    const afterWs = await db.select().from(schema.workspaces);
    expect(afterWs).toHaveLength(beforeWs.length);
  });

  it("completes signup atomically without blocking when Resend fails in testing mode", async () => {
    const failingEmailProvider = {
      async send() {
        throw new Error(
          "You can only send testing emails to your own email address (sceneflow185@gmail.com).",
        );
      },
    };

    const res = await handleSignup(
      new Request("http://localhost/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "2.2.2.2" },
        body: JSON.stringify({ email: "other@example.com", password: "StrongPassword123" }),
      }),
      { db, emailProvider: failingEmailProvider },
    );

    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      user: { id: string; email: string };
      emailSent: boolean;
    };
    expect(body.user.email).toBe("other@example.com");
    expect(body.emailSent).toBe(false);

    const tokens = await db
      .select()
      .from(schema.authTokens)
      .where(eq(schema.authTokens.userId, body.user.id));
    expect(tokens).toHaveLength(1);
    expect(tokens[0].purpose).toBe("verify_email");
  });
});
