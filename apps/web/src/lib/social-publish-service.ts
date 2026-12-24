import {
  getWorkspaceIntegrationSecret,
  publishApprovedProject,
  type DrizzleDb,
  type SocialProvider,
} from "@sceneflow/db";
import { decryptOAuthToken } from "./token-vault";

export interface PlatformPublishError extends Error {
  statusCode?: number;
}

export type SocialPlatformPublisher = (input: {
  platform: SocialProvider;
  accessToken: string;
  projectId: string;
  title: string;
  renderUrl?: string | null;
}) => Promise<{ postUrl: string }>;

export const defaultSocialPublisher: SocialPlatformPublisher = async (input) => {
  return {
    postUrl: `https://${input.platform}.sceneflow.local/posts/${input.projectId}-${Date.now()}`,
  };
};

function isOAuthNonRetryable(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code = (err as PlatformPublishError).statusCode;
  return code === 401 || code === 403 || (typeof code === "number" && code >= 400 && code < 500);
}

async function publishWithBoundedRetries(
  fn: () => Promise<{ postUrl: string }>,
  maxAttempts = 3,
): Promise<{ postUrl: string }> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (isOAuthNonRetryable(err)) {
        throw err;
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Social publish failed");
}

const platformPostIdempotencyCache = new Map<string, string>();

export function resetSocialPublishIdempotencyForTests() {
  platformPostIdempotencyCache.clear();
}

export async function publishToSocialPlatformsWithGuardrails(
  db: DrizzleDb,
  input: {
    workspaceId: string;
    projectId: string;
    title: string;
    platforms: SocialProvider[];
    scheduledAt?: string;
    idempotencyKey?: string;
    completedPlatforms?: Set<SocialProvider>;
    renderUrl?: string | null;
  },
  publisher: SocialPlatformPublisher = defaultSocialPublisher,
) {
  const checkpoint = input.completedPlatforms ?? new Set<SocialProvider>();
  const results: Array<{ platform: SocialProvider; postUrl: string; skipped: boolean }> = [];

  for (const platform of input.platforms) {
    if (checkpoint.has(platform)) {
      results.push({
        platform,
        postUrl: platformPostIdempotencyCache.get(`${input.idempotencyKey ?? input.projectId}:${platform}`) ?? "",
        skipped: true,
      });
      continue;
    }

    const idemKey = input.idempotencyKey ? `${input.idempotencyKey}:${platform}` : null;
    if (idemKey && platformPostIdempotencyCache.has(idemKey)) {
      results.push({
        platform,
        postUrl: platformPostIdempotencyCache.get(idemKey)!,
        skipped: true,
      });
      checkpoint.add(platform);
      continue;
    }

    const integration = await getWorkspaceIntegrationSecret(db, input.workspaceId, platform);
    const accessToken = integration
      ? decryptOAuthToken(integration.encryptedAccessToken)
      : `dev-token-${platform}`;

    const published = await publishWithBoundedRetries(
      () =>
        publisher({
          platform,
          accessToken,
          projectId: input.projectId,
          title: input.title,
          renderUrl: input.renderUrl,
        }),
      3,
    );

    if (idemKey) {
      platformPostIdempotencyCache.set(idemKey, published.postUrl);
    }
    checkpoint.add(platform);
    results.push({ platform, postUrl: published.postUrl, skipped: false });
  }

  const primaryPostUrl =
    results.find((r) => r.postUrl)?.postUrl ??
    `https://social.sceneflow.local/posts/${input.projectId}`;

  const updated = await publishApprovedProject(db, {
    projectId: input.projectId,
    publishedPostUrl: primaryPostUrl,
  });

  return {
    project: updated.project,
    variants: updated.variants,
    publishedPosts: results,
    scheduledAt: input.scheduledAt ?? new Date().toISOString(),
  };
}
