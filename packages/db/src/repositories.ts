import { and, eq, gte, ilike, isNull, ne, sql } from "drizzle-orm";
import type { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import * as schema from "./schema";
import type { PlaybookType, WorkspaceRole } from "./index";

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

export async function searchWorkspaces(
  db: DrizzleDb,
  input: { query?: string; userId?: string; limit?: number } = {},
) {
  const conditions = [];
  if (input.query && input.query.trim().length > 0) {
    conditions.push(ilike(schema.workspaces.name, `%${input.query.trim()}%`));
  }
  if (input.userId && input.userId.trim().length > 0) {
    conditions.push(eq(schema.workspaceMembers.userId, input.userId.trim()));
  }

  return db
    .select({
      id: schema.workspaces.id,
      name: schema.workspaces.name,
      playbookType: schema.workspaces.playbookType,
      planTier: schema.workspaces.planTier,
      userId: schema.workspaceMembers.userId,
    })
    .from(schema.workspaces)
    .innerJoin(schema.workspaceMembers, eq(schema.workspaces.id, schema.workspaceMembers.workspaceId))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .limit(input.limit ?? 20);
}

export async function listCharactersByWorkspace(db: DrizzleDb, workspaceId: string) {
  return db
    .select()
    .from(schema.libraryCharacters)
    .where(eq(schema.libraryCharacters.workspaceId, workspaceId));
}

export async function createConsentChallenge(
  db: DrizzleDb,
  input: {
    workspaceId: string;
    userId: string;
    code: string;
    expiresAt: Date;
  },
) {
  const [created] = await db
    .insert(schema.consentChallenges)
    .values({
      workspaceId: input.workspaceId,
      userId: input.userId,
      code: input.code,
      expiresAt: input.expiresAt,
    })
    .returning();
  return created;
}

export async function getConsentChallengeById(db: DrizzleDb, challengeId: string) {
  const [row] = await db
    .select()
    .from(schema.consentChallenges)
    .where(eq(schema.consentChallenges.id, challengeId))
    .limit(1);
  return row ?? null;
}

export async function markConsentChallengeUsed(db: DrizzleDb, challengeId: string) {
  const [updated] = await db
    .update(schema.consentChallenges)
    .set({ usedAt: new Date() })
    .where(and(eq(schema.consentChallenges.id, challengeId), isNull(schema.consentChallenges.usedAt)))
    .returning();
  return updated ?? null;
}

export async function countVideoTwinsInWorkspace(db: DrizzleDb, workspaceId: string): Promise<number> {
  const rows = await db
    .select({ id: schema.libraryCharacters.id })
    .from(schema.libraryCharacters)
    .where(
      and(
        eq(schema.libraryCharacters.workspaceId, workspaceId),
        eq(schema.libraryCharacters.avatarType, "video_twin"),
      ),
    );
  return rows.length;
}

export async function createCharacter(
  db: DrizzleDb,
  input: {
    workspaceId: string;
    name: string;
    avatarType?: "video_twin" | "synthetic_photo";
    baseImageUrl: string;
    referenceVideoUrl?: string | null;
    extractedVoiceRefUrl?: string | null;
    consentTranscript?: string | null;
    pulidEmbeddingRef?: string | null;
    voiceProviderConfig?: Record<string, unknown>;
    consentVerificationUrl?: string | null;
    consentType?: "video_declaration" | "signed_document" | null;
    consentStatus?: "pending" | "verified" | "rejected";
    consentDeclaredName?: string | null;
    consentExtractedText?: string | null;
    consentVerifiedAt?: Date | null;
    consentChallengeId?: string | null;
  },
) {
  const [created] = await db
    .insert(schema.libraryCharacters)
    .values({
      workspaceId: input.workspaceId,
      name: input.name,
      avatarType: input.avatarType ?? "synthetic_photo",
      baseImageUrl: input.baseImageUrl,
      referenceVideoUrl: input.referenceVideoUrl ?? null,
      extractedVoiceRefUrl: input.extractedVoiceRefUrl ?? null,
      consentTranscript: input.consentTranscript ?? null,
      pulidEmbeddingRef: input.pulidEmbeddingRef ?? null,
      voiceProviderConfig: input.voiceProviderConfig ?? {},
      consentVerificationUrl: input.consentVerificationUrl ?? null,
      consentType: input.consentType ?? null,
      consentStatus: input.consentStatus ?? "pending",
      consentDeclaredName: input.consentDeclaredName ?? null,
      consentExtractedText: input.consentExtractedText ?? null,
      consentVerifiedAt: input.consentVerifiedAt ?? null,
      consentChallengeId: input.consentChallengeId ?? null,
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

export async function updateCharacterAssets(
  db: DrizzleDb,
  input: {
    characterId: string;
    workspaceId: string;
    baseImageUrl?: string;
    voiceProviderConfig?: Record<string, unknown>;
  },
) {
  const patch: Partial<{ baseImageUrl: string; voiceProviderConfig: Record<string, unknown> }> = {};
  if (input.baseImageUrl !== undefined) patch.baseImageUrl = input.baseImageUrl;
  if (input.voiceProviderConfig !== undefined) patch.voiceProviderConfig = input.voiceProviderConfig;

  const [updated] = await db
    .update(schema.libraryCharacters)
    .set(patch)
    .where(
      and(
        eq(schema.libraryCharacters.id, input.characterId),
        eq(schema.libraryCharacters.workspaceId, input.workspaceId),
      ),
    )
    .returning();
  return updated ?? null;
}

export interface BrandKitConfig {
  primaryColor: string;
  accentColor: string;
  fontFamily: string;
  rtlFontFamily: string;
  logoUrl?: string;
  brollAssetUrls: string[];
}

export async function getWorkspaceById(db: DrizzleDb, workspaceId: string) {
  const [workspace] = await db
    .select()
    .from(schema.workspaces)
    .where(eq(schema.workspaces.id, workspaceId))
    .limit(1);
  return workspace ?? null;
}

export async function updateWorkspaceBrandKit(
  db: DrizzleDb,
  input: {
    workspaceId: string;
    brandKitJson: BrandKitConfig;
    c2paEnabled: boolean;
  },
) {
  const [updated] = await db
    .update(schema.workspaces)
    .set({
      brandKitJson: input.brandKitJson,
      c2paEnabled: input.c2paEnabled,
    })
    .where(eq(schema.workspaces.id, input.workspaceId))
    .returning();
  return updated ?? null;
}

export async function listDirectorRulesByWorkspace(db: DrizzleDb, workspaceId: string) {
  return db
    .select()
    .from(schema.directorRules)
    .where(eq(schema.directorRules.workspaceId, workspaceId));
}

export async function listProjectsByWorkspace(db: DrizzleDb, workspaceId: string) {
  return db
    .select()
    .from(schema.projects)
    .where(eq(schema.projects.workspaceId, workspaceId));
}

export async function createProjectWithInitialVariant(
  db: DrizzleDb,
  input: {
    id?: string;
    workspaceId: string;
    title: string;
    sceneGraphJson: Record<string, unknown>;
    format: "9:16" | "16:9" | "carousel_4_5" | "thumbnail_16_9";
    sourceTrigger?: "manual" | "rss" | "notion" | "slack" | "webhook";
  },
) {
  return db.transaction(async (tx) => {
    const [project] = await tx
      .insert(schema.projects)
      .values({
        ...(input.id ? { id: input.id } : {}),
        workspaceId: input.workspaceId,
        title: input.title,
        status: "draft",
        sceneGraphJson: input.sceneGraphJson,
        sourceTrigger: input.sourceTrigger ?? "manual",
      })
      .returning();

    const [variant] = await tx
      .insert(schema.projectVariants)
      .values({
        projectId: project.id,
        variantLabel: "A",
        format: input.format,
      })
      .returning();

    return { project, variant };
  });
}

export async function getProjectById(db: DrizzleDb, projectId: string) {
  const [project] = await db
    .select()
    .from(schema.projects)
    .where(eq(schema.projects.id, projectId))
    .limit(1);
  return project ?? null;
}

export async function listProjectVariants(db: DrizzleDb, projectId: string) {
  return db
    .select()
    .from(schema.projectVariants)
    .where(eq(schema.projectVariants.projectId, projectId));
}

export async function updateProjectSceneGraph(
  db: DrizzleDb,
  projectId: string,
  sceneGraphJson: Record<string, unknown>,
) {
  const [updated] = await db
    .update(schema.projects)
    .set({ sceneGraphJson })
    .where(eq(schema.projects.id, projectId))
    .returning();
  return updated ?? null;
}

export async function recordProjectRenderAndDeductCredits(
  db: DrizzleDb,
  input: {
    workspaceId: string;
    projectId: string;
    renderUrl: string;
    sceneGraphJson: Record<string, unknown>;
    creditCost: number;
  },
) {
  return db.transaction(async (tx) => {
    const [debitedWorkspace] = await tx
      .update(schema.workspaces)
      .set({
        creditBalance: sql`${schema.workspaces.creditBalance} - ${input.creditCost}`,
      })
      .where(
        and(
          eq(schema.workspaces.id, input.workspaceId),
          gte(schema.workspaces.creditBalance, input.creditCost),
        ),
      )
      .returning();

    if (!debitedWorkspace) {
      throw new Error("Insufficient credits");
    }

    await tx.insert(schema.creditLedger).values({
      workspaceId: input.workspaceId,
      delta: -input.creditCost,
      reason: `render:${input.projectId}`,
    });

    const [project] = await tx
      .update(schema.projects)
      .set({ sceneGraphJson: input.sceneGraphJson })
      .where(eq(schema.projects.id, input.projectId))
      .returning();

    const existingVariants = await tx
      .select()
      .from(schema.projectVariants)
      .where(eq(schema.projectVariants.projectId, input.projectId))
      .limit(1);

    let variant;
    if (existingVariants[0]) {
      const [updatedVariant] = await tx
        .update(schema.projectVariants)
        .set({ renderUrl: input.renderUrl })
        .where(eq(schema.projectVariants.id, existingVariants[0].id))
        .returning();
      variant = updatedVariant;
    } else {
      const [insertedVariant] = await tx
        .insert(schema.projectVariants)
        .values({
          projectId: input.projectId,
          variantLabel: "A",
          format: "9:16",
          renderUrl: input.renderUrl,
        })
        .returning();
      variant = insertedVariant;
    }

    return { workspace: debitedWorkspace, project, variant };
  });
}

export async function commitProjectRender(
  db: DrizzleDb,
  input: {
    projectId: string;
    renderUrl: string;
    sceneGraphJson: Record<string, unknown>;
  },
) {
  return db.transaction(async (tx) => {
    const [project] = await tx
      .update(schema.projects)
      .set({ sceneGraphJson: input.sceneGraphJson })
      .where(eq(schema.projects.id, input.projectId))
      .returning();

    const existingVariants = await tx
      .select()
      .from(schema.projectVariants)
      .where(eq(schema.projectVariants.projectId, input.projectId))
      .limit(1);

    let variant;
    if (existingVariants[0]) {
      const [updatedVariant] = await tx
        .update(schema.projectVariants)
        .set({ renderUrl: input.renderUrl })
        .where(eq(schema.projectVariants.id, existingVariants[0].id))
        .returning();
      variant = updatedVariant;
    } else {
      const [insertedVariant] = await tx
        .insert(schema.projectVariants)
        .values({
          projectId: input.projectId,
          variantLabel: "A",
          format: "9:16",
          renderUrl: input.renderUrl,
        })
        .returning();
      variant = insertedVariant;
    }

    return { project, variant };
  });
}

export async function reserveCreditsForJob(
  db: DrizzleDb,
  input: { workspaceId: string; creditCost: number; reason: string },
) {
  return db.transaction(async (tx) => {
    const [debitedWorkspace] = await tx
      .update(schema.workspaces)
      .set({
        creditBalance: sql`${schema.workspaces.creditBalance} - ${input.creditCost}`,
      })
      .where(
        and(
          eq(schema.workspaces.id, input.workspaceId),
          gte(schema.workspaces.creditBalance, input.creditCost),
        ),
      )
      .returning();

    if (!debitedWorkspace) {
      throw new Error("Insufficient credits");
    }

    await tx.insert(schema.creditLedger).values({
      workspaceId: input.workspaceId,
      delta: -input.creditCost,
      reason: input.reason,
    });

    return debitedWorkspace;
  });
}

export async function refundReservedCredits(
  db: DrizzleDb,
  input: { workspaceId: string; creditCost: number; reason: string },
) {
  return db.transaction(async (tx) => {
    const [refundedWorkspace] = await tx
      .update(schema.workspaces)
      .set({
        creditBalance: sql`${schema.workspaces.creditBalance} + ${input.creditCost}`,
      })
      .where(eq(schema.workspaces.id, input.workspaceId))
      .returning();

    await tx.insert(schema.creditLedger).values({
      workspaceId: input.workspaceId,
      delta: input.creditCost,
      reason: input.reason,
    });

    return refundedWorkspace;
  });
}

export async function commitAbHooksVariants(
  db: DrizzleDb,
  input: {
    projectId: string;
    format: "9:16" | "16:9" | "carousel_4_5" | "thumbnail_16_9";
    variants: Array<{ label: "A" | "B" | "C"; renderUrl: string }>;
  },
) {
  return db.transaction(async (tx) => {
    await tx
      .delete(schema.projectVariants)
      .where(
        and(
          eq(schema.projectVariants.projectId, input.projectId),
          eq(schema.projectVariants.format, input.format),
        ),
      );

    return tx
      .insert(schema.projectVariants)
      .values(
        input.variants.map((v) => ({
          projectId: input.projectId,
          variantLabel: v.label,
          format: input.format,
          renderUrl: v.renderUrl,
        })),
      )
      .returning();
  });
}

export async function recordAbHooksVariantsAndDeductCredits(
  db: DrizzleDb,
  input: {
    workspaceId: string;
    projectId: string;
    format: "9:16" | "16:9" | "carousel_4_5" | "thumbnail_16_9";
    variants: Array<{ label: "A" | "B" | "C"; renderUrl: string }>;
    creditCost: number;
  },
) {
  return db.transaction(async (tx) => {
    const [debitedWorkspace] = await tx
      .update(schema.workspaces)
      .set({
        creditBalance: sql`${schema.workspaces.creditBalance} - ${input.creditCost}`,
      })
      .where(
        and(
          eq(schema.workspaces.id, input.workspaceId),
          gte(schema.workspaces.creditBalance, input.creditCost),
        ),
      )
      .returning();

    if (!debitedWorkspace) {
      throw new Error("Insufficient credits");
    }

    await tx.insert(schema.creditLedger).values({
      workspaceId: input.workspaceId,
      delta: -input.creditCost,
      reason: `ab_hooks:${input.projectId}`,
    });

    await tx
      .delete(schema.projectVariants)
      .where(
        and(
          eq(schema.projectVariants.projectId, input.projectId),
          eq(schema.projectVariants.format, input.format),
        ),
      );

    const insertedVariants = await tx
      .insert(schema.projectVariants)
      .values(
        input.variants.map((v) => ({
          projectId: input.projectId,
          variantLabel: v.label,
          format: input.format,
          renderUrl: v.renderUrl,
        })),
      )
      .returning();

    return { workspace: debitedWorkspace, variants: insertedVariants };
  });
}

export interface RetentionPoint {
  second: number;
  retentionPct: number;
}

export async function insertAnalyticsRetention(
  db: DrizzleDb,
  input: {
    variantId: string;
    platform: "youtube" | "tiktok" | "instagram" | "linkedin";
    sourceType: "oauth_api" | "screenshot_vision";
    retentionCurveJson: RetentionPoint[];
    views: number;
    avgWatchTimeSec: number;
  },
) {
  const [row] = await db
    .insert(schema.analyticsRetention)
    .values({
      variantId: input.variantId,
      platform: input.platform,
      sourceType: input.sourceType,
      retentionCurveJson: input.retentionCurveJson,
      views: input.views,
      avgWatchTimeSec: input.avgWatchTimeSec,
    })
    .returning();
  return row;
}

export async function listAnalyticsRetentionByVariant(db: DrizzleDb, variantId: string) {
  return db
    .select()
    .from(schema.analyticsRetention)
    .where(eq(schema.analyticsRetention.variantId, variantId));
}

export async function promoteWinningVariantAndCreateRule(
  db: DrizzleDb,
  input: {
    workspaceId: string;
    projectId: string;
    variantId: string;
    ruleText: string;
  },
) {
  return db.transaction(async (tx) => {
    await tx
      .update(schema.projectVariants)
      .set({ isWinner: false })
      .where(eq(schema.projectVariants.projectId, input.projectId));

    const [winner] = await tx
      .update(schema.projectVariants)
      .set({ isWinner: true })
      .where(
        and(
          eq(schema.projectVariants.id, input.variantId),
          eq(schema.projectVariants.projectId, input.projectId),
        ),
      )
      .returning();

    if (!winner) {
      throw new Error("Variant not found for project");
    }

    const [rule] = await tx
      .insert(schema.directorRules)
      .values({
        workspaceId: input.workspaceId,
        source: "ab_test",
        ruleText: input.ruleText,
        isActive: true,
        confidenceScore: 0.95,
      })
      .returning();

    return { winner, rule };
  });
}

export async function updateDirectorRule(
  db: DrizzleDb,
  input: { workspaceId: string; ruleId: string; ruleText?: string; isActive?: boolean },
) {
  const [updated] = await db
    .update(schema.directorRules)
    .set({
      ...(input.ruleText !== undefined ? { ruleText: input.ruleText } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    })
    .where(
      and(
        eq(schema.directorRules.id, input.ruleId),
        eq(schema.directorRules.workspaceId, input.workspaceId),
      ),
    )
    .returning();
  return updated ?? null;
}

export async function reserveWorkspaceCredits(
  db: DrizzleDb,
  input: { workspaceId: string; creditCost: number; reason: string },
) {
  return db.transaction(async (tx) => {
    const [debited] = await tx
      .update(schema.workspaces)
      .set({
        creditBalance: sql`${schema.workspaces.creditBalance} - ${input.creditCost}`,
      })
      .where(
        and(
          eq(schema.workspaces.id, input.workspaceId),
          gte(schema.workspaces.creditBalance, input.creditCost),
        ),
      )
      .returning();

    if (!debited) {
      throw new Error("Insufficient credits");
    }

    await tx.insert(schema.creditLedger).values({
      workspaceId: input.workspaceId,
      delta: -input.creditCost,
      reason: input.reason,
    });

    return debited;
  });
}

export async function refundWorkspaceCredits(
  db: DrizzleDb,
  input: { workspaceId: string; creditCost: number; reason: string },
) {
  return db.transaction(async (tx) => {
    const [refunded] = await tx
      .update(schema.workspaces)
      .set({
        creditBalance: sql`${schema.workspaces.creditBalance} + ${input.creditCost}`,
      })
      .where(eq(schema.workspaces.id, input.workspaceId))
      .returning();

    await tx.insert(schema.creditLedger).values({
      workspaceId: input.workspaceId,
      delta: input.creditCost,
      reason: input.reason,
    });

    return refunded ?? null;
  });
}

export async function saveRepurposedVariants(
  db: DrizzleDb,
  input: {
    projectId: string;
    variants: Array<{
      format: "16:9" | "carousel_4_5" | "thumbnail_16_9";
      renderUrl: string;
    }>;
  },
) {
  return db.transaction(async (tx) => {
    const results = [];
    for (const v of input.variants) {
      await tx
        .delete(schema.projectVariants)
        .where(
          and(
            eq(schema.projectVariants.projectId, input.projectId),
            eq(schema.projectVariants.format, v.format),
          ),
        );
      const [inserted] = await tx
        .insert(schema.projectVariants)
        .values({
          projectId: input.projectId,
          variantLabel: "A",
          format: v.format,
          renderUrl: v.renderUrl,
        })
        .returning();
      results.push(inserted);
    }
    return results;
  });
}

export async function listClaimsByProject(db: DrizzleDb, projectId: string) {
  return db
    .select()
    .from(schema.claimsCitations)
    .where(eq(schema.claimsCitations.projectId, projectId));
}

export async function replaceProjectClaimsAndSyncSceneGraph(
  db: DrizzleDb,
  input: {
    projectId: string;
    claims: Array<{
      id?: string;
      claimText: string;
      sourceUrl: string | null;
      verificationStatus: "verified" | "unverified";
      overlayEnabled: boolean;
      timecodeStartMs: number;
      timecodeEndMs: number;
    }>;
    sceneGraphJson: Record<string, unknown>;
  },
) {
  return db.transaction(async (tx) => {
    await tx
      .delete(schema.claimsCitations)
      .where(eq(schema.claimsCitations.projectId, input.projectId));

    const insertedClaims =
      input.claims.length > 0
        ? await tx
            .insert(schema.claimsCitations)
            .values(
              input.claims.map((c) => ({
                ...(c.id ? { id: c.id } : {}),
                projectId: input.projectId,
                claimText: c.claimText,
                sourceUrl: c.sourceUrl,
                verificationStatus: c.verificationStatus,
                overlayEnabled: c.overlayEnabled,
                timecodeStartMs: c.timecodeStartMs,
                timecodeEndMs: c.timecodeEndMs,
              })),
            )
            .returning()
        : [];

    const [updatedProject] = await tx
      .update(schema.projects)
      .set({ sceneGraphJson: input.sceneGraphJson })
      .where(eq(schema.projects.id, input.projectId))
      .returning();

    return { claims: insertedClaims, project: updatedProject };
  });
}

export async function toggleCitationOverlayAndSyncSceneGraph(
  db: DrizzleDb,
  input: {
    projectId: string;
    citationId: string;
    overlayEnabled?: boolean;
    sourceTitle?: string;
    sourceUrl?: string | null;
    verificationStatus?: "verified" | "unverified";
    timecodeStartMs?: number;
    timecodeEndMs?: number;
  },
) {
  return db.transaction(async (tx) => {
    const patch: Record<string, unknown> = {};
    if (input.overlayEnabled !== undefined) patch.overlayEnabled = input.overlayEnabled;
    if (input.sourceUrl !== undefined) patch.sourceUrl = input.sourceUrl;
    if (input.verificationStatus !== undefined) patch.verificationStatus = input.verificationStatus;
    if (input.timecodeStartMs !== undefined) patch.timecodeStartMs = input.timecodeStartMs;
    if (input.timecodeEndMs !== undefined) patch.timecodeEndMs = input.timecodeEndMs;

    const [updatedCitation] = await tx
      .update(schema.claimsCitations)
      .set(patch)
      .where(
        and(
          eq(schema.claimsCitations.id, input.citationId),
          eq(schema.claimsCitations.projectId, input.projectId),
        ),
      )
      .returning();

    if (!updatedCitation) {
      return null;
    }

    const [project] = await tx
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.id, input.projectId))
      .limit(1);

    if (project) {
      const graph = (project.sceneGraphJson ?? {}) as {
        segments?: Array<{ citations?: Array<Record<string, unknown>> }>;
      };
      const updatedSegments = (graph.segments ?? []).map((seg) => ({
        ...seg,
        citations: (seg.citations ?? []).map((cit) =>
          cit.id === input.citationId
            ? {
                ...cit,
                ...(input.overlayEnabled !== undefined ? { enabled: input.overlayEnabled } : {}),
                ...(input.sourceTitle !== undefined ? { sourceTitle: input.sourceTitle } : {}),
                ...(input.sourceUrl !== undefined ? { sourceUrl: input.sourceUrl ?? "https://sceneflow.local/unverified" } : {}),
                ...(input.verificationStatus !== undefined ? { verified: input.verificationStatus === "verified" } : {}),
                ...(input.timecodeStartMs !== undefined ? { startMs: input.timecodeStartMs } : {}),
                ...(input.timecodeEndMs !== undefined ? { endMs: input.timecodeEndMs } : {}),
              }
            : cit,
        ),
      }));

      await tx
        .update(schema.projects)
        .set({ sceneGraphJson: { ...graph, segments: updatedSegments } })
        .where(eq(schema.projects.id, input.projectId));
    }

    return updatedCitation;
  });
}

export async function getWorkspaceMemberRole(
  db: DrizzleDb,
  workspaceId: string,
  userId: string,
): Promise<WorkspaceRole | null> {
  const [row] = await db
    .select({ role: schema.workspaceMembers.role })
    .from(schema.workspaceMembers)
    .where(and(eq(schema.workspaceMembers.workspaceId, workspaceId), eq(schema.workspaceMembers.userId, userId)))
    .limit(1);
  return row?.role ?? null;
}

export async function listWorkspaceMembers(db: DrizzleDb, workspaceId: string) {
  return db
    .select()
    .from(schema.workspaceMembers)
    .where(eq(schema.workspaceMembers.workspaceId, workspaceId));
}

export async function upsertWorkspaceMemberRole(
  db: DrizzleDb,
  input: { workspaceId: string; userId: string; role: WorkspaceRole },
) {
  const [existing] = await db
    .select()
    .from(schema.workspaceMembers)
    .where(
      and(
        eq(schema.workspaceMembers.workspaceId, input.workspaceId),
        eq(schema.workspaceMembers.userId, input.userId),
      ),
    )
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(schema.workspaceMembers)
      .set({ role: input.role })
      .where(eq(schema.workspaceMembers.id, existing.id))
      .returning();
    return updated;
  }

  const [created] = await db
    .insert(schema.workspaceMembers)
    .values({
      workspaceId: input.workspaceId,
      userId: input.userId,
      role: input.role,
    })
    .returning();
  return created;
}

export async function listReviewComments(db: DrizzleDb, projectId: string) {
  return db
    .select()
    .from(schema.reviewComments)
    .where(eq(schema.reviewComments.projectId, projectId));
}

export async function addReviewCommentAndMarkInReview(
  db: DrizzleDb,
  input: {
    projectId: string;
    authorName: string;
    timecodeMs: number;
    layerTarget?: string | null;
    body: string;
  },
) {
  return db.transaction(async (tx) => {
    const [comment] = await tx
      .insert(schema.reviewComments)
      .values({
        projectId: input.projectId,
        authorName: input.authorName,
        timecodeMs: input.timecodeMs,
        layerTarget: input.layerTarget ?? null,
        body: input.body,
      })
      .returning();

    const [project] = await tx
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.id, input.projectId))
      .limit(1);

    let updatedProject = project;
    if (project && project.status === "draft") {
      const [p] = await tx
        .update(schema.projects)
        .set({ status: "in_review" })
        .where(eq(schema.projects.id, input.projectId))
        .returning();
      updatedProject = p;
    }

    return { comment, project: updatedProject };
  });
}

export async function updateProjectStatus(
  db: DrizzleDb,
  input: { projectId: string; status: "draft" | "in_review" | "approved" | "published" },
) {
  const [updated] = await db
    .update(schema.projects)
    .set({ status: input.status })
    .where(eq(schema.projects.id, input.projectId))
    .returning();
  return updated ?? null;
}

export async function publishApprovedProject(
  db: DrizzleDb,
  input: { projectId: string; publishedPostUrl: string },
) {
  return db.transaction(async (tx) => {
    const [project] = await tx
      .update(schema.projects)
      .set({ status: "published" })
      .where(eq(schema.projects.id, input.projectId))
      .returning();

    const variants = await tx
      .update(schema.projectVariants)
      .set({ publishedPostUrl: input.publishedPostUrl })
      .where(eq(schema.projectVariants.projectId, input.projectId))
      .returning();

    return { project, variants };
  });
}

export type SocialProvider = "youtube" | "tiktok" | "instagram" | "linkedin";

export async function listWorkspaceIntegrations(db: DrizzleDb, workspaceId: string) {
  return db
    .select({
      id: schema.workspaceIntegrations.id,
      workspaceId: schema.workspaceIntegrations.workspaceId,
      provider: schema.workspaceIntegrations.provider,
      externalAccountName: schema.workspaceIntegrations.externalAccountName,
      createdAt: schema.workspaceIntegrations.createdAt,
    })
    .from(schema.workspaceIntegrations)
    .where(eq(schema.workspaceIntegrations.workspaceId, workspaceId));
}

export async function getWorkspaceIntegrationSecret(
  db: DrizzleDb,
  workspaceId: string,
  provider: SocialProvider,
) {
  const [row] = await db
    .select()
    .from(schema.workspaceIntegrations)
    .where(
      and(
        eq(schema.workspaceIntegrations.workspaceId, workspaceId),
        eq(schema.workspaceIntegrations.provider, provider),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function upsertWorkspaceIntegration(
  db: DrizzleDb,
  input: {
    workspaceId: string;
    provider: SocialProvider;
    encryptedAccessToken: string;
    encryptedRefreshToken?: string | null;
    externalAccountName?: string | null;
  },
) {
  const existing = await getWorkspaceIntegrationSecret(db, input.workspaceId, input.provider);
  if (existing) {
    const [updated] = await db
      .update(schema.workspaceIntegrations)
      .set({
        encryptedAccessToken: input.encryptedAccessToken,
        encryptedRefreshToken: input.encryptedRefreshToken ?? null,
        externalAccountName: input.externalAccountName ?? null,
      })
      .where(eq(schema.workspaceIntegrations.id, existing.id))
      .returning();
    return updated;
  }
  const [created] = await db
    .insert(schema.workspaceIntegrations)
    .values({
      workspaceId: input.workspaceId,
      provider: input.provider,
      encryptedAccessToken: input.encryptedAccessToken,
      encryptedRefreshToken: input.encryptedRefreshToken ?? null,
      externalAccountName: input.externalAccountName ?? null,
    })
    .returning();
  return created;
}

export async function deleteWorkspaceIntegration(
  db: DrizzleDb,
  workspaceId: string,
  provider: SocialProvider,
) {
  const [deleted] = await db
    .delete(schema.workspaceIntegrations)
    .where(
      and(
        eq(schema.workspaceIntegrations.workspaceId, workspaceId),
        eq(schema.workspaceIntegrations.provider, provider),
      ),
    )
    .returning();
  return deleted ?? null;
}

export async function findProjectByExternalId(
  db: DrizzleDb,
  workspaceId: string,
  externalId: string,
) {
  const [row] = await db
    .select()
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.workspaceId, workspaceId),
        eq(schema.projects.externalId, externalId),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function countAutoIngestedProjectsInWorkspace(
  db: DrizzleDb,
  workspaceId: string,
): Promise<number> {
  const rows = await db
    .select({ id: schema.projects.id })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.workspaceId, workspaceId),
        ne(schema.projects.sourceTrigger, "manual"),
      ),
    );
  return rows.length;
}

export async function createIngestedDraftProject(
  db: DrizzleDb,
  input: {
    id?: string;
    workspaceId: string;
    title: string;
    sceneGraphJson: Record<string, unknown>;
    sourceTrigger: "rss" | "notion" | "slack" | "webhook";
    externalId: string;
  },
) {
  const existing = await findProjectByExternalId(db, input.workspaceId, input.externalId);
  if (existing) {
    return { project: existing, deduplicated: true };
  }

  return db.transaction(async (tx) => {
    const [project] = await tx
      .insert(schema.projects)
      .values({
        ...(input.id ? { id: input.id } : {}),
        workspaceId: input.workspaceId,
        title: input.title,
        status: "draft",
        sceneGraphJson: input.sceneGraphJson,
        sourceTrigger: input.sourceTrigger,
        externalId: input.externalId,
      })
      .returning();

    await tx.insert(schema.projectVariants).values({
      projectId: project.id,
      variantLabel: "A",
      format: "9:16",
    });

    return { project, deduplicated: false };
  });
}

export async function listCreditLedgerByWorkspace(db: DrizzleDb, workspaceId: string) {
  return db
    .select()
    .from(schema.creditLedger)
    .where(eq(schema.creditLedger.workspaceId, workspaceId));
}

export async function applyStripeSubscriptionCreditsIdempotent(
  db: DrizzleDb,
  input: {
    workspaceId: string;
    creditsToAdd: number;
    stripeEventId: string;
    reason: string;
    planTier?: "starter" | "growth" | "agency";
  },
) {
  return db.transaction(async (tx) => {
    const [existingEvent] = await tx
      .select({ id: schema.creditLedger.id })
      .from(schema.creditLedger)
      .where(eq(schema.creditLedger.stripeEventId, input.stripeEventId))
      .limit(1);

    if (existingEvent) {
      const [ws] = await tx
        .select()
        .from(schema.workspaces)
        .where(eq(schema.workspaces.id, input.workspaceId))
        .limit(1);
      return { workspace: ws ?? null, deduplicated: true };
    }

    await tx.insert(schema.creditLedger).values({
      workspaceId: input.workspaceId,
      delta: input.creditsToAdd,
      reason: input.reason,
      stripeEventId: input.stripeEventId,
    });

    const [updated] = await tx
      .update(schema.workspaces)
      .set({
        creditBalance: sql`${schema.workspaces.creditBalance} + ${input.creditsToAdd}`,
        ...(input.planTier ? { planTier: input.planTier } : {}),
      })
      .where(eq(schema.workspaces.id, input.workspaceId))
      .returning();

    return { workspace: updated ?? null, deduplicated: false };
  });
}

export async function completePaidSignupAtomic(
  db: DrizzleDb,
  input: {
    stripeEventId: string;
    email: string;
    passwordHash: string;
    planTier: "starter" | "growth" | "agency";
    creditsToAdd: number;
    workspaceName: string;
    playbookType: PlaybookType;
  },
) {
  return db.transaction(async (tx) => {
    const [existingLedger] = await tx
      .select({ workspaceId: schema.creditLedger.workspaceId })
      .from(schema.creditLedger)
      .where(eq(schema.creditLedger.stripeEventId, input.stripeEventId))
      .limit(1);

    const normalizedEmail = input.email.trim().toLowerCase();
    const [existingUser] = await tx
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, normalizedEmail))
      .limit(1);

    if (existingLedger && existingUser) {
      const [ws] = await tx
        .select()
        .from(schema.workspaces)
        .where(eq(schema.workspaces.id, existingLedger.workspaceId))
        .limit(1);
      return {
        user: existingUser,
        workspace: ws ?? null,
        deduplicated: true,
      };
    }

    let user = existingUser;
    if (!user) {
      const [insertedUser] = await tx
        .insert(schema.users)
        .values({
          email: normalizedEmail,
          passwordHash: input.passwordHash,
        })
        .returning();
      user = insertedUser;
    }

    const [existingMember] = await tx
      .select({ workspaceId: schema.workspaceMembers.workspaceId })
      .from(schema.workspaceMembers)
      .where(eq(schema.workspaceMembers.userId, user.id))
      .limit(1);

    if (existingMember) {
      const [ws] = await tx
        .select()
        .from(schema.workspaces)
        .where(eq(schema.workspaces.id, existingMember.workspaceId))
        .limit(1);
      return {
        user,
        workspace: ws ?? null,
        deduplicated: true,
      };
    }

    const [workspace] = await tx
      .insert(schema.workspaces)
      .values({
        name: input.workspaceName,
        playbookType: input.playbookType,
        planTier: input.planTier,
        creditBalance: input.creditsToAdd,
      })
      .returning();

    await tx.insert(schema.workspaceMembers).values({
      workspaceId: workspace.id,
      userId: user.id,
      role: "admin",
    });

    await tx.insert(schema.creditLedger).values({
      workspaceId: workspace.id,
      delta: input.creditsToAdd,
      reason: `paid_signup:${input.planTier}`,
      stripeEventId: input.stripeEventId,
    });

    return {
      user,
      workspace,
      deduplicated: false,
    };
  });
}

export async function listSavedMediaByWorkspace(db: DrizzleDb, workspaceId: string) {
  return db
    .select()
    .from(schema.workspaceSavedMedia)
    .where(eq(schema.workspaceSavedMedia.workspaceId, workspaceId));
}

export async function saveMediaToWorkspace(
  db: DrizzleDb,
  input: {
    workspaceId: string;
    provider: "pixabay" | "unsplash";
    externalId: string;
    mediaType: "video" | "image";
    title: string;
    previewUrl: string;
    thumbnailUrl?: string | null;
    aspectRatio?: string;
  },
) {
  const existing = await db
    .select()
    .from(schema.workspaceSavedMedia)
    .where(
      and(
        eq(schema.workspaceSavedMedia.workspaceId, input.workspaceId),
        eq(schema.workspaceSavedMedia.provider, input.provider),
        eq(schema.workspaceSavedMedia.externalId, input.externalId),
      ),
    )
    .limit(1);

  if (existing[0]) {
    return existing[0];
  }

  const [created] = await db
    .insert(schema.workspaceSavedMedia)
    .values({
      workspaceId: input.workspaceId,
      provider: input.provider,
      externalId: input.externalId,
      mediaType: input.mediaType,
      title: input.title,
      previewUrl: input.previewUrl,
      thumbnailUrl: input.thumbnailUrl ?? null,
      aspectRatio: input.aspectRatio ?? "16:9",
    })
    .returning();

  return created;
}

export async function deleteSavedMediaFromWorkspace(
  db: DrizzleDb,
  workspaceId: string,
  savedMediaId: string,
): Promise<boolean> {
  const deleted = await db
    .delete(schema.workspaceSavedMedia)
    .where(
      and(
        eq(schema.workspaceSavedMedia.id, savedMediaId),
        eq(schema.workspaceSavedMedia.workspaceId, workspaceId),
      ),
    )
    .returning({ id: schema.workspaceSavedMedia.id });

  return deleted.length > 0;
}

export async function listUserFilesByWorkspace(db: DrizzleDb, workspaceId: string) {
  return db
    .select()
    .from(schema.workspaceUserFiles)
    .where(eq(schema.workspaceUserFiles.workspaceId, workspaceId));
}

export async function createUserFileRecord(
  db: DrizzleDb,
  input: {
    workspaceId: string;
    title: string;
    mediaType: "video" | "image" | "audio";
    fileUrl: string;
    fileSizeBytes?: number;
  },
) {
  const [row] = await db
    .insert(schema.workspaceUserFiles)
    .values({
      workspaceId: input.workspaceId,
      title: input.title,
      mediaType: input.mediaType,
      fileUrl: input.fileUrl,
      fileSizeBytes: input.fileSizeBytes ?? 0,
    })
    .returning();
  return row;
}

export async function deleteUserFileRecord(
  db: DrizzleDb,
  workspaceId: string,
  fileId: string,
): Promise<boolean> {
  const deleted = await db
    .delete(schema.workspaceUserFiles)
    .where(
      and(
        eq(schema.workspaceUserFiles.id, fileId),
        eq(schema.workspaceUserFiles.workspaceId, workspaceId),
      ),
    )
    .returning({ id: schema.workspaceUserFiles.id });

  return deleted.length > 0;
}

export async function deleteProjectById(
  db: DrizzleDb,
  workspaceId: string,
  projectId: string,
): Promise<boolean> {
  const deleted = await db
    .delete(schema.projects)
    .where(
      and(
        eq(schema.projects.id, projectId),
        eq(schema.projects.workspaceId, workspaceId),
      ),
    )
    .returning({ id: schema.projects.id });
  return deleted.length > 0;
}
