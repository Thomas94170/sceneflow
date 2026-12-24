import type { SceneGraph } from "@sceneflow/timeline-schema";
import { ASPECT_RATIO_DIMENSIONS, buildRepurposedLayout } from "./index";

describe("remotion-templates (Ticket 10)", () => {
  it("exposes exact pixel dimensions for 9:16, 16:9, and 4:5", () => {
    expect(ASPECT_RATIO_DIMENSIONS["9:16"]).toEqual({ width: 1080, height: 1920 });
    expect(ASPECT_RATIO_DIMENSIONS["16:9"]).toEqual({ width: 1920, height: 1080 });
    expect(ASPECT_RATIO_DIMENSIONS["4:5"]).toEqual({ width: 1080, height: 1350 });
  });

  it("maps a SceneGraph into 16:9 medallion slides, 4:5 carousel cards, and 16:9 thumbnail", () => {
    const graph: SceneGraph = {
      projectId: "p1",
      language: "en",
      rtl: false,
      fps: 30,
      aspectRatio: "9:16",
      characterId: "c1",
      segments: [
        { id: "s1", role: "intro", startMs: 0, endMs: 3000, scriptText: "Wait 3s!", skipLipSyncOnFullBroll: false, words: [], citations: [] },
        { id: "s2", role: "body", startMs: 3000, endMs: 10000, scriptText: "Main point.", skipLipSyncOnFullBroll: false, words: [], citations: [] },
      ],
    };

    const wide = buildRepurposedLayout(graph, "16:9");
    expect(wide.layoutMode).toBe("widescreen_medallion_slides");
    expect(wide.width).toBe(1920);
    expect(wide.slides).toHaveLength(2);

    const carousel = buildRepurposedLayout(graph, "carousel_4_5");
    expect(carousel.layoutMode).toBe("carousel_cards");
    expect(carousel.height).toBe(1350);

    const thumb = buildRepurposedLayout(graph, "thumbnail_16_9");
    expect(thumb.layoutMode).toBe("thumbnail_still");
    expect(thumb.slides).toHaveLength(1);
  });
});
