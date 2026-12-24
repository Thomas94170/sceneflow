import fs from "node:fs";
import path from "node:path";

export type ProjectStatus = "draft" | "in_review" | "approved" | "published";
export type SourceTrigger = "manual" | "rss" | "notion" | "slack" | "webhook";
export type WorkspaceRole = "admin" | "creator" | "reviewer" | "client";
export type PlaybookType = "creator" | "agency" | "newsroom" | "business";

export interface WorkspaceRecord {
  id: string;
  name: string;
  playbookType: PlaybookType;
  creditBalance: number;
  autoRenderMonthlyCap: number;
  c2paEnabled: boolean;
}

export interface DbQueryResult<T = Record<string, unknown>> {
  rows: T[];
}

export interface DbClient {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<DbQueryResult<T>>;
  exec(sql: string): Promise<unknown>;
}

export function getInitialSchemaSql(): string {
  const migrationPath = path.resolve(__dirname, "../migrations/0001_initial_schema.sql");
  return fs.readFileSync(migrationPath, "utf8");
}

export async function runMigrations(db: DbClient): Promise<void> {
  await db.exec(getInitialSchemaSql());
}
