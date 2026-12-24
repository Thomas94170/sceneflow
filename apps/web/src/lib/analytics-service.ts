import { insertAnalyticsRetention, type DrizzleDb, type RetentionPoint } from "@sceneflow/db";

export interface ExternalProviderError extends Error {
  statusCode?: number;
}

export interface VisionOrOAuthExtractInput {
  variantId: string;
  platform: "youtube" | "tiktok" | "instagram" | "linkedin";
  sourceType: "oauth_api" | "screenshot_vision";
  screenshotBase64OrUrl?: string;
  youtubeVideoId?: string;
}

export interface VisionOrOAuthExtractResult {
  retentionCurve: RetentionPoint[];
  views: number;
  avgWatchTimeSec: number;
}

export type RetentionExtractor = (
  input: VisionOrOAuthExtractInput,
) => Promise<VisionOrOAuthExtractResult>;

const DEFAULT_CURVE: RetentionPoint[] = [
  { second: 0, retentionPct: 100 },
  { second: 1, retentionPct: 88 },
  { second: 2, retentionPct: 79 },
  { second: 3, retentionPct: 74 },
  { second: 6, retentionPct: 66 },
  { second: 10, retentionPct: 58 },
  { second: 15, retentionPct: 51 },
];

export const defaultRetentionExtractor: RetentionExtractor = async (input) => {
  const boost = input.platform === "youtube" ? 4 : 0;
  return {
    retentionCurve: DEFAULT_CURVE.map((p) => ({
      second: p.second,
      retentionPct: Math.min(100, p.retentionPct + (p.second === 0 ? 0 : boost)),
    })),
    views: input.sourceType === "oauth_api" ? 12400 : 8900,
    avgWatchTimeSec: 9.4,
  };
};

function is4xxError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = (err as ExternalProviderError).statusCode;
  return typeof code === "number" && code >= 400 && code < 500;
}

export async function runWithBoundedRetries<T>(
  fn: () => Promise<T>,
  maxAttempts = 3,
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (is4xxError(err)) {
        throw err;
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Retention extraction failed");
}

const idempotencyCache = new Map<string, unknown>();

export function resetAnalyticsIdempotencyForTests() {
  idempotencyCache.clear();
}

export async function importRetentionWithGuardrails(
  db: DrizzleDb,
  input: VisionOrOAuthExtractInput & {
    idempotencyKey?: string;
    retentionCurve?: RetentionPoint[];
    views?: number;
    avgWatchTimeSec?: number;
  },
  extractor: RetentionExtractor = defaultRetentionExtractor,
) {
  if (input.idempotencyKey && idempotencyCache.has(input.idempotencyKey)) {
    return {
      row: idempotencyCache.get(input.idempotencyKey),
      deduplicated: true,
    };
  }

  const extracted = input.retentionCurve
    ? {
        retentionCurve: input.retentionCurve,
        views: input.views ?? 1000,
        avgWatchTimeSec: input.avgWatchTimeSec ?? 8.5,
      }
    : await runWithBoundedRetries(() => extractor(input), 3);

  const row = await insertAnalyticsRetention(db, {
    variantId: input.variantId,
    platform: input.platform,
    sourceType: input.sourceType,
    retentionCurveJson: extracted.retentionCurve,
    views: extracted.views,
    avgWatchTimeSec: extracted.avgWatchTimeSec,
  });

  if (input.idempotencyKey) {
    idempotencyCache.set(input.idempotencyKey, row);
  }

  return { row, deduplicated: false };
}

export async function syncVariantsRetentionBatch(
  db: DrizzleDb,
  input: {
    variants: Array<{ variantId: string; platform: "youtube" | "tiktok" | "instagram" | "linkedin" }>;
    completedCheckpointIds?: Set<string>;
  },
  extractor: RetentionExtractor = defaultRetentionExtractor,
) {
  const checkpoint = input.completedCheckpointIds ?? new Set<string>();
  const synced: Array<{ variantId: string; row: unknown }> = [];
  const failed: Array<{ variantId: string; error: string }> = [];

  for (const item of input.variants) {
    if (checkpoint.has(item.variantId)) {
      continue;
    }
    try {
      const { row } = await importRetentionWithGuardrails(
        db,
        {
          variantId: item.variantId,
          platform: item.platform,
          sourceType: "oauth_api",
        },
        extractor,
      );
      checkpoint.add(item.variantId);
      synced.push({ variantId: item.variantId, row });
    } catch (err) {
      failed.push({
        variantId: item.variantId,
        error: err instanceof Error ? err.message : "Sync failed",
      });
    }
  }

  return {
    synced,
    failed,
    completedVariantIds: Array.from(checkpoint),
  };
}
