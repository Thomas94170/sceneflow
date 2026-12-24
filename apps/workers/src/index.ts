import {
  createDefaultProviderRouter,
  type ProviderRouter,
  type ProviderTier,
} from "@sceneflow/provider-router";
import type { SceneGraph, SceneSegment } from "@sceneflow/timeline-schema";

type WordTimestamp = SceneSegment["words"][number];

export interface RunSegmentedRenderInput {
  sceneGraph: SceneGraph;
  characterBaseImageUrl?: string;
  pulidEmbeddingRef?: string | null;
  tier?: ProviderTier;
  router?: ProviderRouter;
  uploadToR2?: (key: string) => Promise<string>;
}

export interface RunSegmentedRenderResult {
  status: "completed";
  projectId: string;
  renderUrl: string;
  avatarCallsMade: number;
  lipSyncSkippedCount: number;
  updatedSceneGraph: SceneGraph;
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
  const router = input.router ?? createDefaultProviderRouter();
  const tier = input.tier ?? "open_source";
  const voiceProvider = router.getVoiceProvider(tier);
  const avatarProvider = router.getAvatarProvider(tier);

  let avatarCallsMade = 0;
  let lipSyncSkippedCount = 0;
  const updatedSegments: SceneSegment[] = [];

  for (const segment of input.sceneGraph.segments) {
    const voice = await voiceProvider.synthesize({
      text: segment.scriptText,
      language: input.sceneGraph.language,
    });

    let avatarVideoUrl = segment.avatarVideoUrl;
    if (segment.skipLipSyncOnFullBroll) {
      lipSyncSkippedCount += 1;
    } else {
      const avatar = await avatarProvider.renderTalkingHead({
        characterBaseImageUrl:
          input.characterBaseImageUrl ?? "https://r2.sceneflow.local/characters/default.png",
        pulidEmbeddingRef: input.pulidEmbeddingRef ?? undefined,
        audioUrl: voice.audioUrl,
      });
      avatarVideoUrl = avatar.videoUrl;
      avatarCallsMade += 1;
    }

    const words =
      segment.words.length > 0
        ? segment.words
        : alignWordsToTimeline(segment.scriptText, segment.startMs, segment.endMs);

    updatedSegments.push({
      ...segment,
      audioUrl: voice.audioUrl,
      avatarVideoUrl,
      words,
    });
  }

  const r2Key = `renders/${input.sceneGraph.projectId}-${Date.now()}.mp4`;
  const renderUrl = input.uploadToR2
    ? await input.uploadToR2(r2Key)
    : `https://r2.sceneflow.local/${r2Key}`;

  return {
    status: "completed",
    projectId: input.sceneGraph.projectId,
    renderUrl,
    avatarCallsMade,
    lipSyncSkippedCount,
    updatedSceneGraph: {
      ...input.sceneGraph,
      segments: updatedSegments,
    },
  };
}

export interface AbHookVariantInput {
  label: "A" | "B" | "C";
  hookText: string;
}

export interface RunAbHooksSegmentedInput {
  sceneGraph: SceneGraph;
  hooks: AbHookVariantInput[];
  bodyAlreadyRendered: boolean;
  characterBaseImageUrl?: string;
  pulidEmbeddingRef?: string | null;
  tier?: ProviderTier;
  router?: ProviderRouter;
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
}

export async function runAbHooksSegmentedRender(
  input: RunAbHooksSegmentedInput,
): Promise<RunAbHooksSegmentedResult> {
  const router = input.router ?? createDefaultProviderRouter();
  const tier = input.tier ?? "open_source";
  const voiceProvider = router.getVoiceProvider(tier);
  const avatarProvider = router.getAvatarProvider(tier);

  const introTemplate =
    input.sceneGraph.segments.find((s) => s.role === "intro") ?? input.sceneGraph.segments[0];
  const bodySegments = input.sceneGraph.segments.filter((s) => s.role === "body");

  let introGpuCallsMade = 0;
  let bodyGpuCallsMade = 0;

  let cachedBodyUrl = bodySegments.find((s) => s.avatarVideoUrl)?.avatarVideoUrl ?? "";
  if (!input.bodyAlreadyRendered && !cachedBodyUrl && bodySegments.length > 0) {
    for (const seg of bodySegments) {
      const voice = await voiceProvider.synthesize({
        text: seg.scriptText,
        language: input.sceneGraph.language,
      });
      if (!seg.skipLipSyncOnFullBroll) {
        const avatar = await avatarProvider.renderTalkingHead({
          characterBaseImageUrl:
            input.characterBaseImageUrl ?? "https://r2.sceneflow.local/characters/default.png",
          pulidEmbeddingRef: input.pulidEmbeddingRef ?? undefined,
          audioUrl: voice.audioUrl,
        });
        cachedBodyUrl = avatar.videoUrl;
        bodyGpuCallsMade += 1;
      }
    }
  }
  if (!cachedBodyUrl) {
    cachedBodyUrl = `https://r2.sceneflow.local/renders/${input.sceneGraph.projectId}-body-cached.mp4`;
  }

  const variants: AbHookRenderedVariant[] = [];
  for (const hook of input.hooks) {
    const voice = await voiceProvider.synthesize({
      text: hook.hookText,
      language: input.sceneGraph.language,
    });

    let introRenderUrl = `https://r2.sceneflow.local/renders/${input.sceneGraph.projectId}-intro-${hook.label}.mp4`;
    if (!introTemplate?.skipLipSyncOnFullBroll) {
      const avatar = await avatarProvider.renderTalkingHead({
        characterBaseImageUrl:
          input.characterBaseImageUrl ?? "https://r2.sceneflow.local/characters/default.png",
        pulidEmbeddingRef: input.pulidEmbeddingRef ?? undefined,
        audioUrl: voice.audioUrl,
      });
      introRenderUrl = avatar.videoUrl;
      introGpuCallsMade += 1;
    }

    const concatenatedRenderUrl = input.concatWithFfmpeg
      ? await input.concatWithFfmpeg(introRenderUrl, cachedBodyUrl, hook.label)
      : `https://r2.sceneflow.local/renders/${input.sceneGraph.projectId}-hook-${hook.label}-${Date.now()}.mp4`;

    variants.push({
      label: hook.label,
      hookText: hook.hookText,
      introRenderUrl,
      concatenatedRenderUrl,
    });
  }

  return {
    projectId: input.sceneGraph.projectId,
    variants,
    introGpuCallsMade,
    bodyGpuCallsMade,
  };
}
