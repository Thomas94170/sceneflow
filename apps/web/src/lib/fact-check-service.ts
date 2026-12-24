import { randomUUID } from "node:crypto";
import type { SearchProvider } from "@sceneflow/provider-router";
import type { CitationOverlay, SceneGraph } from "@sceneflow/timeline-schema";

export const MAX_CLAIMS_PER_CHECK = 20;

export interface ExtractedClaim {
  id: string;
  segmentId: string;
  claimText: string;
  startMs: number;
  endMs: number;
}

export interface VerifiedClaimResult extends ExtractedClaim {
  sourceTitle: string;
  sourceUrl: string | null;
  verificationStatus: "verified" | "unverified";
  overlayEnabled: boolean;
}

export interface RagSourceDoc {
  title: string;
  url: string;
  content: string;
}

interface SearchError extends Error {
  statusCode?: number;
}

function isRetryableSearchError(err: unknown): boolean {
  if (!err || typeof err !== "object") return true;
  const code = (err as SearchError).statusCode;
  if (typeof code !== "number") return true;
  return code === 429 || code >= 500;
}

async function searchWithBoundedRetries(
  provider: SearchProvider,
  query: string,
  maxAttempts = 3,
) {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await provider.search(query, 1);
    } catch (err) {
      lastErr = err;
      if (!isRetryableSearchError(err)) {
        throw err;
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Search failed after retries");
}

export function extractClaimsFromSceneGraph(sceneGraph: SceneGraph): ExtractedClaim[] {
  const claims: ExtractedClaim[] = [];
  for (const seg of sceneGraph.segments) {
    const sentences = seg.scriptText
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 6);

    const candidates = sentences.length > 0 ? sentences : [seg.scriptText.trim()].filter(Boolean);
    for (const sentence of candidates) {
      if (claims.length >= MAX_CLAIMS_PER_CHECK) break;
      claims.push({
        id: randomUUID(),
        segmentId: seg.id,
        claimText: sentence,
        startMs: seg.startMs,
        endMs: seg.endMs,
      });
    }
    if (claims.length >= MAX_CLAIMS_PER_CHECK) break;
  }
  return claims.slice(0, MAX_CLAIMS_PER_CHECK);
}

const factCheckIdempotencyCache = new Map<string, unknown>();

export function resetFactCheckIdempotencyForTests() {
  factCheckIdempotencyCache.clear();
}

export async function runFactCheckPipeline(
  input: {
    sceneGraph: SceneGraph;
    searchProvider: SearchProvider;
    ragSources?: RagSourceDoc[];
    completedCheckpointClaims?: Map<string, VerifiedClaimResult>;
    idempotencyKey?: string;
  },
): Promise<{
  claims: VerifiedClaimResult[];
  updatedSceneGraph: SceneGraph;
  skippedFromCheckpoint: number;
  deduplicated: boolean;
}> {
  if (input.idempotencyKey && factCheckIdempotencyCache.has(input.idempotencyKey)) {
    const cached = factCheckIdempotencyCache.get(input.idempotencyKey) as {
      claims: VerifiedClaimResult[];
      updatedSceneGraph: SceneGraph;
      skippedFromCheckpoint: number;
    };
    return { ...cached, deduplicated: true };
  }

  const extracted = extractClaimsFromSceneGraph(input.sceneGraph);
  const checkpoint = input.completedCheckpointClaims ?? new Map<string, VerifiedClaimResult>();
  const verifiedClaims: VerifiedClaimResult[] = [];
  let skippedFromCheckpoint = 0;

  for (const claim of extracted) {
    const cachedClaim = checkpoint.get(claim.claimText);
    if (cachedClaim) {
      verifiedClaims.push({ ...cachedClaim, id: claim.id });
      skippedFromCheckpoint += 1;
      continue;
    }

    const ragHit = input.ragSources?.find((doc) => {
      const tokens = claim.claimText.toLowerCase().split(/\s+/).filter((t) => t.length > 4);
      const lower = doc.content.toLowerCase();
      return tokens.some((t) => lower.includes(t));
    });

    let result: VerifiedClaimResult;
    if (ragHit) {
      result = {
        ...claim,
        sourceTitle: ragHit.title,
        sourceUrl: ragHit.url,
        verificationStatus: "verified",
        overlayEnabled: true,
      };
    } else {
      const hits = await searchWithBoundedRetries(input.searchProvider, claim.claimText, 3);
      const top = hits[0];
      result = {
        ...claim,
        sourceTitle: top?.title ?? "Unverified Claim",
        sourceUrl: top?.url ?? null,
        verificationStatus: top?.url ? "verified" : "unverified",
        overlayEnabled: Boolean(top?.url),
      };
    }

    checkpoint.set(claim.claimText, result);
    verifiedClaims.push(result);
  }

  const updatedSceneGraph: SceneGraph = {
    ...input.sceneGraph,
    segments: input.sceneGraph.segments.map((seg) => {
      const segCitations: CitationOverlay[] = verifiedClaims
        .filter((c) => c.segmentId === seg.id)
        .map((c) => ({
          id: c.id,
          claimText: c.claimText,
          sourceTitle: c.verificationStatus === "verified" ? c.sourceTitle : "Unverified — Needs Source",
          sourceUrl: c.sourceUrl ?? "https://sceneflow.local/unverified",
          verified: c.verificationStatus === "verified",
          enabled: c.overlayEnabled,
          startMs: c.startMs,
          endMs: c.endMs,
        }));
      return { ...seg, citations: segCitations };
    }),
  };

  const payload = { claims: verifiedClaims, updatedSceneGraph, skippedFromCheckpoint };
  if (input.idempotencyKey) {
    factCheckIdempotencyCache.set(input.idempotencyKey, payload);
  }

  return { ...payload, deduplicated: false };
}
