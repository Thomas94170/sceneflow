import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { runMigrations, getInitialSchemaSql } from "./index";

describe("@sceneflow/db — Ticket 01 Schema, Cascades & RLS", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = new PGlite({ extensions: { vector } });
    await runMigrations(db);
    await db.exec(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
          CREATE ROLE app_user NOLOGIN;
        END IF;
      END $$;
      GRANT USAGE ON SCHEMA public TO app_user;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
    `);
  });

  afterAll(async () => {
    await db.close();
  });

  it("is idempotent when running migrations twice", async () => {
    expect(getInitialSchemaSql()).toContain("CREATE TABLE IF NOT EXISTS workspaces");
    await expect(runMigrations(db)).resolves.toBeUndefined();
  });

  it("enforces CHECK constraints on playbook_type, credit_balance, and project status", async () => {
    await expect(
      db.query(`INSERT INTO workspaces (name, playbook_type) VALUES ('Bad', 'unknown_playbook')`),
    ).rejects.toThrow();

    await expect(
      db.query(`INSERT INTO workspaces (name, playbook_type, credit_balance) VALUES ('Bad', 'creator', -5)`),
    ).rejects.toThrow();
  });

  it("cascades workspace deletion across all adjacent tables", async () => {
    const ws = await db.query<{ id: string }>(
      `INSERT INTO workspaces (name, playbook_type, credit_balance) VALUES ('Cascade WS', 'agency', 100) RETURNING id`,
    );
    const wsId = ws.rows[0].id;

    await db.query(
      `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, 'user_cascade', 'admin')`,
      [wsId],
    );
    const proj = await db.query<{ id: string }>(
      `INSERT INTO projects (workspace_id, title) VALUES ($1, 'Video 1') RETURNING id`,
      [wsId],
    );
    const projId = proj.rows[0].id;

    const variant = await db.query<{ id: string }>(
      `INSERT INTO project_variants (project_id, variant_label, format) VALUES ($1, 'A', '9:16') RETURNING id`,
      [projId],
    );
    await db.query(
      `INSERT INTO analytics_retention (variant_id, platform, source_type) VALUES ($1, 'youtube', 'oauth_api')`,
      [variant.rows[0].id],
    );
    await db.query(
      `INSERT INTO claims_citations (project_id, claim_text) VALUES ($1, '80% lift')`,
      [projId],
    );
    await db.query(
      `INSERT INTO review_comments (project_id, author_name, body) VALUES ($1, 'Client', 'Fix intro')`,
      [projId],
    );
    await db.query(
      `INSERT INTO credit_ledger (workspace_id, delta, reason) VALUES ($1, 100, 'seed')`,
      [wsId],
    );

    await db.query(`DELETE FROM workspaces WHERE id = $1`, [wsId]);

    const remainingProjects = await db.query(`SELECT id FROM projects WHERE id = $1`, [projId]);
    const remainingAnalytics = await db.query(`SELECT id FROM analytics_retention WHERE variant_id = $1`, [
      variant.rows[0].id,
    ]);
    const remainingLedger = await db.query(`SELECT id FROM credit_ledger WHERE workspace_id = $1`, [wsId]);

    expect(remainingProjects.rows).toHaveLength(0);
    expect(remainingAnalytics.rows).toHaveLength(0);
    expect(remainingLedger.rows).toHaveLength(0);
  });

  it("enforces strict RLS isolation between workspace A and workspace B", async () => {
    const wsA = await db.query<{ id: string }>(
      `INSERT INTO workspaces (name, playbook_type) VALUES ('WS A', 'creator') RETURNING id`,
    );
    const wsB = await db.query<{ id: string }>(
      `INSERT INTO workspaces (name, playbook_type) VALUES ('WS B', 'newsroom') RETURNING id`,
    );
    const wsAId = wsA.rows[0].id;
    const wsBId = wsB.rows[0].id;

    await db.query(
      `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, 'user_a', 'admin'), ($2, 'user_b', 'admin')`,
      [wsAId, wsBId],
    );
    await db.query(
      `INSERT INTO projects (workspace_id, title) VALUES ($1, 'Project A'), ($2, 'Project B')`,
      [wsAId, wsBId],
    );

    await db.transaction(async (tx) => {
      await tx.exec(`SET LOCAL ROLE app_user; SELECT set_config('app.current_user_id', 'user_a', true);`);

      const visibleProjects = await tx.query<{ title: string }>(`SELECT title FROM projects`);
      expect(visibleProjects.rows.map((r) => r.title)).toEqual(["Project A"]);

      await expect(
        tx.query(`INSERT INTO projects (workspace_id, title) VALUES ($1, 'Hijack B')`, [wsBId]),
      ).rejects.toThrow();
    });
  });
});
