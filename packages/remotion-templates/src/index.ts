import type { AspectRatio, SceneGraph } from "@sceneflow/timeline-schema";

export const ASPECT_RATIO_DIMENSIONS: Record<AspectRatio, { width: number; height: number }> = {
  "9:16": { width: 1080, height: 1920 },
  "16:9": { width: 1920, height: 1080 },
  "1:1": { width: 1080, height: 1080 },
  "4:5": { width: 1080, height: 1350 },
};

export type RepurposeFormat = "16:9" | "carousel_4_5" | "thumbnail_16_9";

export interface RepurposedLayout {
  format: RepurposeFormat;
  width: number;
  height: number;
  layoutMode: "widescreen_medallion_slides" | "carousel_cards" | "thumbnail_still";
  slides: Array<{ index: number; heading: string; body: string }>;
}

export function buildRepurposedLayout(
  sceneGraph: SceneGraph,
  format: RepurposeFormat,
): RepurposedLayout {
  const intro = sceneGraph.segments.find((s) => s.role === "intro")?.scriptText ?? "Hook";
  const bodySegments = sceneGraph.segments.filter((s) => s.role === "body");

  if (format === "16:9") {
    return {
      format,
      ...ASPECT_RATIO_DIMENSIONS["16:9"],
      layoutMode: "widescreen_medallion_slides",
      slides: [
        { index: 0, heading: "Intro Hook", body: intro },
        ...bodySegments.map((s, idx) => ({
          index: idx + 1,
          heading: `Section ${idx + 1}`,
          body: s.scriptText,
        })),
      ],
    };
  }

  if (format === "carousel_4_5") {
    return {
      format,
      ...ASPECT_RATIO_DIMENSIONS["4:5"],
      layoutMode: "carousel_cards",
      slides: [
        { index: 0, heading: "Slide 1 — Hook", body: intro },
        ...bodySegments.map((s, idx) => ({
          index: idx + 1,
          heading: `Slide ${idx + 2}`,
          body: s.scriptText,
        })),
      ],
    };
  }

  return {
    format: "thumbnail_16_9",
    ...ASPECT_RATIO_DIMENSIONS["16:9"],
    layoutMode: "thumbnail_still",
    slides: [{ index: 0, heading: intro.slice(0, 60), body: intro }],
  };
}
