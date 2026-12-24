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
