import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  commitAbHooksVariants,
  commitProjectRender,
  createProjectWithInitialVariant,
  deleteProjectById,
  getProjectById,
  getWorkspaceById,
  isWorkspaceMember,
  listCharactersByWorkspace,
  listDirectorRulesByWorkspace,
  listProjectsByWorkspace,
  listProjectVariants,
  refundReservedCredits,
  reserveCreditsForJob,
  updateCharacterAssets,
  updateProjectSceneGraph,
  type DrizzleDb,
} from "@sceneflow/db";
import { mergeHeygenAvatarConfig, resolveCachedHeygenAvatarId } from "./library-handlers";
import { compileSceneGraphFromBrief, type DirectorRule } from "@sceneflow/director";
import {
  PlanUpgradeRequiredError,
  resolvePlanExecutionPolicy,
  type AvatarEngine,
  type ProviderRouter,
  type VoiceEngine,
  type WorkspaceByokKeys,
} from "@sceneflow/provider-router";
import type { RepurposeFormat } from "@sceneflow/remotion-templates";
import {
  SceneGraphSchema,
  type AspectRatio,
  type LanguageCode,
} from "@sceneflow/timeline-schema";
import {
  NonRetryablePipelineError,
  runAbHooksSegmentedRender,
  runSegmentedRenderJob,
  type AbHooksCheckpoint,
  type RenderJobCheckpoint,
} from "@sceneflow/workers";
import {
  generateAiBriefScript,
  generateAiBrollImage,
  resolvePixabayStockClip,
  type AiShotPlan,
} from "./ai-brief-service";
import { getRuntimeDb } from "./db-runtime";
import { checkRateLimit } from "./rate-limit";
import { repurposeProjectWithSaga, type RepurposeRenderer } from "./repurpose-service";
import { STARTER_VOICES } from "./starter-voices";
import { getStorageCleaner, refreshR2SignedUrlIfNeeded, type StorageCleaner } from "./storage";
import { isValidHttpUrl, isValidUuid } from "./validation";

interface ProjectDeps {
  db?: DrizzleDb;
  router?: ProviderRouter;
  storageCleaner?: StorageCleaner;
  repurposeRenderer?: RepurposeRenderer;
  abHooksCheckpoint?: AbHooksCheckpoint;
  renderCheckpoint?: RenderJobCheckpoint;
  retryBackoffMs?: number;
}

const projectCreateIdempotencyCache = new Map<
  string,
  { status: "in_flight" } | { status: "done"; payload: Record<string, unknown> }
>();

const renderIdempotencyCache = new Map<
  string,
  { status: "in_flight" } | { status: "done"; payload: Record<string, unknown> }
>();

const abHooksIdempotencyCache = new Map<
  string,
  { status: "in_flight" } | { status: "done"; payload: Record<string, unknown> }
>();

export function resetAbHooksIdempotencyForTests(): void {
  abHooksIdempotencyCache.clear();
  projectCreateIdempotencyCache.clear();
  renderIdempotencyCache.clear();
}

function mapAspectRatioToVariantFormat(
  ratio: AspectRatio,
): "9:16" | "16:9" | "carousel_4_5" {
  if (ratio === "4:5" || ratio === "1:1") return "carousel_4_5";
  return ratio;
}

export async function handleListProjects(req: Request, deps: ProjectDeps = {}) {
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

    const projects = await listProjectsByWorkspace(db, workspaceId);
    return NextResponse.json({ projects }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list projects" },
      { status: 500 },
    );
  }
}

export async function handleCreateProject(req: Request, deps: ProjectDeps = {}) {
  let idempotencyCacheKey: string | null = null;
  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      idempotencyKey?: string;
      title?: string;
      appId?: string;
      voiceId?: string;
      useAiScript?: boolean;
      generateAbHooks?: boolean;
      briefText?: string;
      sourceUrl?: string;
      characterId?: string;
      language?: LanguageCode;
      aspectRatio?: AspectRatio;
      backgroundVideoUrl?: string;
      templateVideoUrls?: string[];
      durationMode?: "auto" | "manual";
      targetDurationSec?: number;
      introDurationSec?: number;
      endBehavior?: "stop_on_speech_end" | "hold_until_target" | "cut_at_sec";
      cutAtSec?: number;
      sceneGraph?: unknown;
    };

    const userId = body.userId ?? req.headers.get("x-user-id");
    if (!body.workspaceId || !userId || !body.title?.trim() || !isValidUuid(body.workspaceId)) {
      return NextResponse.json(
        { error: "Valid workspaceId, userId, and title are required" },
        { status: 400 },
      );
    }

    const rl = checkRateLimit(`projects-create:${body.workspaceId}`, 20, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many project creation requests" }, { status: 429 });
    }

    const idempotencyKey = body.idempotencyKey ?? req.headers.get("x-idempotency-key");
    if (idempotencyKey) {
      idempotencyCacheKey = `${body.workspaceId}:${idempotencyKey}`;
      const existing = projectCreateIdempotencyCache.get(idempotencyCacheKey);
      if (existing?.status === "in_flight") {
        return NextResponse.json({ error: "Project creation already in progress" }, { status: 409 });
      }
      if (existing?.status === "done") {
        return NextResponse.json(existing.payload, { status: 201 });
      }
      projectCreateIdempotencyCache.set(idempotencyCacheKey, { status: "in_flight" });
    }

    const trimmedSourceUrl = body.sourceUrl?.trim();
    if (trimmedSourceUrl && !isValidHttpUrl(trimmedSourceUrl)) {
      return NextResponse.json(
        { error: "sourceUrl must be a valid http(s) URL" },
        { status: 400 },
      );
    }

    const trimmedBgVideoUrl = body.backgroundVideoUrl?.trim();
    if (trimmedBgVideoUrl && !isValidHttpUrl(trimmedBgVideoUrl)) {
      return NextResponse.json(
        { error: "backgroundVideoUrl must be a valid http(s) URL" },
        { status: 400 },
      );
    }

    const validTemplateUrls = Array.isArray(body.templateVideoUrls)
      ? body.templateVideoUrls
          .map((u) => (typeof u === "string" ? u.trim() : ""))
          .filter((u) => isValidHttpUrl(u))
          .slice(0, 10)
      : [];

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const workspace = await getWorkspaceById(db, body.workspaceId);
    if (!workspace) {
      return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
    }

    const projectId = randomUUID();
    const rules = await listDirectorRulesByWorkspace(db, body.workspaceId);
    const activeRules: DirectorRule[] = rules.map((r) => ({
      id: r.id,
      ruleText: r.ruleText,
      source: r.source,
      isActive: r.isActive,
    }));

    const brandKit = (workspace.brandKitJson ?? {}) as { fontFamily?: string; primaryColor?: string };
    const brandTone = brandKit.fontFamily
      ? `${brandKit.fontFamily} (${brandKit.primaryColor ?? "#6366f1"})`
      : "modern, high-retention";

    let compiledSceneGraph;
    let systemPrompt = "";

    let finalProjectTitle = body.title.trim();
    if (body.sceneGraph !== undefined) {
      const parsed = SceneGraphSchema.safeParse(body.sceneGraph);
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Invalid SceneGraph payload", details: parsed.error.flatten() },
          { status: 400 },
        );
      }
      compiledSceneGraph = parsed.data;
    } else {
      if (!body.briefText?.trim() && !body.sourceUrl?.trim()) {
        return NextResponse.json(
          { error: "Either briefText or sourceUrl is required" },
          { status: 400 },
        );
      }
      const effectiveCharacterId = body.characterId?.trim() || "voiceover-default";
      const starterVoice = STARTER_VOICES.find((v) => v.id === body.voiceId);
      const effectiveLanguage = (starterVoice?.language ?? body.language ?? "en") as LanguageCode;

      let effectiveBrief = body.briefText ?? "";
      let autoBgVideoUrl = trimmedBgVideoUrl;
      let plannedShots: AiShotPlan[] | undefined;

      if (body.useAiScript) {
        const aiResult = await generateAiBriefScript({
          briefText: effectiveBrief,
          sourceUrl: trimmedSourceUrl || undefined,
          appId: body.appId?.trim(),
          language: starterVoice?.language ?? "en",
          generateAbHooks: body.generateAbHooks,
          targetDurationSec: body.targetDurationSec,
        });
        effectiveBrief = `${aiResult.introText} ${aiResult.bodyText}`;
        if (aiResult.mode === "ai" && aiResult.title) {
          finalProjectTitle = aiResult.title;
        }
        plannedShots = aiResult.shots;
        if (!autoBgVideoUrl) {
          autoBgVideoUrl = await resolvePixabayStockClip(aiResult.stockQuery);
        }
      }

      const compiled = compileSceneGraphFromBrief({
        projectId,
        characterId: effectiveCharacterId,
        briefText: effectiveBrief,
        sourceUrl: trimmedSourceUrl || undefined,
        language: effectiveLanguage,
        aspectRatio: body.aspectRatio ?? "9:16",
        playbook: workspace.playbookType,
        brandTone,
        activeRules,
      });

      let segments = compiled.sceneGraph.segments;
      if (plannedShots && plannedShots.length >= 2) {
        let cursorMs = 0;
        const shotMediaUrls = await Promise.all(
          plannedShots.map(async (shot, idx) => {
            if (validTemplateUrls.length > 0) {
              return validTemplateUrls[idx % validTemplateUrls.length];
            }
            if (shot.kind !== "broll_ai_image") {
              return idx === 0 && autoBgVideoUrl ? autoBgVideoUrl : undefined;
            }
            if (autoBgVideoUrl) return autoBgVideoUrl;
            const aiImg = await generateAiBrollImage(
              shot.visualPrompt || shot.spokenText,
              { aspectRatio: (body.aspectRatio === "16:9" ? "16:9" : "9:16") },
            );
            if (aiImg) return aiImg;
            return resolvePixabayStockClip(shot.visualPrompt || shot.spokenText);
          }),
        );

        // Ensure at least 1 segment per selected template when user picked multiple templates
        const effectiveShots = [...plannedShots];
        while (validTemplateUrls.length > effectiveShots.length) {
          const extraIdx = effectiveShots.length;
          effectiveShots.push({
            kind: "broll_ai_image",
            spokenText: plannedShots[extraIdx % plannedShots.length].spokenText,
            visualPrompt: plannedShots[extraIdx % plannedShots.length].visualPrompt,
          });
          shotMediaUrls.push(validTemplateUrls[extraIdx % validTemplateUrls.length]);
        }

        const requestedSecMatch = body.briefText?.match(/(\d{2,3})\s*(?:secondes?|sec|s)\b/i);
        const requestedTotalMs = requestedSecMatch
          ? Math.min(180_000, Math.max(10_000, Number(requestedSecMatch[1]) * 1000))
          : 0;
        const minPerShotMs =
          requestedTotalMs > 0
            ? Math.max(3500, Math.round(requestedTotalMs / effectiveShots.length))
            : 4000;

        segments = effectiveShots.map((shot, idx) => {
          const wordCount = Math.max(4, shot.spokenText.split(/\s+/).filter(Boolean).length);
          const durationMs = Math.max(minPerShotMs, Math.round((wordCount / 2.6) * 1000));
          const startMs = cursorMs;
          const endMs = startMs + durationMs;
          cursorMs = endMs;
          const isBroll = shot.kind === "broll_ai_image";
          const mediaUrl = shotMediaUrls[idx];
          return {
            id: `seg-${idx + 1}`,
            role: idx === 0 ? ("intro" as const) : ("body" as const),
            startMs,
            endMs,
            scriptText: shot.spokenText,
            spokenText: shot.spokenText,
            emotionTag: idx === 0 ? ("curious" as const) : ("confident" as const),
            skipLipSyncOnFullBroll: isBroll,
            brollMediaUrl: mediaUrl,
            avatarOverlay: isBroll
              ? { enabled: false, shape: "circle" as const, position: "bottom-right" as const, size: "M" as const }
              : undefined,
            backgroundAudioMode: "duck_20db" as const,
            backgroundFit: "cover" as const,
            startOffsetSec: 0,
            words: [],
            citations: [],
          };
        });
      }

      compiledSceneGraph = {
        ...compiled.sceneGraph,
        segments,
        appId: body.appId?.trim() || undefined,
        voiceId: body.voiceId?.trim() || undefined,
        durationMode: body.durationMode ?? "auto",
        targetDurationSec: body.targetDurationSec,
        introDurationSec: body.introDurationSec,
        endBehavior: body.endBehavior ?? "stop_on_speech_end",
        cutAtSec: body.cutAtSec,
      };
      const totalDurationMs =
        compiledSceneGraph.segments[compiledSceneGraph.segments.length - 1]?.endMs ?? 15_000;
      const effectiveBgVideoUrl = autoBgVideoUrl ?? validTemplateUrls[0];

      if (validTemplateUrls.length > 0) {
        const sliceMs = Math.max(2000, Math.floor(totalDurationMs / validTemplateUrls.length));
        compiledSceneGraph = {
          ...compiledSceneGraph,
          brollTracks: validTemplateUrls.map((url, idx) => ({
            id: `tpl-clip-${idx + 1}`,
            url,
            title: `Template ${idx + 1}`,
            source: "pexels" as const,
            mediaType: "video" as const,
            startMs: idx * sliceMs,
            endMs:
              idx === validTemplateUrls.length - 1
                ? Math.max((idx + 1) * sliceMs, totalDurationMs)
                : (idx + 1) * sliceMs,
            fit: "contain" as const,
            audioMode: "mute" as const,
            showAvatarMedallion: true,
            startOffsetSec: 0,
          })),
        };
      }

      if (effectiveBgVideoUrl && (!plannedShots || plannedShots.length < 2)) {
        compiledSceneGraph = {
          ...compiledSceneGraph,
          segments: compiledSceneGraph.segments.map((seg) => ({
            ...seg,
            brollMediaUrl: effectiveBgVideoUrl,
            avatarOverlay: {
              enabled: true,
              shape: "circle" as const,
              position: "bottom-right" as const,
              size: "M" as const,
            },
            backgroundAudioMode: "duck_20db" as const,
            backgroundFit: "contain" as const,
            startOffsetSec: 0,
          })),
        };
      }
      systemPrompt = compiled.systemPrompt;
    }

    const { project, variant } = await createProjectWithInitialVariant(db, {
      id: projectId,
      workspaceId: body.workspaceId,
      title: finalProjectTitle,
      sceneGraphJson: compiledSceneGraph as unknown as Record<string, unknown>,
      format: mapAspectRatioToVariantFormat(compiledSceneGraph.aspectRatio),
    });

    const responsePayload = { project, variant, sceneGraph: compiledSceneGraph, systemPrompt };
    if (idempotencyCacheKey) {
      projectCreateIdempotencyCache.set(idempotencyCacheKey, { status: "done", payload: responsePayload });
    }

    return NextResponse.json(responsePayload, { status: 201 });
  } catch (err) {
    if (idempotencyCacheKey) projectCreateIdempotencyCache.delete(idempotencyCacheKey);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create project" },
      { status: 400 },
    );
  }
}

export async function handleGetProject(req: Request, projectId: string, deps: ProjectDeps = {}) {
  try {
    const url = new URL(req.url);
    const workspaceId = url.searchParams.get("workspaceId");
    const userId = url.searchParams.get("userId") ?? req.headers.get("x-user-id");

    if (!isValidUuid(projectId) || !workspaceId || !userId || !isValidUuid(workspaceId)) {
      return NextResponse.json(
        { error: "Valid projectId, workspaceId, and userId are required" },
        { status: 400 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const project = await getProjectById(db, projectId);
    if (!project || project.workspaceId !== workspaceId) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const variants = await listProjectVariants(db, projectId);
    return NextResponse.json({ project, variants }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch project" },
      { status: 500 },
    );
  }
}

export async function handleUpdateProject(req: Request, projectId: string, deps: ProjectDeps = {}) {
  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      sceneGraph?: unknown;
    };
    const userId = body.userId ?? req.headers.get("x-user-id");

    if (!isValidUuid(projectId) || !body.workspaceId || !userId || !isValidUuid(body.workspaceId)) {
      return NextResponse.json(
        { error: "Valid projectId, workspaceId, and userId are required" },
        { status: 400 },
      );
    }

    const parsed = SceneGraphSchema.safeParse(body.sceneGraph);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid SceneGraph payload", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const existing = await getProjectById(db, projectId);
    if (!existing || existing.workspaceId !== body.workspaceId) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const updated = await updateProjectSceneGraph(
      db,
      projectId,
      parsed.data as unknown as Record<string, unknown>,
    );
    return NextResponse.json({ project: updated, sceneGraph: parsed.data }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update project" },
      { status: 400 },
    );
  }
}

export async function handleRenderProject(req: Request, projectId: string, deps: ProjectDeps = {}) {
  let idempotencyCacheKey: string | null = null;
  let reservedWorkspaceId: string | null = null;
  let creditCost = 1;

  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      idempotencyKey?: string;
      voiceEngine?: VoiceEngine;
      avatarEngine?: AvatarEngine;
      sceneGraph?: unknown;
    };
    const userId = body.userId ?? req.headers.get("x-user-id");

    if (!isValidUuid(projectId) || !body.workspaceId || !userId || !isValidUuid(body.workspaceId)) {
      return NextResponse.json(
        { error: "Valid projectId, workspaceId, and userId are required" },
        { status: 400 },
      );
    }

    const rl = checkRateLimit(`render:${body.workspaceId}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many render requests" }, { status: 429 });
    }

    const idempotencyKey = body.idempotencyKey ?? req.headers.get("x-idempotency-key");
    if (idempotencyKey) {
      idempotencyCacheKey = `${projectId}:${idempotencyKey}`;
      const existing = renderIdempotencyCache.get(idempotencyCacheKey);
      if (existing?.status === "in_flight") {
        return NextResponse.json({ error: "Render already in progress" }, { status: 409 });
      }
      if (existing?.status === "done") {
        return NextResponse.json(existing.payload, { status: 200 });
      }
      renderIdempotencyCache.set(idempotencyCacheKey, { status: "in_flight" });
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      if (idempotencyCacheKey) renderIdempotencyCache.delete(idempotencyCacheKey);
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const workspace = await getWorkspaceById(db, body.workspaceId);
    if (!workspace) {
      if (idempotencyCacheKey) renderIdempotencyCache.delete(idempotencyCacheKey);
      return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
    }

    let policy;
    try {
      policy = resolvePlanExecutionPolicy({
        planTier: workspace.planTier,
        requestedVoiceEngine: body.voiceEngine,
        requestedAvatarEngine: body.avatarEngine,
        byokKeys: workspace.byokKeysJson as WorkspaceByokKeys,
      });
    } catch (planErr) {
      if (idempotencyCacheKey) renderIdempotencyCache.delete(idempotencyCacheKey);
      if (planErr instanceof PlanUpgradeRequiredError) {
        return NextResponse.json({ error: planErr.message }, { status: 403 });
      }
      throw planErr;
    }
    creditCost = policy.creditMultiplier;

    const project = await getProjectById(db, projectId);
    if (!project || project.workspaceId !== body.workspaceId) {
      if (idempotencyCacheKey) renderIdempotencyCache.delete(idempotencyCacheKey);
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const rawGraph = body.sceneGraph ?? project.sceneGraphJson;
    const parsed = SceneGraphSchema.safeParse(rawGraph);
    if (!parsed.success) {
      if (idempotencyCacheKey) renderIdempotencyCache.delete(idempotencyCacheKey);
      return NextResponse.json(
        { error: "Invalid SceneGraph on project", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const debitedWorkspace = await reserveCreditsForJob(db, {
      workspaceId: body.workspaceId,
      creditCost,
      reason: `render_reserve:${projectId}`,
    });
    reservedWorkspaceId = body.workspaceId;

    const checkpoint: RenderJobCheckpoint = deps.renderCheckpoint ?? {
      completedSegments: {},
      generatedUrls: [],
    };

    const workspaceChars = await listCharactersByWorkspace(db, body.workspaceId);
    const matchedChar =
      (parsed.data.characterId
        ? workspaceChars.find((c) => c.id === parsed.data.characterId)
        : undefined) ?? workspaceChars.find((c) => !c.baseImageUrl.includes("sceneflow.local")) ?? workspaceChars[0];
    const matchedPortraitUrl = matchedChar ? refreshR2SignedUrlIfNeeded(matchedChar.baseImageUrl) : undefined;
    const cachedExternalAvatarId = matchedChar
      ? resolveCachedHeygenAvatarId(matchedChar.voiceProviderConfig, matchedPortraitUrl)
      : undefined;

    let renderResult;
    try {
      renderResult = await runSegmentedRenderJob({
        sceneGraph: parsed.data,
        tier: policy.avatarTier,
        router: deps.router,
        characterBaseImageUrl: matchedPortraitUrl,
        pulidEmbeddingRef: matchedChar?.pulidEmbeddingRef ?? undefined,
        externalAvatarId: cachedExternalAvatarId,
        onExternalAvatarCreated:
          matchedChar && matchedPortraitUrl
            ? async (newAvatarId) => {
                await updateCharacterAssets(db, {
                  characterId: matchedChar.id,
                  workspaceId: body.workspaceId!,
                  voiceProviderConfig: mergeHeygenAvatarConfig(
                    matchedChar.voiceProviderConfig,
                    matchedPortraitUrl,
                    newAvatarId,
                  ),
                });
              }
            : undefined,
        checkpoint,
        retryBackoffMs: deps.retryBackoffMs ?? 0,
      });
    } catch (renderErr) {
      const cleaner = deps.storageCleaner ?? getStorageCleaner();
      for (const url of checkpoint.generatedUrls) {
        await cleaner.deleteObject(url);
      }
      await refundReservedCredits(db, {
        workspaceId: body.workspaceId,
        creditCost,
        reason: `render_refund:${projectId}`,
      });
      reservedWorkspaceId = null;
      if (idempotencyCacheKey) renderIdempotencyCache.delete(idempotencyCacheKey);

      const errMsg = renderErr instanceof Error ? renderErr.message : "Render failed";
      const errStatus = renderErr instanceof NonRetryablePipelineError ? 400 : 502;
      return NextResponse.json({ error: errMsg, refunded: true }, { status: errStatus });
    }

    const recorded = await commitProjectRender(db, {
      projectId,
      renderUrl: renderResult.renderUrl,
      sceneGraphJson: renderResult.updatedSceneGraph as unknown as Record<string, unknown>,
    });

    const responsePayload = {
      project: recorded.project,
      variant: recorded.variant,
      renderUrl: renderResult.renderUrl,
      avatarCallsMade: renderResult.avatarCallsMade,
      lipSyncSkippedCount: renderResult.lipSyncSkippedCount,
      creditBalance: debitedWorkspace.creditBalance,
      durationWarnings: renderResult.durationWarnings,
      sceneGraph: renderResult.updatedSceneGraph,
    };

    if (idempotencyCacheKey) {
      renderIdempotencyCache.set(idempotencyCacheKey, { status: "done", payload: responsePayload });
    }

    return NextResponse.json(responsePayload, { status: 200 });
  } catch (err) {
    if (reservedWorkspaceId) {
      const db = deps.db ?? (await getRuntimeDb());
      await refundReservedCredits(db, {
        workspaceId: reservedWorkspaceId,
        creditCost,
        reason: `render_refund:${projectId}`,
      });
    }
    if (idempotencyCacheKey) renderIdempotencyCache.delete(idempotencyCacheKey);
    const message = err instanceof Error ? err.message : "Render failed";
    const status = message === "Insufficient credits" ? 402 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function handleCreateAbHooks(req: Request, projectId: string, deps: ProjectDeps = {}) {
  let idempotencyCacheKey: string | null = null;
  let reservedWorkspaceId: string | null = null;
  const segmentedCreditCost = 1;

  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      idempotencyKey?: string;
      hooks?: Array<{ label: "A" | "B" | "C"; hookText: string }>;
    };
    const userId = body.userId ?? req.headers.get("x-user-id");

    if (!isValidUuid(projectId) || !body.workspaceId || !userId || !isValidUuid(body.workspaceId)) {
      return NextResponse.json(
        { error: "Valid projectId, workspaceId, and userId are required" },
        { status: 400 },
      );
    }

    const rl = checkRateLimit(`ab-hooks:${body.workspaceId}`, 5, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many A/B hook requests" }, { status: 429 });
    }

    const idempotencyKey = body.idempotencyKey ?? req.headers.get("x-idempotency-key");
    if (idempotencyKey) {
      idempotencyCacheKey = `${projectId}:${idempotencyKey}`;
      const existing = abHooksIdempotencyCache.get(idempotencyCacheKey);
      if (existing?.status === "in_flight") {
        return NextResponse.json({ error: "A/B hook generation already in progress" }, { status: 409 });
      }
      if (existing?.status === "done") {
        return NextResponse.json(existing.payload, { status: 201 });
      }
      abHooksIdempotencyCache.set(idempotencyCacheKey, { status: "in_flight" });
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      if (idempotencyCacheKey) abHooksIdempotencyCache.delete(idempotencyCacheKey);
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const project = await getProjectById(db, projectId);
    if (!project || project.workspaceId !== body.workspaceId) {
      if (idempotencyCacheKey) abHooksIdempotencyCache.delete(idempotencyCacheKey);
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const parsed = SceneGraphSchema.safeParse(project.sceneGraphJson);
    if (!parsed.success) {
      if (idempotencyCacheKey) abHooksIdempotencyCache.delete(idempotencyCacheKey);
      return NextResponse.json(
        { error: "Invalid SceneGraph on project", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const baseIntro = parsed.data.segments.find((s) => s.role === "intro")?.scriptText ?? project.title;
    const hooks =
      body.hooks && body.hooks.length === 3 && body.hooks.every((h) => h.hookText.trim().length > 0)
        ? body.hooks
        : [
            { label: "A" as const, hookText: baseIntro },
            { label: "B" as const, hookText: `Stop scrolling: ${baseIntro}` },
            { label: "C" as const, hookText: `3-second secret: ${baseIntro}` },
          ];

    // Atomic credit reservation BEFORE calling external GPU APIs (prevents concurrent overspend)
    const debitedWorkspace = await reserveCreditsForJob(db, {
      workspaceId: body.workspaceId,
      creditCost: segmentedCreditCost,
      reason: `ab_hooks_reserve:${projectId}`,
    });
    reservedWorkspaceId = body.workspaceId;

    const existingVariants = await listProjectVariants(db, projectId);
    const bodyAlreadyRendered =
      existingVariants.some((v) => Boolean(v.renderUrl)) ||
      parsed.data.segments.some((s) => s.role === "body" && Boolean(s.avatarVideoUrl));

    const checkpoint: AbHooksCheckpoint = deps.abHooksCheckpoint ?? {
      completedHooks: {},
      generatedUrls: [],
    };

    const abChars = await listCharactersByWorkspace(db, body.workspaceId);
    const abChar =
      (parsed.data.characterId
        ? abChars.find((c) => c.id === parsed.data.characterId)
        : undefined) ?? abChars.find((c) => !c.baseImageUrl.includes("sceneflow.local")) ?? abChars[0];
    const abPortraitUrl = abChar ? refreshR2SignedUrlIfNeeded(abChar.baseImageUrl) : undefined;
    const abCachedExternalAvatarId = abChar
      ? resolveCachedHeygenAvatarId(abChar.voiceProviderConfig, abPortraitUrl)
      : undefined;

    let rendered;
    try {
      rendered = await runAbHooksSegmentedRender({
        sceneGraph: parsed.data,
        hooks,
        bodyAlreadyRendered,
        router: deps.router,
        characterBaseImageUrl: abPortraitUrl,
        pulidEmbeddingRef: abChar?.pulidEmbeddingRef ?? undefined,
        externalAvatarId: abCachedExternalAvatarId,
        onExternalAvatarCreated:
          abChar && abPortraitUrl
            ? async (newAvatarId) => {
                await updateCharacterAssets(db, {
                  characterId: abChar.id,
                  workspaceId: body.workspaceId!,
                  voiceProviderConfig: mergeHeygenAvatarConfig(
                    abChar.voiceProviderConfig,
                    abPortraitUrl,
                    newAvatarId,
                  ),
                });
              }
            : undefined,
        checkpoint,
        retryBackoffMs: deps.retryBackoffMs ?? 0,
      });
    } catch (renderErr) {
      // Compensation: clean partial R2 files and refund reserved credit
      const cleaner = deps.storageCleaner ?? getStorageCleaner();
      for (const url of checkpoint.generatedUrls) {
        await cleaner.deleteObject(url);
      }
      await refundReservedCredits(db, {
        workspaceId: body.workspaceId,
        creditCost: segmentedCreditCost,
        reason: `ab_hooks_refund:${projectId}`,
      });
      reservedWorkspaceId = null;
      if (idempotencyCacheKey) abHooksIdempotencyCache.delete(idempotencyCacheKey);

      const errMsg = renderErr instanceof Error ? renderErr.message : "GPU render failed";
      const errStatus = renderErr instanceof NonRetryablePipelineError ? 400 : 502;
      return NextResponse.json({ error: errMsg, refunded: true }, { status: errStatus });
    }

    const format = mapAspectRatioToVariantFormat(parsed.data.aspectRatio);
    const variants = await commitAbHooksVariants(db, {
      projectId,
      format,
      variants: rendered.variants.map((v) => ({
        label: v.label,
        renderUrl: v.concatenatedRenderUrl,
      })),
    });

    const responsePayload = {
      variants,
      renderedHooks: rendered.variants,
      introGpuCallsMade: rendered.introGpuCallsMade,
      bodyGpuCallsMade: rendered.bodyGpuCallsMade,
      creditBalance: debitedWorkspace.creditBalance,
    };

    if (idempotencyCacheKey) {
      abHooksIdempotencyCache.set(idempotencyCacheKey, { status: "done", payload: responsePayload });
    }

    return NextResponse.json(responsePayload, { status: 201 });
  } catch (err) {
    if (reservedWorkspaceId) {
      const db = deps.db ?? (await getRuntimeDb());
      await refundReservedCredits(db, {
        workspaceId: reservedWorkspaceId,
        creditCost: segmentedCreditCost,
        reason: `ab_hooks_refund:${projectId}`,
      });
    }
    if (idempotencyCacheKey) abHooksIdempotencyCache.delete(idempotencyCacheKey);
    const message = err instanceof Error ? err.message : "Failed to generate A/B hooks";
    const status = message === "Insufficient credits" ? 402 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

const VALID_REPURPOSE_FORMATS = new Set<RepurposeFormat>([
  "16:9",
  "carousel_4_5",
  "thumbnail_16_9",
]);

export async function handleRepurposeProject(
  req: Request,
  projectId: string,
  deps: ProjectDeps = {},
) {
  const ip = req.headers.get("x-forwarded-for") ?? "local";
  const rl = checkRateLimit(`repurpose:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      formats?: RepurposeFormat[];
      idempotencyKey?: string;
      completedCheckpointFormats?: RepurposeFormat[];
    };
    const userId = body.userId ?? req.headers.get("x-user-id");

    if (!isValidUuid(projectId) || !body.workspaceId || !userId || !isValidUuid(body.workspaceId)) {
      return NextResponse.json(
        { error: "Valid projectId, workspaceId, and userId are required" },
        { status: 400 },
      );
    }

    const formats = body.formats ?? ["16:9", "carousel_4_5", "thumbnail_16_9"];
    if (
      !Array.isArray(formats) ||
      formats.length === 0 ||
      formats.length > 3 ||
      formats.some((f) => !VALID_REPURPOSE_FORMATS.has(f))
    ) {
      return NextResponse.json(
        { error: "formats must contain 1 to 3 valid formats (16:9, carousel_4_5, thumbnail_16_9)" },
        { status: 400 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const project = await getProjectById(db, projectId);
    if (!project || project.workspaceId !== body.workspaceId) {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }

    const parsed = SceneGraphSchema.safeParse(project.sceneGraphJson);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid SceneGraph on project", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const result = await repurposeProjectWithSaga(
      db,
      {
        workspaceId: body.workspaceId,
        projectId,
        sceneGraph: parsed.data,
        formats,
        idempotencyKey: body.idempotencyKey,
        completedCheckpointFormats: body.completedCheckpointFormats
          ? new Set(body.completedCheckpointFormats)
          : undefined,
      },
      {
        renderer: deps.repurposeRenderer,
        storageCleaner: deps.storageCleaner,
      },
    );

    const workspace = await getWorkspaceById(db, body.workspaceId);
    return NextResponse.json(
      { ...result, creditBalance: workspace?.creditBalance ?? 0 },
      { status: result.deduplicated ? 200 : 201 },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Repurpose failed";
    const status = message === "Insufficient credits" ? 402 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

export async function handleDeleteProject(
  req: Request,
  projectId: string,
  deps: ProjectDeps = {},
) {
  try {
    const url = new URL(req.url);
    const workspaceId = url.searchParams.get("workspaceId");
    const userId = url.searchParams.get("userId") ?? req.headers.get("x-user-id");

    if (!workspaceId || !userId || !isValidUuid(workspaceId) || !isValidUuid(projectId)) {
      return NextResponse.json(
        { error: "Valid workspaceId, userId, and projectId are required" },
        { status: 400 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const deleted = await deleteProjectById(db, workspaceId, projectId);
    return NextResponse.json({ deleted }, { status: 200 });
  } catch (err) {
    console.error("[projects/delete] DELETE error:", err);
    return NextResponse.json({ error: "Failed to delete project" }, { status: 500 });
  }
}
