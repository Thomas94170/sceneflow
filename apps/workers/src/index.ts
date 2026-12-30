import {
  composeModalVideo,
  concatModalVideos,
  createDefaultProviderRouter,
  type ComposeVideoPayload,
  type ProviderRouter,
  type ProviderTier,
} from "@sceneflow/provider-router";
import {
  resolveSegmentDurationMs,
  type SceneGraph,
  type SceneSegment,
} from "@sceneflow/timeline-schema";

type WordTimestamp = SceneSegment["words"][number];

export const MAX_RENDER_SEGMENTS = 30;

export function isImageMediaUrl(url?: string | null): boolean {
  if (!url) return false;
  if (url.startsWith("data:image/")) return true;
  return /\.(png|jpe?g|webp|gif)(\?.*)?$/i.test(url);
}

export function buildKenBurnsFilter(
  aspectRatio: "9:16" | "16:9" | "4:5",
  durationSec: number,
  fps = 30,
): string {
  const frames = Math.max(30, Math.round(durationSec * fps));
  const size =
    aspectRatio === "16:9" ? "1920x1080" : aspectRatio === "4:5" ? "1080x1350" : "1080x1920";
  return `scale=2400:-1,zoompan=z='min(zoom+0.0012,1.18)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${size}:fps=${fps}`;
}

export interface RenderSegmentCheckpointEntry {
  segment: SceneSegment;
  avatarCallsMade: number;
  lipSyncSkippedCount: number;
  pipMedallionCount: number;
}

export interface RenderJobCheckpoint {
  completedSegments: Record<string, RenderSegmentCheckpointEntry>;
  generatedUrls: string[];
}

export interface RunSegmentedRenderInput {
  sceneGraph: SceneGraph;
  characterBaseImageUrl?: string;
  pulidEmbeddingRef?: string | null;
  externalAvatarId?: string;
  onExternalAvatarCreated?: (avatarId: string) => Promise<void> | void;
  tier?: ProviderTier;
  router?: ProviderRouter;
  checkpoint?: RenderJobCheckpoint;
  maxAttemptsPerStep?: number;
  retryBackoffMs?: number;
  uploadToR2?: (key: string) => Promise<string>;
  composeVideo?: (payload: ComposeVideoPayload) => Promise<{ videoUrl: string } | null>;
}

export interface RunSegmentedRenderResult {
  status: "completed";
  projectId: string;
  renderUrl: string;
  avatarCallsMade: number;
  lipSyncSkippedCount: number;
  pipMedallionCount: number;
  durationWarnings: string[];
  updatedSceneGraph: SceneGraph;
  checkpoint: RenderJobCheckpoint;
}

export function alignWordsToTimeline(
  scriptText: string,
  startMs: number,
  endMs: number,
): WordTimestamp[] {
  const words = scriptText.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const totalMs = Math.max(100, endMs - startMs);
  const step = Math.floor(totalMs / words.length);
  return words.map((word, idx) => {
    const wStart = startMs + idx * step;
    const wEnd = idx === words.length - 1 ? endMs : wStart + Math.max(50, step);
    return { word, startMs: wStart, endMs: wEnd };
  });
}

export async function runSegmentedRenderJob(
  input: RunSegmentedRenderInput,
): Promise<RunSegmentedRenderResult> {
  if (input.sceneGraph.segments.length === 0 || input.sceneGraph.segments.length > MAX_RENDER_SEGMENTS) {
    throw new NonRetryablePipelineError(`Segment count must be between 1 and ${MAX_RENDER_SEGMENTS}`);
  }

  const router = input.router ?? createDefaultProviderRouter();
  const tier = input.tier ?? "open_source";
  const voiceProvider = router.getVoiceProvider(tier);
  const avatarProvider = router.getAvatarProvider(tier);
  let activeExternalAvatarId = input.externalAvatarId?.trim() || undefined;
  const retryOpts = {
    maxAttempts: input.maxAttemptsPerStep ?? 3,
    backoffMs: input.retryBackoffMs ?? 0,
  };
  const checkpoint: RenderJobCheckpoint = input.checkpoint ?? {
    completedSegments: {},
    generatedUrls: [],
  };

  let avatarCallsMade = 0;
  let lipSyncSkippedCount = 0;
  let pipMedallionCount = 0;
  let runningStartMs = 0;
  const durationWarnings: string[] = [];
  const updatedSegments: SceneSegment[] = [];

  for (const segment of input.sceneGraph.segments) {
    const cached = checkpoint.completedSegments[segment.id];
    if (cached) {
      // Resume from checkpoint: skip already-completed external TTS/GPU calls
      updatedSegments.push(cached.segment);
      runningStartMs = Math.max(runningStartMs, cached.segment.endMs);
      lipSyncSkippedCount += cached.lipSyncSkippedCount;
      pipMedallionCount += cached.pipMedallionCount;
      continue;
    }

    const useOriginalBrollAudio =
      Boolean(segment.brollMediaUrl) && segment.backgroundAudioMode === "original_only";

    const shouldSkipLipSync =
      input.sceneGraph.characterId === "voiceover-default" ||
      segment.skipLipSyncOnFullBroll ||
      segment.avatarOverlay?.enabled === false ||
      useOriginalBrollAudio;

    const voice = useOriginalBrollAudio
      ? { audioUrl: segment.audioUrl ?? "", durationMs: segment.endMs - segment.startMs }
      : await withBoundedRetry(
          () =>
            voiceProvider.synthesize({
              text: segment.scriptText,
              language: input.sceneGraph.language,
            }),
          retryOpts,
        );

    if (voice.audioUrl) checkpoint.generatedUrls.push(voice.audioUrl);

    const resolved = resolveSegmentDurationMs({
      role: segment.role,
      startMs: runningStartMs,
      currentDurationMs: Math.max(1000, segment.endMs - segment.startMs),
      speechDurationMs: voice.durationMs,
      durationMode: input.sceneGraph.durationMode,
      introDurationSec: input.sceneGraph.introDurationSec,
      targetDurationSec: input.sceneGraph.targetDurationSec,
      endBehavior: input.sceneGraph.endBehavior,
      cutAtSec: input.sceneGraph.cutAtSec,
    });
    if (resolved.warning) {
      durationWarnings.push(resolved.warning);
    }
    const segStartMs = runningStartMs;
    const segEndMs = segStartMs + resolved.durationMs;
    runningStartMs = segEndMs;

    let segAvatarCalls = 0;
    let segSkipped = 0;
    let segPip = 0;
    let avatarVideoUrl = segment.avatarVideoUrl;

    if (shouldSkipLipSync) {
      lipSyncSkippedCount += 1;
      segSkipped = 1;
    } else {
      const avatar = await withBoundedRetry(
        () =>
          avatarProvider.renderTalkingHead({
            characterBaseImageUrl:
              input.characterBaseImageUrl ?? "https://r2.sceneflow.local/characters/default.png",
            pulidEmbeddingRef: input.pulidEmbeddingRef ?? undefined,
            audioUrl: voice.audioUrl,
            targetDurationSec: resolved.durationMs / 1000,
            ...(activeExternalAvatarId ? { externalAvatarId: activeExternalAvatarId } : {}),
            onExternalAvatarCreated: async (id) => {
              activeExternalAvatarId = id;
              await input.onExternalAvatarCreated?.(id);
            },
          }),
        retryOpts,
      );
      if (avatar.externalAvatarId) {
        activeExternalAvatarId = avatar.externalAvatarId;
      }
      avatarVideoUrl = avatar.videoUrl;
      checkpoint.generatedUrls.push(avatar.videoUrl);
      avatarCallsMade += 1;
      segAvatarCalls = 1;
      if (segment.brollMediaUrl && segment.avatarOverlay?.enabled !== false) {
        pipMedallionCount += 1;
        segPip = 1;
      }
    }

    const speechEndMs = Math.min(segEndMs, segStartMs + Math.max(500, voice.durationMs));
    const words =
      segment.words.length > 0
        ? segment.words
        : alignWordsToTimeline(segment.scriptText, segStartMs, speechEndMs);

    const updatedSeg: SceneSegment = {
      ...segment,
      startMs: segStartMs,
      endMs: segEndMs,
      audioUrl: voice.audioUrl || undefined,
      avatarVideoUrl,
      words,
    };
    checkpoint.completedSegments[segment.id] = {
      segment: updatedSeg,
      avatarCallsMade: segAvatarCalls,
      lipSyncSkippedCount: segSkipped,
      pipMedallionCount: segPip,
    };
    updatedSegments.push(updatedSeg);
  }

  const r2Key = `renders/${input.sceneGraph.projectId}-${Date.now()}.mp4`;
  const realSegmentVideos = updatedSegments
    .map((s) => s.avatarVideoUrl)
    .filter((u): u is string => Boolean(u && !u.includes("sceneflow.local")));

  const fallbackPlayableBroll = updatedSegments
    .map((s) => s.brollMediaUrl)
    .find((u): u is string => Boolean(u && !isImageMediaUrl(u) && !u.includes("sceneflow.local")));

  const brollTracks = input.sceneGraph.brollTracks ?? [];
  const playableBrollTrackUrls = brollTracks
    .map((c) => c.url)
    .filter((u): u is string => Boolean(u && !isImageMediaUrl(u) && !u.includes("sceneflow.local")));

  let concatenatedUrl: string | undefined;
  if (!input.uploadToR2 && realSegmentVideos.length >= 2) {
    const merged = await concatModalVideos(realSegmentVideos, { backoffMs: retryOpts.backoffMs });
    concatenatedUrl = merged?.videoUrl;
  } else if (!input.uploadToR2 && playableBrollTrackUrls.length >= 2) {
    const merged = await concatModalVideos(playableBrollTrackUrls, { backoffMs: retryOpts.backoffMs });
    concatenatedUrl = merged?.videoUrl;
  }

  let renderUrl = input.uploadToR2
    ? await withBoundedRetry(() => input.uploadToR2!(r2Key), retryOpts)
    : concatenatedUrl ??
      realSegmentVideos[0] ??
      fallbackPlayableBroll ??
      `https://r2.sceneflow.local/${r2Key}`;
  const enabledCitations = updatedSegments.flatMap((s) =>
    (s.citations ?? []).filter((c) => c.enabled),
  );
  const allWords = updatedSegments.flatMap((s) => s.words ?? []);
  const needsCompositing =
    brollTracks.length > 0 ||
    Boolean(input.sceneGraph.captionStyle) ||
    enabledCitations.length > 0;

  if (needsCompositing && !renderUrl.includes("sceneflow.local")) {
    const composeFn =
      input.composeVideo ??
      ((payload: ComposeVideoPayload) => composeModalVideo(payload, { backoffMs: retryOpts.backoffMs }));
    const composed = await composeFn({
      baseVideoUrl: renderUrl,
      brollTracks,
      captionStyle: input.sceneGraph.captionStyle,
      citations: enabledCitations.map((c) => ({
        sourceTitle: c.sourceTitle,
        startMs: c.startMs,
        endMs: c.endMs,
        verified: c.verified,
      })),
      words: allWords,
    });
    if (composed?.videoUrl) {
      renderUrl = composed.videoUrl;
    }
  }

  checkpoint.generatedUrls.push(renderUrl);

  return {
    status: "completed",
    projectId: input.sceneGraph.projectId,
    renderUrl,
    avatarCallsMade,
    lipSyncSkippedCount,
    pipMedallionCount,
    durationWarnings,
    updatedSceneGraph: {
      ...input.sceneGraph,
      segments: updatedSegments,
    },
    checkpoint,
  };
}

export const MAX_AB_HOOKS = 3;

export interface AbHookVariantInput {
  label: "A" | "B" | "C";
  hookText: string;
}

export interface AbHooksCheckpoint {
  cachedBodyUrl?: string;
  completedHooks: Partial<Record<"A" | "B" | "C", AbHookRenderedVariant>>;
  generatedUrls: string[];
}

export class NonRetryablePipelineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NonRetryablePipelineError";
  }
}

export function isTransientError(err: unknown): boolean {
  if (err instanceof NonRetryablePipelineError) return false;
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes("429") ||
    msg.includes("502") ||
    msg.includes("503") ||
    msg.includes("504") ||
    msg.includes("timeout") ||
    msg.includes("econnreset") ||
    msg.includes("etimedout") ||
    msg.includes("transient")
  );
}

export async function withBoundedRetry<T>(
  fn: () => Promise<T>,
  options: { maxAttempts?: number; backoffMs?: number } = {},
): Promise<T> {
  const maxAttempts = Math.min(options.maxAttempts ?? 3, 3);
  const backoffMs = options.backoffMs ?? 250;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (!isTransientError(err) || attempt >= maxAttempts) {
        throw err;
      }
      if (backoffMs > 0) {
        await new Promise<void>((resolve) => {
          (globalThis as unknown as { setTimeout: (cb: () => void, ms: number) => void }).setTimeout(
            resolve,
            backoffMs * attempt,
          );
        });
      }
    }
  }
  throw lastError;
}

export interface RunAbHooksSegmentedInput {
  sceneGraph: SceneGraph;
  hooks: AbHookVariantInput[];
  bodyAlreadyRendered: boolean;
  characterBaseImageUrl?: string;
  pulidEmbeddingRef?: string | null;
  tier?: ProviderTier;
  router?: ProviderRouter;
  checkpoint?: AbHooksCheckpoint;
  maxAttemptsPerStep?: number;
  retryBackoffMs?: number;
  externalAvatarId?: string;
  onExternalAvatarCreated?: (avatarId: string) => Promise<void> | void;
  concatWithFfmpeg?: (introUrl: string, bodyUrl: string, label: "A" | "B" | "C") => Promise<string>;
}

export interface AbHookRenderedVariant {
  label: "A" | "B" | "C";
  hookText: string;
  introRenderUrl: string;
  concatenatedRenderUrl: string;
}

export interface RunAbHooksSegmentedResult {
  projectId: string;
  variants: AbHookRenderedVariant[];
  introGpuCallsMade: number;
  bodyGpuCallsMade: number;
  checkpoint: AbHooksCheckpoint;
}

export async function runAbHooksSegmentedRender(
  input: RunAbHooksSegmentedInput,
): Promise<RunAbHooksSegmentedResult> {
  if (input.hooks.length === 0 || input.hooks.length > MAX_AB_HOOKS) {
    throw new NonRetryablePipelineError(`hooks count must be between 1 and ${MAX_AB_HOOKS}`);
  }

  const router = input.router ?? createDefaultProviderRouter();
  const tier = input.tier ?? "open_source";
  const voiceProvider = router.getVoiceProvider(tier);
  const avatarProvider = router.getAvatarProvider(tier);
  let activeExternalAvatarId = input.externalAvatarId?.trim() || undefined;
  const retryOpts = {
    maxAttempts: input.maxAttemptsPerStep ?? 3,
    backoffMs: input.retryBackoffMs ?? 0,
  };

  const checkpoint: AbHooksCheckpoint = input.checkpoint ?? {
    completedHooks: {},
    generatedUrls: [],
  };

  const introTemplate =
    input.sceneGraph.segments.find((s) => s.role === "intro") ?? input.sceneGraph.segments[0];
  const bodySegments = input.sceneGraph.segments.filter((s) => s.role === "body");

  let introGpuCallsMade = 0;
  let bodyGpuCallsMade = 0;

  let cachedBodyUrl =
    checkpoint.cachedBodyUrl ?? (bodySegments.find((s) => s.avatarVideoUrl)?.avatarVideoUrl ?? "");

  if (!input.bodyAlreadyRendered && !cachedBodyUrl && bodySegments.length > 0) {
    for (const seg of bodySegments) {
      const voice = await withBoundedRetry(
        () => voiceProvider.synthesize({ text: seg.scriptText, language: input.sceneGraph.language }),
        retryOpts,
      );
      if (!seg.skipLipSyncOnFullBroll) {
        const avatar = await withBoundedRetry(
          () =>
            avatarProvider.renderTalkingHead({
              characterBaseImageUrl:
                input.characterBaseImageUrl ?? "https://r2.sceneflow.local/characters/default.png",
              pulidEmbeddingRef: input.pulidEmbeddingRef ?? undefined,
              audioUrl: voice.audioUrl,
              ...(activeExternalAvatarId ? { externalAvatarId: activeExternalAvatarId } : {}),
              onExternalAvatarCreated: async (id) => {
                activeExternalAvatarId = id;
                await input.onExternalAvatarCreated?.(id);
              },
            }),
          retryOpts,
        );
        if (avatar.externalAvatarId) {
          activeExternalAvatarId = avatar.externalAvatarId;
        }
        cachedBodyUrl = avatar.videoUrl;
        checkpoint.generatedUrls.push(avatar.videoUrl);
        bodyGpuCallsMade += 1;
      }
    }
  }
  if (!cachedBodyUrl) {
    cachedBodyUrl = `https://r2.sceneflow.local/renders/${input.sceneGraph.projectId}-body-cached.mp4`;
  }
  checkpoint.cachedBodyUrl = cachedBodyUrl;

  const variants: AbHookRenderedVariant[] = [];
  for (const hook of input.hooks) {
    const alreadyDone = checkpoint.completedHooks[hook.label];
    if (alreadyDone) {
      // Resume from checkpoint: skip already-completed external GPU/FFmpeg steps
      variants.push(alreadyDone);
      continue;
    }

    const voice = await withBoundedRetry(
      () => voiceProvider.synthesize({ text: hook.hookText, language: input.sceneGraph.language }),
      retryOpts,
    );

    let introRenderUrl = `https://r2.sceneflow.local/renders/${input.sceneGraph.projectId}-intro-${hook.label}.mp4`;
    if (!introTemplate?.skipLipSyncOnFullBroll) {
      const avatar = await withBoundedRetry(
        () =>
          avatarProvider.renderTalkingHead({
            characterBaseImageUrl:
              input.characterBaseImageUrl ?? "https://r2.sceneflow.local/characters/default.png",
            pulidEmbeddingRef: input.pulidEmbeddingRef ?? undefined,
            audioUrl: voice.audioUrl,
            ...(activeExternalAvatarId ? { externalAvatarId: activeExternalAvatarId } : {}),
            onExternalAvatarCreated: async (id) => {
              activeExternalAvatarId = id;
              await input.onExternalAvatarCreated?.(id);
            },
          }),
        retryOpts,
      );
      if (avatar.externalAvatarId) {
        activeExternalAvatarId = avatar.externalAvatarId;
      }
      introRenderUrl = avatar.videoUrl;
      checkpoint.generatedUrls.push(introRenderUrl);
      introGpuCallsMade += 1;
    }

    const concatenatedRenderUrl = input.concatWithFfmpeg
      ? await withBoundedRetry(
          () => input.concatWithFfmpeg!(introRenderUrl, cachedBodyUrl, hook.label),
          retryOpts,
        )
      : `https://r2.sceneflow.local/renders/${input.sceneGraph.projectId}-hook-${hook.label}-${Date.now()}.mp4`;

    checkpoint.generatedUrls.push(concatenatedRenderUrl);
    const completed: AbHookRenderedVariant = {
      label: hook.label,
      hookText: hook.hookText,
      introRenderUrl,
      concatenatedRenderUrl,
    };
    checkpoint.completedHooks[hook.label] = completed;
    variants.push(completed);
  }

  return {
    projectId: input.sceneGraph.projectId,
    variants,
    introGpuCallsMade,
    bodyGpuCallsMade,
    checkpoint,
  };
}
