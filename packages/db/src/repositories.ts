import { and, eq } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import * as schema from "./schema";
import type { PlaybookType } from "./index";

export type DrizzleDb = ReturnType<typeof drizzlePglite<typeof schema>>;

export function createPgliteDrizzle(client: PGlite): DrizzleDb {
  return drizzlePglite(client, { schema });
}

const PLAYBOOK_SEED_RULES: Record<PlaybookType, string[]> = {
  creator: [
    "Open with a high-contrast pattern interrupt in the first 2.5 seconds.",
    "Use punchy word-by-word captions centered for 9:16 mobile viewing.",
  ],
  agency: [
    "Require client approval status before any social auto-publishing.",
    "Keep brand kit typography and intro/outro framing consistent across variants.",
  ],
  newsroom: [
    "Attach verifiable source citations to every quantitative claim.",
    "Enable on-screen 'Source:' overlay by default on cited segments.",
  ],
  business: [
    "End every video with a clear, single-action CTA and product benefit.",
    "Run inbound RSS/webhook triggers in Draft-first mode within monthly render cap.",
  ],
};

export async function createWorkspaceWithPlaybook(
  db: DrizzleDb,
  input: { name: string; playbookType: PlaybookType; ownerUserId: string; initialCredits?: number },
) {
  const seedRules = PLAYBOOK_SEED_RULES[input.playbookType];
  if (!seedRules) {
    throw new Error(`Invalid playbookType: ${input.playbookType}`);
  }

  return db.transaction(async (tx) => {
    const [workspace] = await tx
      .insert(schema.workspaces)
      .values({
        name: input.name,
        playbookType: input.playbookType,
        creditBalance: input.initialCredits ?? 15,
      })
      .returning();

    const [member] = await tx
      .insert(schema.workspaceMembers)
      .values({
        workspaceId: workspace.id,
        userId: input.ownerUserId,
        role: "admin",
      })
      .returning();

    const rules = await tx
      .insert(schema.directorRules)
      .values(
        seedRules.map((ruleText) => ({
          workspaceId: workspace.id,
          source: "manual" as const,
          ruleText,
          isActive: true,
        })),
      )
      .returning();

    return { workspace, member, rules };
  });
}

export async function isWorkspaceMember(db: DrizzleDb, workspaceId: string, userId: string): Promise<boolean> {
  const rows = await db
    .select({ id: schema.workspaceMembers.id })
    .from(schema.workspaceMembers)
    .where(and(eq(schema.workspaceMembers.workspaceId, workspaceId), eq(schema.workspaceMembers.userId, userId)))
    .limit(1);
  return rows.length > 0;
}

export async function listCharactersByWorkspace(db: DrizzleDb, workspaceId: string) {
  return db
    .select()
    .from(schema.libraryCharacters)
    .where(eq(schema.libraryCharacters.workspaceId, workspaceId));
}

export async function createCharacter(
  db: DrizzleDb,
  input: {
    workspaceId: string;
    name: string;
    baseImageUrl: string;
    pulidEmbeddingRef?: string | null;
    voiceProviderConfig?: Record<string, unknown>;
    consentVerificationUrl?: string | null;
  },
) {
  const [created] = await db
    .insert(schema.libraryCharacters)
    .values({
      workspaceId: input.workspaceId,
      name: input.name,
      baseImageUrl: input.baseImageUrl,
      pulidEmbeddingRef: input.pulidEmbeddingRef ?? null,
      voiceProviderConfig: input.voiceProviderConfig ?? {},
      consentVerificationUrl: input.consentVerificationUrl ?? null,
    })
    .returning();
  return created;
}

export async function deleteCharacterForWorkspace(db: DrizzleDb, characterId: string, workspaceId: string) {
  const [deleted] = await db
    .delete(schema.libraryCharacters)
    .where(and(eq(schema.libraryCharacters.id, characterId), eq(schema.libraryCharacters.workspaceId, workspaceId)))
    .returning();
  return deleted ?? null;
}
