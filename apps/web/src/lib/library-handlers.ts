import { NextResponse } from "next/server";
import {
  countVideoTwinsInWorkspace,
  createCharacter,
  deleteCharacterForWorkspace,
  getWorkspaceById,
  isWorkspaceMember,
  listCharactersByWorkspace,
  updateCharacterAssets,
  type DrizzleDb,
} from "@sceneflow/db";
import {
  cloneElevenLabsVoice,
  concatModalVideos,
  createDefaultProviderRouter,
  extractModalAudio,
  extractModalFrame,
  maxVideoTwinsForPlan,
  type ProviderRouter,
  type ProviderTier,
} from "@sceneflow/provider-router";

export function buildLocalizedVoiceGreeting(name: string, language = "en"): string {
  const safeName = name.trim() || "Creator";
  switch (language.toLowerCase()) {
    case "zh":
      return `你好，我是${safeName}，这是我的克隆声音。`;
    case "fr":
      return `Bonjour, je suis ${safeName}, voici ma voix clonée.`;
    case "es":
      return `Hola, soy ${safeName}, esta es mi voz clonada.`;
    case "ar":
      return `مرحباً، أنا ${safeName}، هذا هو صوتي المستنسخ.`;
    case "de":
      return `Hallo, ich bin ${safeName}, das ist meine geklonte Stimme.`;
    case "pt":
      return `Olá, eu sou ${safeName}, esta é a minha voz clonada.`;
    case "ja":
      return `こんにちは、${safeName}です。これは私のクローン音声です。`;
    default:
      return `Hello, I am ${safeName}, this is my cloned voice.`;
  }
}
import { withBoundedRetry } from "@sceneflow/workers";
import { getRuntimeDb } from "./db-runtime";
import { checkRateLimit } from "./rate-limit";
import {
  getStorageCleaner,
  refreshR2SignedUrlIfNeeded,
  uploadDataUrlToR2,
  type StorageCleaner,
} from "./storage";
import { resolveElevenLabsVoiceSettings, type VoiceToneDirective } from "./avatar-approval";
import { resolveBackgroundPayload } from "./avatar-bg-presets";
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

    const refreshLangMap = (raw: unknown): Record<string, string> | undefined => {
      if (!raw || typeof raw !== "object") return undefined;
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
        if (typeof v === "string" && v) {
          out[k] = refreshR2SignedUrlIfNeeded(v);
        }
      }
      return Object.keys(out).length > 0 ? out : undefined;
    };

    const characters = (await listCharactersByWorkspace(db, workspaceId)).map((c) => {
      const vc = (c.voiceProviderConfig ?? {}) as Record<string, unknown>;
      const previewAudioByLang = refreshLangMap(vc.previewAudioByLang);
      const generatedAvatarsByLang = refreshLangMap(vc.generatedAvatarsByLang);
      return {
        ...c,
        baseImageUrl: refreshR2SignedUrlIfNeeded(c.baseImageUrl),
        referenceVideoUrl: c.referenceVideoUrl
          ? refreshR2SignedUrlIfNeeded(c.referenceVideoUrl)
          : null,
        extractedVoiceRefUrl: c.extractedVoiceRefUrl
          ? refreshR2SignedUrlIfNeeded(c.extractedVoiceRefUrl)
          : null,
        voiceProviderConfig: {
          ...vc,
          ...(typeof vc.previewAudioUrl === "string"
            ? { previewAudioUrl: refreshR2SignedUrlIfNeeded(vc.previewAudioUrl) }
            : {}),
          ...(typeof vc.generatedAvatarUrl === "string"
            ? { generatedAvatarUrl: refreshR2SignedUrlIfNeeded(vc.generatedAvatarUrl) }
            : {}),
          ...(previewAudioByLang ? { previewAudioByLang } : {}),
          ...(generatedAvatarsByLang ? { generatedAvatarsByLang } : {}),
        },
      };
    });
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
      previewScript?: string;
      voiceTone?: VoiceToneDirective;
      bgColor?: string;
      bgImageUrl?: string;
      frameSec?: number;
      generateAvatarVideo?: boolean;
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

    let portraitImageUrl = body.realPhotoUrl;
    if (
      avatarType === "video_twin" &&
      !portraitImageUrl &&
      effectiveTwinVideoUrl &&
      !effectiveTwinVideoUrl.includes("sceneflow.local")
    ) {
      try {
        const bgPayload = resolveBackgroundPayload({
          bgColor: body.bgColor,
          bgImageUrl: body.bgImageUrl,
        });
        const frame = await extractModalFrame(
          {
            videoUrl: effectiveTwinVideoUrl,
            frameSec: typeof body.frameSec === "number" ? body.frameSec : 1.0,
            ...bgPayload,
          },
          { backoffMs: deps.retryBackoffMs ?? 0 },
        );
        if (frame?.imageUrl) {
          portraitImageUrl = frame.imageUrl;
        }
      } catch {
        // Keep video URL fallback if frame extraction is unavailable.
      }
    }

    const sheet =
      avatarType === "video_twin"
        ? {
            baseImageUrl: portraitImageUrl || effectiveTwinVideoUrl!,
            pulidEmbeddingRef: "video_twin_calibrated",
          }
        : body.realPhotoUrl
          ? { baseImageUrl: body.realPhotoUrl, pulidEmbeddingRef: "real_likeness_verified" }
          : await withBoundedRetry(() => imageProvider.generateCharacterSheet({ prompt: body.prompt! }), retryOpts);

    let effectiveVoiceRefUrl =
      avatarType === "video_twin"
        ? body.extractedVoiceRefUrl ?? effectiveTwinVideoUrl
        : body.realVoiceRefUrl;

    let clonedVoiceId: string | undefined;
    let activeVoiceProvider = voiceProvider;
    const hasElevenLabs = Boolean(process.env.ELEVENLABS_API_KEY);
    if (
      hasElevenLabs &&
      effectiveVoiceRefUrl &&
      !effectiveVoiceRefUrl.includes("sceneflow.local") &&
      (avatarType === "video_twin" || Boolean(body.realVoiceRefUrl))
    ) {
      try {
        if (avatarType === "video_twin" && effectiveTwinVideoUrl) {
          const extracted = await extractModalAudio(effectiveTwinVideoUrl, {
            backoffMs: deps.retryBackoffMs ?? 0,
          });
          if (extracted?.audioUrl) {
            effectiveVoiceRefUrl = extracted.audioUrl;
          }
        }
        const cloned = await cloneElevenLabsVoice(
          {
            name: body.name,
            sampleUrl: effectiveVoiceRefUrl,
            description: `SceneFlow Twin for ${body.name}`,
          },
          { backoffMs: deps.retryBackoffMs ?? 0 },
        );
        if (cloned?.voiceId) {
          clonedVoiceId = cloned.voiceId;
          activeVoiceProvider = router.getVoiceProvider("premium");
        }
      } catch {
        // Fallback cleanly to configured voiceProvider if cloning fails.
      }
    }

    let previewGreeting =
      body.previewScript?.trim() ||
      buildLocalizedVoiceGreeting(body.name, body.language ?? "en");

    if (body.previewScript?.trim() && (process.env.OPENAI_API_KEY || process.env.OPENROUTER_API_KEY)) {
      try {
        const openaiKey = process.env.OPENAI_API_KEY ?? "";
        const openrouterKey = process.env.OPENROUTER_API_KEY ?? "";
        const endpoint = openaiKey
          ? "https://api.openai.com/v1/chat/completions"
          : "https://openrouter.ai/api/v1/chat/completions";
        const apiKey = openaiKey || openrouterKey;
        const model = openaiKey ? "gpt-4o-mini" : "openai/gpt-4o-mini";
        const trRes = await fetch(endpoint, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model,
            temperature: 0.2,
            messages: [
              {
                role: "system",
                content: `Translate the user's short spoken phrase naturally into language code "${body.language ?? "en"}". Return ONLY the translated text, nothing else.`,
              },
              { role: "user", content: previewGreeting },
            ],
          }),
        });
        if (trRes.ok) {
          const trData = (await trRes.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const translated = trData.choices?.[0]?.message?.content?.trim();
          if (translated) previewGreeting = translated;
        }
      } catch {
        // Keep original previewScript if translation fails.
      }
    }
    const voiceSettings = resolveElevenLabsVoiceSettings(body.voiceTone ?? "natural");
    let voicePreview;
    try {
      voicePreview = await withBoundedRetry(
        () =>
          activeVoiceProvider.synthesize({
            text: previewGreeting,
            language: body.language ?? "en",
            voiceRefUrl: clonedVoiceId ?? effectiveVoiceRefUrl,
            voiceSettings,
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

    let publicPreviewAudioUrl = voicePreview.audioUrl;
    if (publicPreviewAudioUrl.startsWith("data:")) {
      try {
        publicPreviewAudioUrl = await uploadDataUrlToR2(
          publicPreviewAudioUrl,
          `renders/audio/preview-${Date.now()}.mp3`,
        );
      } catch {
        // Keep data URL fallback if R2 upload fails.
      }
    }

    let generatedAvatarUrl: string | undefined;
    let avatarWarning: string | undefined;
    if (
      body.generateAvatarVideo === true &&
      avatarType === "video_twin" &&
      process.env.HEYGEN_API_KEY &&
      portraitImageUrl &&
      /^https?:\/\//i.test(publicPreviewAudioUrl) &&
      !publicPreviewAudioUrl.includes("sceneflow.local")
    ) {
      try {
        const heygen = router.getAvatarProvider("premium");
        const rendered = await heygen.renderTalkingHead({
          characterBaseImageUrl: portraitImageUrl,
          audioUrl: publicPreviewAudioUrl,
          targetDurationSec: 5,
        });
        if (rendered.videoUrl && !rendered.videoUrl.includes("sceneflow.local")) {
          generatedAvatarUrl = rendered.videoUrl;
        }
      } catch (err) {
        avatarWarning =
          err instanceof Error
            ? `HeyGen Avatar non généré : ${err.message}`
            : "HeyGen Avatar non généré (erreur API).";
      }
    }

    const character = await createCharacter(db, {
      workspaceId: body.workspaceId,
      name: body.name,
      avatarType,
      baseImageUrl: sheet.baseImageUrl,
      referenceVideoUrl: avatarType === "video_twin" ? effectiveTwinVideoUrl! : null,
      extractedVoiceRefUrl:
        avatarType === "video_twin"
          ? effectiveVoiceRefUrl ?? effectiveTwinVideoUrl!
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
        providerId: clonedVoiceId ?? activeVoiceProvider.id,
        tier: clonedVoiceId ? "premium" : tier,
        language: body.language ?? "en",
        previewAudioUrl: publicPreviewAudioUrl,
        previewAudioByLang: {
          [body.language ?? "en"]: publicPreviewAudioUrl,
        },
        ...(avatarType === "video_twin" ? { extractedFromVideo: true } : {}),
        ...(clonedVoiceId ? { clonedVoice: true } : {}),
        ...(generatedAvatarUrl
          ? {
              generatedAvatarUrl,
              generatedAvatarsByLang: { [body.language ?? "en"]: generatedAvatarUrl },
            }
          : {}),
      },
    });

    const payload = { character, avatarWarning };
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

export async function handleUpdateCharacterPreview(
  req: Request,
  characterId: string,
  deps: LibraryDeps = {},
) {
  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      action?: "portrait" | "voice" | "heygen_video";
      bgColor?: string;
      bgImageUrl?: string;
      frameSec?: number;
      language?: string;
      voiceTone?: VoiceToneDirective;
      previewScript?: string;
      forceRegenerate?: boolean;
    };
    const userId = body.userId ?? req.headers.get("x-user-id");
    if (
      !body.workspaceId ||
      !userId ||
      !body.action ||
      !isValidUuid(body.workspaceId) ||
      !isValidUuid(characterId)
    ) {
      return NextResponse.json(
        { error: "Valid workspaceId, userId, characterId, and action are required" },
        { status: 400 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const list = await listCharactersByWorkspace(db, body.workspaceId);
    const char = list.find((c) => c.id === characterId);
    if (!char) {
      return NextResponse.json({ error: "Character not found" }, { status: 404 });
    }

    const router = deps.router ?? createDefaultProviderRouter();
    const retryOpts = { maxAttempts: 3, backoffMs: deps.retryBackoffMs ?? 0 };
    const prevConfig = (char.voiceProviderConfig ?? {}) as Record<string, unknown>;

    if (body.action === "portrait") {
      const sourceVideo = char.referenceVideoUrl;
      if (!sourceVideo) {
        return NextResponse.json(
          { error: "No calibration video found for portrait extraction" },
          { status: 400 },
        );
      }
      const freshVideoUrl = refreshR2SignedUrlIfNeeded(sourceVideo);
      const bgPayload = resolveBackgroundPayload({
        bgColor: body.bgColor,
        bgImageUrl: body.bgImageUrl,
      });
      const frame = await extractModalFrame(
        {
          videoUrl: freshVideoUrl,
          frameSec: typeof body.frameSec === "number" ? body.frameSec : 1.0,
          ...bgPayload,
        },
        { backoffMs: deps.retryBackoffMs ?? 0 },
      );
      if (!frame?.imageUrl) {
        return NextResponse.json({ error: "Portrait extraction failed" }, { status: 502 });
      }
      const updated = await updateCharacterAssets(db, {
        characterId,
        workspaceId: body.workspaceId,
        baseImageUrl: frame.imageUrl,
      });
      return NextResponse.json({ character: updated }, { status: 200 });
    }

    if (body.action === "voice") {
      const targetLang = body.language ?? String(prevConfig.language ?? "en");
      const prevAudioMap = (prevConfig.previewAudioByLang ?? {}) as Record<string, string>;
      const prevVideoMap = (prevConfig.generatedAvatarsByLang ?? {}) as Record<string, string>;

      if (
        !body.forceRegenerate &&
        !body.previewScript?.trim() &&
        prevAudioMap[targetLang]
      ) {
        const nextConfig = {
          ...prevConfig,
          language: targetLang,
          previewAudioUrl: prevAudioMap[targetLang],
          generatedAvatarUrl: prevVideoMap[targetLang] ?? null,
        };
        const updated = await updateCharacterAssets(db, {
          characterId,
          workspaceId: body.workspaceId,
          voiceProviderConfig: nextConfig,
        });
        return NextResponse.json({ character: updated, cached: true }, { status: 200 });
      }

      let textToSpeak =
        body.previewScript?.trim() || buildLocalizedVoiceGreeting(char.name, targetLang);

      if (body.previewScript?.trim() && (process.env.OPENAI_API_KEY || process.env.OPENROUTER_API_KEY)) {
        try {
          const openaiKey = process.env.OPENAI_API_KEY ?? "";
          const openrouterKey = process.env.OPENROUTER_API_KEY ?? "";
          const endpoint = openaiKey
            ? "https://api.openai.com/v1/chat/completions"
            : "https://openrouter.ai/api/v1/chat/completions";
          const apiKey = openaiKey || openrouterKey;
          const model = openaiKey ? "gpt-4o-mini" : "openai/gpt-4o-mini";
          const trRes = await fetch(endpoint, {
            method: "POST",
            headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              model,
              temperature: 0.2,
              messages: [
                {
                  role: "system",
                  content: `Translate the user's short spoken phrase naturally into language code "${targetLang}". Return ONLY the translated text, nothing else.`,
                },
                { role: "user", content: textToSpeak },
              ],
            }),
          });
          if (trRes.ok) {
            const trData = (await trRes.json()) as {
              choices?: Array<{ message?: { content?: string } }>;
            };
            const translated = trData.choices?.[0]?.message?.content?.trim();
            if (translated) textToSpeak = translated;
          }
        } catch {
          // Keep original text if translation fails.
        }
      }

      const isCloned = Boolean(prevConfig.clonedVoice && prevConfig.providerId);
      const voiceProvider = router.getVoiceProvider(isCloned ? "premium" : "open_source");
      const voiceSettings = resolveElevenLabsVoiceSettings(body.voiceTone ?? "natural");
      const voiceRes = await withBoundedRetry(
        () =>
          voiceProvider.synthesize({
            text: textToSpeak,
            language: targetLang,
            voiceRefUrl: isCloned ? String(prevConfig.providerId) : char.extractedVoiceRefUrl ?? undefined,
            voiceSettings,
          }),
        retryOpts,
      );

      let publicAudioUrl = voiceRes.audioUrl;
      if (publicAudioUrl.startsWith("data:")) {
        try {
          publicAudioUrl = await uploadDataUrlToR2(
            publicAudioUrl,
            `renders/audio/preview-${Date.now()}.mp3`,
          );
        } catch {
          // Keep data URL fallback.
        }
      }

      const nextAudioMap = {
        ...((prevConfig.previewAudioByLang ?? {}) as Record<string, string>),
        [targetLang]: publicAudioUrl,
      };
      const nextConfig = {
        ...prevConfig,
        language: targetLang,
        previewAudioUrl: publicAudioUrl,
        previewAudioByLang: nextAudioMap,
        generatedAvatarUrl: prevVideoMap[targetLang] ?? null,
      };
      const updated = await updateCharacterAssets(db, {
        characterId,
        workspaceId: body.workspaceId,
        voiceProviderConfig: nextConfig,
      });
      return NextResponse.json({ character: updated }, { status: 200 });
    }

    // action === "heygen_video"
    const activeLang = String(prevConfig.language ?? "en");
    const portraitUrl = refreshR2SignedUrlIfNeeded(char.baseImageUrl);
    const audioUrl = refreshR2SignedUrlIfNeeded(String(prevConfig.previewAudioUrl ?? ""));
    if (!portraitUrl || !/^https?:\/\//i.test(audioUrl) || audioUrl.includes("sceneflow.local")) {
      return NextResponse.json(
        { error: "A valid portrait image and synthesized audio URL are required before HeyGen generation" },
        { status: 400 },
      );
    }

    const heygen = router.getAvatarProvider("premium");
    const rendered = await heygen.renderTalkingHead({
      characterBaseImageUrl: portraitUrl,
      audioUrl,
      targetDurationSec: 5,
    });
    if (!rendered.videoUrl || rendered.videoUrl.includes("sceneflow.local")) {
      return NextResponse.json(
        { error: "HeyGen did not return a playable video URL" },
        { status: 502 },
      );
    }

    const nextVideoMap = {
      ...((prevConfig.generatedAvatarsByLang ?? {}) as Record<string, string>),
      [activeLang]: rendered.videoUrl,
    };
    const nextConfig = {
      ...prevConfig,
      generatedAvatarUrl: rendered.videoUrl,
      generatedAvatarsByLang: nextVideoMap,
    };
    const updated = await updateCharacterAssets(db, {
      characterId,
      workspaceId: body.workspaceId,
      voiceProviderConfig: nextConfig,
    });
    return NextResponse.json({ character: updated }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update character preview" },
      { status: 500 },
    );
  }
}
