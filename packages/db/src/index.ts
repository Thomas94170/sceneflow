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
  const candidates = [
    path.resolve(__dirname, "../migrations"),
    path.resolve(process.cwd(), "packages/db/migrations"),
    path.resolve(process.cwd(), "../../packages/db/migrations"),
  ];
  const migrationsDir = candidates.find((dir) => fs.existsSync(dir));
  if (!migrationsDir) {
    throw new Error(`Migrations directory not found. Tried: ${candidates.join(", ")}`);
  }
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  return files.map((f) => fs.readFileSync(path.join(migrationsDir, f), "utf8")).join("\n");
}

export async function runMigrations(db: DbClient): Promise<void> {
  await db.exec(getInitialSchemaSql());
}

export * as schema from "./schema";
export * from "./repositories";
export { eq } from "drizzle-orm";
export { PGlite } from "@electric-sql/pglite";
export { vector } from "@electric-sql/pglite/vector";
