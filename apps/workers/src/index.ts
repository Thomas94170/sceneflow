import type { SceneGraph } from "@sceneflow/timeline-schema";

export async function runSegmentedRenderJob(sceneGraph: SceneGraph): Promise<{ status: string; projectId: string }> {
  // Placeholder for Trigger.dev task:
  // 1. Synthesize audio per segment via ProviderRouter
  // 2. Skip GPU lip-sync when segment.skipLipSyncOnFullBroll === true
  // 3. Render intro & body segments via Remotion + FFmpeg
  return {
    status: "queued",
    projectId: sceneGraph.projectId,
  };
}
