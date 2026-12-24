import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import {
  countAutoIngestedProjectsInWorkspace,
  createIngestedDraftProject,
  getWorkspaceById,
  listDirectorRulesByWorkspace,
  type DrizzleDb,
} from "@sceneflow/db";
import { compileSceneGraphFromBrief, type DirectorRule } from "@sceneflow/director";
import { runWithBoundedRetries } from "./analytics-service";

const DEFAULT_WEBHOOK_SECRET = process.env.INGEST_WEBHOOK_SECRET ?? "sceneflow-dev-webhook-secret";

export function computeWebhookSignature(
  rawBody: string,
  secret: string = DEFAULT_WEBHOOK_SECRET,
): string {
  return createHmac("sha256", secret).update(rawBody).digest("hex");
}

export function verifyWebhookSignature(
  rawBody: string,
  signature: string | null,
  secret: string = DEFAULT_WEBHOOK_SECRET,
): boolean {
  if (!signature) return false;
  const expected = computeWebhookSignature(rawBody, secret);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface IngestTriggerInput {
  workspaceId: string;
  sourceTrigger: "rss" | "notion" | "slack" | "webhook";
  externalId: string;
  title: string;
  briefText: string;
  sourceUrl?: string;
  autoRenderRequested?: boolean;
}

export async function ingestExternalTrigger(db: DrizzleDb, input: IngestTriggerInput) {
  const workspace = await getWorkspaceById(db, input.workspaceId);
  if (!workspace) {
    throw new Error("Workspace not found");
  }

  const projectId = randomUUID();
  const rules = await listDirectorRulesByWorkspace(db, input.workspaceId);
  const activeRules: DirectorRule[] = rules.map((r) => ({
    id: r.id,
    ruleText: r.ruleText,
    source: r.source,
    isActive: r.isActive,
  }));

  const { sceneGraph } = compileSceneGraphFromBrief({
    projectId,
    characterId: "default-character",
    briefText: input.briefText,
    sourceUrl: input.sourceUrl,
    language: "en",
    aspectRatio: "9:16",
    playbook: workspace.playbookType,
    brandTone: "clear, concise",
    activeRules,
  });

  const monthlyAutoCount = await countAutoIngestedProjectsInWorkspace(db, input.workspaceId);
  const capReached = monthlyAutoCount >= workspace.autoRenderMonthlyCap;

  const { project, deduplicated } = await createIngestedDraftProject(db, {
    id: projectId,
    workspaceId: input.workspaceId,
    title: input.title,
    sceneGraphJson: sceneGraph as unknown as Record<string, unknown>,
    sourceTrigger: input.sourceTrigger,
    externalId: input.externalId,
  });

  // Hard anti-loop cap: never trigger GPU auto-render when cap is reached or duplicate
  const gpuAutoRenderAllowed =
    !deduplicated && Boolean(input.autoRenderRequested) && !capReached;

  return {
    project,
    deduplicated,
    capReached,
    monthlyAutoCount: deduplicated ? monthlyAutoCount : monthlyAutoCount + 1,
    autoRenderMonthlyCap: workspace.autoRenderMonthlyCap,
    gpuAutoRenderAllowed,
  };
}

export interface FeedItem {
  externalId: string;
  title: string;
  briefText: string;
  sourceUrl?: string;
}

export async function pollExternalFeedWithCheckpointing(
  db: DrizzleDb,
  input: {
    workspaceId: string;
    sourceTrigger: "rss" | "notion" | "slack";
    itemsFetcher: () => Promise<FeedItem[]>;
    completedItemIds?: Set<string>;
  },
) {
  const checkpoint = input.completedItemIds ?? new Set<string>();
  const items = await runWithBoundedRetries(input.itemsFetcher, 3);

  const ingested: Array<{ externalId: string; projectId: string }> = [];
  let skippedFromCheckpoint = 0;

  for (const item of items) {
    if (checkpoint.has(item.externalId)) {
      skippedFromCheckpoint += 1;
      continue;
    }

    const res = await ingestExternalTrigger(db, {
      workspaceId: input.workspaceId,
      sourceTrigger: input.sourceTrigger,
      externalId: item.externalId,
      title: item.title,
      briefText: item.briefText,
      sourceUrl: item.sourceUrl,
    });

    checkpoint.add(item.externalId);
    if (!res.deduplicated) {
      ingested.push({ externalId: item.externalId, projectId: res.project.id });
    }
  }

  return {
    ingested,
    skippedFromCheckpoint,
    completedItemIds: Array.from(checkpoint),
  };
}
