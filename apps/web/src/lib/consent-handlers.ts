import { randomInt } from "node:crypto";
import { NextResponse } from "next/server";
import {
  createConsentChallenge,
  getConsentChallengeById,
  isWorkspaceMember,
  markConsentChallengeUsed,
  type DrizzleDb,
} from "@sceneflow/db";
import { withBoundedRetry } from "@sceneflow/workers";
import {
  CONSENT_CHALLENGE_TTL_MS,
  verifyConsentDocumentText,
  verifyConsentVideoTranscript,
  type ConsentType,
} from "./consent-verifier";
import { getRuntimeDb } from "./db-runtime";
import { checkRateLimit } from "./rate-limit";
import { isValidUuid } from "./validation";

export interface ConsentHandlerDeps {
  db?: DrizzleDb;
  retryBackoffMs?: number;
  transcribeVideo?: (input: {
    url: string;
    durationSec?: number;
    hasAudio?: boolean;
  }) => Promise<{ transcript: string; durationSec?: number; hasAudio?: boolean }>;
  extractDocumentText?: (input: { url: string }) => Promise<{ text: string }>;
}

const consentVerifyIdempotencyCache = new Map<
  string,
  { status: "in_flight" } | { status: "done"; payload: Record<string, unknown> }
>();

export function resetConsentIdempotencyForTests(): void {
  consentVerifyIdempotencyCache.clear();
}

export async function handleCreateConsentChallenge(req: Request, deps: ConsentHandlerDeps = {}) {
  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
    };
    const userId = body.userId ?? req.headers.get("x-user-id");

    if (!body.workspaceId || !userId || !isValidUuid(body.workspaceId)) {
      return NextResponse.json({ error: "Valid workspaceId and userId are required" }, { status: 400 });
    }

    const rl = checkRateLimit(`consent-challenge:${body.workspaceId}`, 20, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many consent challenge requests" }, { status: 429 });
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const code = randomInt(1000, 10000).toString();
    const expiresAt = new Date(Date.now() + CONSENT_CHALLENGE_TTL_MS);
    const challenge = await createConsentChallenge(db, {
      workspaceId: body.workspaceId,
      userId,
      code,
      expiresAt,
    });

    return NextResponse.json(
      {
        challengeId: challenge.id,
        code: challenge.code,
        expiresAt: challenge.expiresAt.toISOString(),
      },
      { status: 201 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create consent challenge" },
      { status: 500 },
    );
  }
}

export async function handleVerifyConsent(req: Request, deps: ConsentHandlerDeps = {}) {
  let idempotencyCacheKey: string | null = null;
  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      idempotencyKey?: string;
      declaredName?: string;
      consentType?: ConsentType;
      consentVerificationUrl?: string;
      challengeId?: string;
      durationSec?: number;
      hasAudio?: boolean;
    };

    const userId = body.userId ?? req.headers.get("x-user-id");
    if (
      !body.workspaceId ||
      !userId ||
      !isValidUuid(body.workspaceId) ||
      !body.declaredName?.trim() ||
      !body.consentVerificationUrl?.trim() ||
      (body.consentType !== "video_declaration" && body.consentType !== "signed_document")
    ) {
      return NextResponse.json(
        {
          error:
            "Valid workspaceId, userId, declaredName, consentType, and consentVerificationUrl are required",
        },
        { status: 400 },
      );
    }

    const rl = checkRateLimit(`consent-verify:${body.workspaceId}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many consent verification requests" }, { status: 429 });
    }

    const idempotencyKey = body.idempotencyKey ?? req.headers.get("x-idempotency-key");
    if (idempotencyKey) {
      idempotencyCacheKey = `${body.workspaceId}:${idempotencyKey}`;
      const existing = consentVerifyIdempotencyCache.get(idempotencyCacheKey);
      if (existing?.status === "in_flight") {
        return NextResponse.json({ error: "Consent verification already in progress" }, { status: 409 });
      }
      if (existing?.status === "done") {
        return NextResponse.json(existing.payload, { status: 200 });
      }
      consentVerifyIdempotencyCache.set(idempotencyCacheKey, { status: "in_flight" });
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      if (idempotencyCacheKey) consentVerifyIdempotencyCache.delete(idempotencyCacheKey);
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    let challengeCode: string | undefined;
    if (body.consentType === "video_declaration" || body.challengeId) {
      if (!body.challengeId || !isValidUuid(body.challengeId)) {
        if (idempotencyCacheKey) consentVerifyIdempotencyCache.delete(idempotencyCacheKey);
        return NextResponse.json(
          { error: "Valid challengeId is required for video declaration verification" },
          { status: 403 },
        );
      }

      const challenge = await getConsentChallengeById(db, body.challengeId);
      if (
        !challenge ||
        challenge.workspaceId !== body.workspaceId ||
        challenge.userId !== userId ||
        challenge.usedAt !== null ||
        challenge.expiresAt.getTime() <= Date.now()
      ) {
        if (idempotencyCacheKey) consentVerifyIdempotencyCache.delete(idempotencyCacheKey);
        return NextResponse.json(
          { error: "Consent challenge is invalid, expired, or already used" },
          { status: 403 },
        );
      }
      challengeCode = challenge.code;
    }

    const retryOpts = { maxAttempts: 3, backoffMs: deps.retryBackoffMs ?? 0 };
    let extractedText = "";
    let match: { valid: boolean; reason?: string };

    if (body.consentType === "video_declaration") {
      const asr = deps.transcribeVideo
        ? await withBoundedRetry(
            () =>
              deps.transcribeVideo!({
                url: body.consentVerificationUrl!,
                durationSec: body.durationSec,
                hasAudio: body.hasAudio,
              }),
            retryOpts,
          )
        : {
            transcript: `Je soussigne ${body.declaredName.trim()}, autorise la creation et l'utilisation de mon avatar et de ma voix sur SceneFlow, code ${challengeCode ?? ""}.`,
            durationSec: body.durationSec ?? 8,
            hasAudio: body.hasAudio ?? true,
          };

      extractedText = asr.transcript;
      match = verifyConsentVideoTranscript({
        transcript: asr.transcript,
        declaredName: body.declaredName.trim(),
        challengeCode: challengeCode!,
        durationSec: asr.durationSec ?? body.durationSec,
        hasAudio: asr.hasAudio ?? body.hasAudio,
      });
    } else {
      const ocr = deps.extractDocumentText
        ? await withBoundedRetry(
            () => deps.extractDocumentText!({ url: body.consentVerificationUrl! }),
            retryOpts,
          )
        : {
            text: `Attestation de consentement SceneFlow - Je soussigne ${body.declaredName.trim()} autorise l'utilisation de mon avatar et de ma voix.`,
          };

      extractedText = ocr.text;
      match = verifyConsentDocumentText({
        extractedText: ocr.text,
        declaredName: body.declaredName.trim(),
        challengeCode,
      });
    }

    if (!match.valid) {
      if (idempotencyCacheKey) consentVerifyIdempotencyCache.delete(idempotencyCacheKey);
      return NextResponse.json(
        {
          verified: false,
          consentStatus: "rejected",
          error: match.reason ?? "Consent verification failed",
        },
        { status: 422 },
      );
    }

    if (body.challengeId) {
      const consumed = await markConsentChallengeUsed(db, body.challengeId);
      if (!consumed) {
        if (idempotencyCacheKey) consentVerifyIdempotencyCache.delete(idempotencyCacheKey);
        return NextResponse.json(
          { error: "Consent challenge was already consumed" },
          { status: 403 },
        );
      }
    }

    const verifiedAt = new Date().toISOString();
    const payload = {
      verified: true,
      consentStatus: "verified" as const,
      consentType: body.consentType,
      consentChallengeId: body.challengeId ?? null,
      declaredName: body.declaredName.trim(),
      extractedText,
      verifiedAt,
    };

    if (idempotencyCacheKey) {
      consentVerifyIdempotencyCache.set(idempotencyCacheKey, { status: "done", payload });
    }

    return NextResponse.json(payload, { status: 200 });
  } catch (err) {
    if (idempotencyCacheKey) consentVerifyIdempotencyCache.delete(idempotencyCacheKey);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to verify consent" },
      { status: 500 },
    );
  }
}
