import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { createPgliteDrizzle, runMigrations, type DrizzleDb } from "@sceneflow/db";

let dbPromise: Promise<DrizzleDb> | null = null;

export function getRuntimeDb(): Promise<DrizzleDb> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const client = new PGlite({ extensions: { vector } });
      await runMigrations(client);
      return createPgliteDrizzle(client);
    })();
  }
  return dbPromise;
}
