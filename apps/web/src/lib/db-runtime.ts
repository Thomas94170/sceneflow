import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { createPgliteDrizzle, runMigrations, type DrizzleDb } from "@sceneflow/db";

const globalForDb = globalThis as typeof globalThis & {
  __sceneflowDbPromise?: Promise<DrizzleDb>;
};

function resolveDataDir(): string {
  if (process.env.PGLITE_DATA_DIR) {
    return path.resolve(process.env.PGLITE_DATA_DIR);
  }
  const cwd = process.cwd();
  const base = cwd.endsWith(path.join("apps", "web")) ? path.resolve(cwd, "../..") : cwd;
  return path.join(base, ".sceneflow-db");
}

export function getRuntimeDb(): Promise<DrizzleDb> {
  if (!globalForDb.__sceneflowDbPromise) {
    globalForDb.__sceneflowDbPromise = (async () => {
      const dataDir = resolveDataDir();
      fs.mkdirSync(dataDir, { recursive: true });
      const client = new PGlite(dataDir, { extensions: { vector } });
      await runMigrations(client);
      return createPgliteDrizzle(client);
    })();
  }
  return globalForDb.__sceneflowDbPromise;
}
