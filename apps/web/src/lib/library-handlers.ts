import { NextResponse } from "next/server";
import {
  countVideoTwinsInWorkspace,
  createCharacter,
  deleteCharacterForWorkspace,
  getWorkspaceById,
  isWorkspaceMember,
  listCharactersByWorkspace,
  type DrizzleDb,
} from "@sceneflow/db";
import {
  concatModalVideos,
  createDefaultProviderRouter,
  maxVideoTwinsForPlan,
  type ProviderRouter,
  type ProviderTier,
} from "@sceneflow/provider-router";
import { withBoundedRetry } from "@sceneflow/workers";
import { getRuntimeDb } from "./db-runtime";
import { checkRateLimit } from "./rate-limit";
import { getStorageCleaner, refreshR2SignedUrlIfNeeded, type StorageCleaner } from "./storage";
import { isValidUuid } from "./validation";

interface LibraryDeps {
  db?: DrizzleDb;
  router?: ProviderRouter;
  storageCleaner?: StorageCleaner;
  retryBackoffMs?: number;
}

const characterIdempotencyCache = new Map<
  string,
  { status: "in_flight" } | { status: "done"; payload: Record<string, unknown> }
>();

export function resetCharacterIdempotencyForTests(): void {
  characterIdempotencyCache.clear();
}

export async function handleListCharacters(req: Request, deps: LibraryDeps = {}) {
  try {
    const url = new URL(req.url);
    const workspaceId = url.searchParams.get("workspaceId");
    const userId = url.searchParams.get("userId") ?? req.headers.get("x-user-id");

    if (!workspaceId || !userId || !isValidUuid(workspaceId)) {
      return NextResponse.json({ error: "Valid workspaceId and userId are required" }, { status: 400 });
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const characters = (await listCharactersByWorkspace(db, workspaceId)).map((c) => ({
      ...c,
      baseImageUrl: refreshR2SignedUrlIfNeeded(c.baseImageUrl),
      referenceVideoUrl: c.referenceVideoUrl
        ? refreshR2SignedUrlIfNeeded(c.referenceVideoUrl)
        : null,
    }));
    return NextResponse.json({ characters }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list characters" },
      { status: 500 },
    );
  }
}

export async function handleCreateCharacter(req: Request, deps: LibraryDeps = {}) {
  let idempotencyCacheKey: string | null = null;
  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      idempotencyKey?: string;
      name?: string;
      prompt?: string;
      language?: string;
      tier?: ProviderTier;
      avatarType?: "video_twin" | "synthetic_photo";
      referenceVideoUrl?: string;
      extractedVoiceRefUrl?: string;
      consentTranscript?: string;
      calibrationDurationSec?: number;
      isRealLikeness?: boolean;
      realVoiceRefUrl?: string;
      realPhotoUrl?: string;
      consentVerificationUrl?: string;
      consentType?: "video_declaration" | "signed_document";
      consentStatus?: "pending" | "verified" | "rejected";
      consentDeclaredName?: string;
      consentExtractedText?: string;
      consentVerifiedAt?: string;
      consentChallengeId?: string;
    };

    const avatarType = body.avatarType ?? "synthetic_photo";
    const userId = body.userId ?? req.headers.get("x-user-id");
    if (
      !body.workspaceId ||
      !userId ||
      !body.name ||
      (avatarType === "synthetic_photo" && !body.prompt) ||
      !isValidUuid(body.workspaceId)
    ) {
      return NextResponse.json(
        { error: "Valid workspaceId, userId, name, and prompt (for synthetic personas) are required" },
        { status: 400 },
      );
    }

    const rl = checkRateLimit(`characters:${body.workspaceId}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many character generation requests" }, { status: 429 });
    }

    const idempotencyKey = body.idempotencyKey ?? req.headers.get("x-idempotency-key");
    if (idempotencyKey) {
      idempotencyCacheKey = `${body.workspaceId}:${idempotencyKey}`;
      const existing = characterIdempotencyCache.get(idempotencyCacheKey);
      if (existing?.status === "in_flight") {
        return NextResponse.json({ error: "Character generation already in progress" }, { status: 409 });
      }
      if (existing?.status === "done") {
        return NextResponse.json(existing.payload, { status: 201 });
      }
      characterIdempotencyCache.set(idempotencyCacheKey, { status: "in_flight" });
    }

    const usesRealLikeness = Boolean(
      avatarType === "video_twin" || body.isRealLikeness || body.realVoiceRefUrl || body.realPhotoUrl,
    );
    if (avatarType === "video_twin") {
      if (!body.referenceVideoUrl?.trim()) {
        if (idempotencyCacheKey) characterIdempotencyCache.delete(idempotencyCacheKey);
        return NextResponse.json(
          { error: "referenceVideoUrl is required for an animated Video Twin" },
          { status: 400 },
        );
      }
      if (
        typeof body.calibrationDurationSec === "number" &&
        (body.calibrationDurationSec < 20 || body.calibrationDurationSec > 90)
      ) {
        if (idempotencyCacheKey) characterIdempotencyCache.delete(idempotencyCacheKey);
        return NextResponse.json(
          { error: "Calibration video duration must be between 20s and 90s" },
          { status: 400 },
        );
      }
      if (!body.consentTranscript?.trim() && !body.consentVerificationUrl) {
        if (idempotencyCacheKey) characterIdempotencyCache.delete(idempotencyCacheKey);
        return NextResponse.json(
          { error: "Spoken consent verification is required for Video Twin creation" },
          { status: 403 },
        );
      }
    } else if (usesRealLikeness && !body.consentVerificationUrl) {
      if (idempotencyCacheKey) characterIdempotencyCache.delete(idempotencyCacheKey);
      return NextResponse.json(
        { error: "Verified consent (consentVerificationUrl) is required for real voice or photo uploads" },
        { status: 403 },
      );
    }

    if (body.consentStatus === "rejected") {
      if (idempotencyCacheKey) characterIdempotencyCache.delete(idempotencyCacheKey);
      return NextResponse.json(
        { error: "Consent verification was rejected and cannot be used for character creation" },
        { status: 422 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      if (idempotencyCacheKey) characterIdempotencyCache.delete(idempotencyCacheKey);
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (avatarType === "video_twin") {
      const workspace = await getWorkspaceById(db, body.workspaceId);
      const planTier = workspace?.planTier ?? "starter";
      const maxAllowed = maxVideoTwinsForPlan(planTier);
      if (maxAllowed <= 0) {
        if (idempotencyCacheKey) characterIdempotencyCache.delete(idempotencyCacheKey);
        return NextResponse.json(
          {
            error:
              "Animated Video Avatar Twin is available on Growth and Agency plans. Upgrade your workspace to unlock.",
            code: "PLAN_UPGRADE_REQUIRED",
          },
          { status: 403 },
        );
      }
      const existingCount = await countVideoTwinsInWorkspace(db, body.workspaceId);
      if (existingCount >= maxAllowed) {
        if (idempotencyCacheKey) characterIdempotencyCache.delete(idempotencyCacheKey);
        return NextResponse.json(
          {
            error: `Video Twin limit (${maxAllowed}) reached for your ${planTier} plan.`,
            code: "VIDEO_TWIN_LIMIT_REACHED",
          },
          { status: 403 },
        );
      }
    }

    const router = deps.router ?? createDefaultProviderRouter();
    const tier = body.tier ?? "open_source";
    const imageProvider = router.getCharacterImageProvider(tier);
    const voiceProvider = router.getVoiceProvider(tier);
    const retryOpts = { maxAttempts: 3, backoffMs: deps.retryBackoffMs ?? 0 };

    let effectiveTwinVideoUrl = body.referenceVideoUrl;
    if (
      avatarType === "video_twin" &&
      effectiveTwinVideoUrl &&
      effectiveTwinVideoUrl.split("?")[0].toLowerCase().endsWith(".webm") &&
      !effectiveTwinVideoUrl.includes("sceneflow.local")
    ) {
      try {
        const normalized = await concatModalVideos([effectiveTwinVideoUrl], {
          backoffMs: deps.retryBackoffMs ?? 0,
        });
        if (normalized?.videoUrl) {
          effectiveTwinVideoUrl = normalized.videoUrl;
        }
      } catch {
        // Keep original URL if Modal normalization is unavailable.
      }
    }

    const sheet =
      avatarType === "video_twin"
        ? {
            baseImageUrl: body.realPhotoUrl || effectiveTwinVideoUrl!,
            pulidEmbeddingRef: "video_twin_calibrated",
          }
        : body.realPhotoUrl
          ? { baseImageUrl: body.realPhotoUrl, pulidEmbeddingRef: "real_likeness_verified" }
          : await withBoundedRetry(() => imageProvider.generateCharacterSheet({ prompt: body.prompt! }), retryOpts);

    const effectiveVoiceRefUrl =
      avatarType === "video_twin"
        ? body.extractedVoiceRefUrl ?? effectiveTwinVideoUrl
        : body.realVoiceRefUrl;

    let voicePreview;
    try {
      voicePreview = await withBoundedRetry(
        () =>
          voiceProvider.synthesize({
            text: `Hello, I am ${body.name}.`,
            language: body.language ?? "en",
            voiceRefUrl: effectiveVoiceRefUrl,
          }),
        retryOpts,
      );
    } catch (voiceErr) {
      if (!body.realPhotoUrl && avatarType !== "video_twin") {
        const cleaner = deps.storageCleaner ?? getStorageCleaner();
        await cleaner.deleteObject(sheet.baseImageUrl);
      }
      throw voiceErr;
    }

    const character = await createCharacter(db, {
      workspaceId: body.workspaceId,
      name: body.name,
      avatarType,
      baseImageUrl: sheet.baseImageUrl,
      referenceVideoUrl: avatarType === "video_twin" ? effectiveTwinVideoUrl! : null,
      extractedVoiceRefUrl:
        avatarType === "video_twin"
          ? body.extractedVoiceRefUrl ?? effectiveTwinVideoUrl!
          : null,
      consentTranscript: avatarType === "video_twin" ? body.consentTranscript ?? null : null,
      pulidEmbeddingRef: sheet.pulidEmbeddingRef,
      consentVerificationUrl: body.consentVerificationUrl ?? body.referenceVideoUrl ?? null,
      consentType: body.consentType ?? (avatarType === "video_twin" ? "video_declaration" : null),
      consentStatus: body.consentStatus ?? (avatarType === "video_twin" ? "verified" : "pending"),
      consentDeclaredName: body.consentDeclaredName ?? null,
      consentExtractedText: body.consentExtractedText ?? body.consentTranscript ?? null,
      consentVerifiedAt: body.consentVerifiedAt
        ? new Date(body.consentVerifiedAt)
        : avatarType === "video_twin"
          ? new Date()
          : null,
      consentChallengeId: body.consentChallengeId ?? null,
      voiceProviderConfig: {
        providerId: voiceProvider.id,
        tier,
        language: body.language ?? "en",
        previewAudioUrl: voicePreview.audioUrl,
        ...(avatarType === "video_twin" ? { extractedFromVideo: true } : {}),
      },
    });

    const payload = { character };
    if (idempotencyCacheKey) {
      characterIdempotencyCache.set(idempotencyCacheKey, { status: "done", payload });
    }
    return NextResponse.json(payload, { status: 201 });
  } catch (err) {
    if (idempotencyCacheKey) characterIdempotencyCache.delete(idempotencyCacheKey);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create character" },
      { status: 400 },
    );
  }
}

export async function handleDeleteCharacter(req: Request, characterId: string, deps: LibraryDeps = {}) {
  try {
    const url = new URL(req.url);
    const workspaceId = url.searchParams.get("workspaceId");
    const userId = url.searchParams.get("userId") ?? req.headers.get("x-user-id");

    if (!workspaceId || !userId || !characterId || !isValidUuid(workspaceId) || !isValidUuid(characterId)) {
      return NextResponse.json(
        { error: "Valid workspaceId, userId, and characterId are required" },
        { status: 400 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const deleted = await deleteCharacterForWorkspace(db, characterId, workspaceId);
    if (!deleted) {
      return NextResponse.json({ error: "Character not found" }, { status: 404 });
    }

    const cleaner = deps.storageCleaner ?? getStorageCleaner();
    await cleaner.deleteObject(deleted.baseImageUrl);

    return NextResponse.json({ deletedId: deleted.id }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete character" },
      { status: 500 },
    );
  }
}
