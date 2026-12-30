import { AVATAR_BG_PRESETS, resolveBackgroundPayload } from "./avatar-bg-presets";

describe("Ticket 31 — Avatar Background Presets", () => {
  it("provides 5 predefined categories with exactly 5 images each", () => {
    expect(AVATAR_BG_PRESETS).toHaveLength(5);
    for (const cat of AVATAR_BG_PRESETS) {
      expect(cat.fallbackImages).toHaveLength(5);
      for (const img of cat.fallbackImages) {
        expect(img.url.startsWith("https://")).toBe(true);
      }
    }
  });

  it("prioritizes valid bgImageUrl over bgColor and rejects invalid values", () => {
    expect(
      resolveBackgroundPayload({
        bgColor: "#ffffff",
        bgImageUrl: "https://images.unsplash.com/photo-1.jpg",
      }),
    ).toEqual({ bgImageUrl: "https://images.unsplash.com/photo-1.jpg" });

    expect(resolveBackgroundPayload({ bgColor: "#6366f1" })).toEqual({ bgColor: "#6366f1" });
    expect(resolveBackgroundPayload({ bgColor: "invalid", bgImageUrl: "ftp://bad" })).toEqual({});
  });
});
