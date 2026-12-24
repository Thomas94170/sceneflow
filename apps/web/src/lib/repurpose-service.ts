import {
  refundWorkspaceCredits,
  reserveWorkspaceCredits,
  saveRepurposedVariants,
  type DrizzleDb,
} from "@sceneflow/db";
import {
  buildRepurposedLayout,
  type RepurposeFormat,
  type RepurposedLayout,
} from "@sceneflow/remotion-templates";
import type { SceneGraph } from "@sceneflow/timeline-schema";
import { runWithBoundedRetries } from "./analytics-service";
import { getStorageCleaner, type StorageCleaner } from "./storage";

export type RepurposeRenderer = (
  sceneGraph: SceneGraph,
  format: RepurposeFormat,
  layout: RepurposedLayout,
) => Promise<{ renderUrl: string }>;

const defaultRepurposeRenderer: RepurposeRenderer = async (sceneGraph, format) => {
  const ext = format === "carousel_4_5" ? "pdf" : format === "thumbnail_16_9" ? "png" : "mp4";
  return {
    renderUrl: `https://r2.sceneflow.local/repurpose/${sceneGraph.projectId}-${format}-${Date.now()}.${ext}`,
  };
};

const repurposeIdempotencyCache = new Map<string, unknown>();

export function resetRepurposeIdempotencyForTests() {
  repurposeIdempotencyCache.clear();
}

export async function repurposeProjectWithSaga(
  db: DrizzleDb,
  input: {
    workspaceId: string;
    projectId: string;
    sceneGraph: SceneGraph;
    formats: RepurposeFormat[];
    idempotencyKey?: string;
    completedCheckpointFormats?: Set<RepurposeFormat>;
  },
  deps: {
    renderer?: RepurposeRenderer;
    storageCleaner?: StorageCleaner;
  } = {},
) {
  if (input.formats.length === 0 || input.formats.length > 3) {
    throw new Error("formats must contain between 1 and 3 formats per call");
  }

  if (input.idempotencyKey && repurposeIdempotencyCache.has(input.idempotencyKey)) {
    return {
      ...(repurposeIdempotencyCache.get(input.idempotencyKey) as Record<string, unknown>),
      deduplicated: true,
    };
  }

  const renderer = deps.renderer ?? defaultRepurposeRenderer;
  const storageCleaner = deps.storageCleaner ?? getStorageCleaner();
  const checkpoint = input.completedCheckpointFormats ?? new Set<RepurposeFormat>();
  const creditCost = 1;

  await reserveWorkspaceCredits(db, {
    workspaceId: input.workspaceId,
    creditCost,
    reason: `repurpose:reserve:${input.projectId}`,
  });

  const createdInThisAttempt: Array<{ format: RepurposeFormat; renderUrl: string }> = [];
  const layouts: RepurposedLayout[] = [];
  const skippedFormats: RepurposeFormat[] = [];

  try {
    for (const format of input.formats) {
      const layout = buildRepurposedLayout(input.sceneGraph, format);
      layouts.push(layout);

      if (checkpoint.has(format)) {
        skippedFormats.push(format);
        continue;
      }

      const rendered = await runWithBoundedRetries(
        () => renderer(input.sceneGraph, format, layout),
        3,
      );
      checkpoint.add(format);
      createdInThisAttempt.push({ format, renderUrl: rendered.renderUrl });
    }

    const variants =
      createdInThisAttempt.length > 0
        ? await saveRepurposedVariants(db, {
            projectId: input.projectId,
            variants: createdInThisAttempt,
          })
        : [];

    const result = {
      variants,
      layouts,
      skippedFormats,
      deduplicated: false,
    };

    if (input.idempotencyKey) {
      repurposeIdempotencyCache.set(input.idempotencyKey, result);
    }

    return result;
  } catch (err) {
    // Saga compensation: refund reserved credits & clean up partial R2 assets
    await refundWorkspaceCredits(db, {
      workspaceId: input.workspaceId,
      creditCost,
      reason: `repurpose:refund:${input.projectId}`,
    });
    for (const item of createdInThisAttempt) {
      await storageCleaner.deleteObject(item.renderUrl);
    }
    throw err;
  }
}
