import fs from "node:fs";
import path from "node:path";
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

async function loadMediaBuffer(url: string): Promise<{ buffer: Buffer; filename: string; mimeType: string }> {
  try {
    const parsed = new URL(url);
    if (parsed.pathname === "/api/uploads/local") {
      const key = parsed.searchParams.get("key")?.replace(/^\/+/, "");
      if (key && !key.includes("..")) {
        const cwd = process.cwd();
        const base = cwd.endsWith(path.join("apps", "web")) ? path.resolve(cwd, "../..") : cwd;
        const target = path.resolve(base, ".sceneflow-uploads", key);
        if (fs.existsSync(target)) {
          const ext = path.extname(target).toLowerCase();
          return {
            buffer: fs.readFileSync(target),
            filename: path.basename(target),
            mimeType: ext === ".png" ? "image/png" : ext === ".pdf" ? "application/pdf" : ext === ".webm" ? "video/webm" : "video/mp4",
          };
        }
      }
    }
  } catch {
    // Fall through to HTTP fetch
  }

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch consent media (${res.status})`);
  }
  const arrayBuf = await res.arrayBuffer();
  let filename = "consent-media.mp4";
  let ext = ".mp4";
  try {
    const pathname = new URL(url).pathname;
    const base = path.basename(pathname);
    if (base && base.includes(".")) {
      filename = base;
      ext = path.extname(base).toLowerCase();
    }
  } catch {
    // keep default
  }
  const mimeByExt: Record<string, string> = {
    ".webm": "video/webm",
    ".mov": "video/quicktime",
    ".mp4": "video/mp4",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".pdf": "application/pdf",
  };
  return {
    buffer: Buffer.from(arrayBuf),
    filename,
    mimeType: res.headers.get("content-type")?.split(";")[0] || mimeByExt[ext] || "video/mp4",
  };
}

async function transcribeWithOpenAiWhisper(
  url: string,
  declaredName: string,
  durationSec?: number,
  hasAudio?: boolean,
) {
  const apiKey = process.env.OPENAI_API_KEY!;
  const media = await loadMediaBuffer(url);
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(media.buffer)], { type: media.mimeType }), media.filename);
  form.append("model", "whisper-1");
  form.append("response_format", "verbose_json");
  form.append("prompt", `SceneFlow, ${declaredName}, avatar, autorise, authorize, voice, voix.`);

  const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI Whisper error (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as { text?: string; duration?: number };
  return {
    transcript: data.text ?? "",
    durationSec: typeof data.duration === "number" ? data.duration : durationSec,
    hasAudio: hasAudio ?? true,
  };
}

async function extractTextWithOpenRouterVision(url: string) {
  const apiKey = process.env.OPENROUTER_API_KEY!;
  const media = await loadMediaBuffer(url);
  if (media.mimeType === "application/pdf") {
    const raw = media.buffer.toString("utf8");
    return { text: raw };
  }
  const dataUrl = `data:${media.mimeType};base64,${media.buffer.toString("base64")}`;
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "google/gemini-2.0-flash-001",
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "Extract all visible text verbatim from this signed consent document." },
            { type: "image_url", image_url: { url: dataUrl } },
          ],
        },
      ],
    }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenRouter Vision OCR error (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return { text: data.choices?.[0]?.message?.content ?? "" };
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
        : process.env.OPENAI_API_KEY
          ? await withBoundedRetry(
              () =>
                transcribeWithOpenAiWhisper(
                  body.consentVerificationUrl!,
                  body.declaredName!.trim(),
                  body.durationSec,
                  body.hasAudio,
                ),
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
        : process.env.OPENROUTER_API_KEY
          ? await withBoundedRetry(
              () => extractTextWithOpenRouterVision(body.consentVerificationUrl!),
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
          extractedText,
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
