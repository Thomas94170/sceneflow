import {
  SCENEFLOW_APPS,
  STARTER_TEMPLATES,
  filterApps,
  getAppById,
  getStarterTemplateById,
} from "./apps-catalog";
import {
  DEFAULT_PINNED_LIBRARY_ITEMS,
  isAppShellRoute,
  resolveSidebarModeForPath,
  togglePinnedLibraryItem,
} from "./sidebar-prefs";

describe("Ticket 19 — Apps catalog & Starter templates", () => {
  it("exposes the 5 real SceneFlow Apps with non-zero credit estimates", () => {
    expect(SCENEFLOW_APPS).toHaveLength(5);
    for (const app of SCENEFLOW_APPS) {
      expect(app.estimatedCredits).toBeGreaterThan(0);
      expect(app.title.length).toBeGreaterThan(3);
      expect(app.defaultPromptPlaceholder.length).toBeGreaterThan(5);
    }
    expect(getAppById("article-to-video")?.title).toBe("Article / URL to Video");
    expect(getAppById("fact-check-breakdown")?.title).toBe("Fact-Check / News Breakdown");
  });

  it("filters Apps by category and search query", () => {
    expect(filterApps("All", "")).toHaveLength(5);
    expect(filterApps("Educate", "")).toHaveLength(1);
    expect(filterApps("All", "fact-check")).toHaveLength(1);
    expect(filterApps("Market", "saas")).toHaveLength(1);
    expect(filterApps("Market", "nonexistent")).toHaveLength(0);
  });

  it("exposes starter templates linked to valid Apps", () => {
    expect(STARTER_TEMPLATES.length).toBeGreaterThanOrEqual(6);
    for (const tpl of STARTER_TEMPLATES) {
      expect(getAppById(tpl.appId)).toBeDefined();
      expect(["9:16", "16:9"]).toContain(tpl.aspectRatio);
    }
    expect(getStarterTemplateById(STARTER_TEMPLATES[0].id)?.id).toBe(STARTER_TEMPLATES[0].id);
  });
});

describe("Ticket 19 — Sidebar preferences & AppShell routing", () => {
  it("defaults pinned Library shortcuts to templates, projects, avatars, voices", () => {
    expect(DEFAULT_PINNED_LIBRARY_ITEMS).toEqual([
      "templates",
      "projects",
      "avatars",
      "voices",
    ]);
  });

  it("toggles pinned Library shortcuts without duplicates", () => {
    const afterUnpin = togglePinnedLibraryItem(DEFAULT_PINNED_LIBRARY_ITEMS, "voices");
    expect(afterUnpin).toEqual(["templates", "projects", "avatars"]);

    const afterPin = togglePinnedLibraryItem(afterUnpin, "voices");
    expect(afterPin).toEqual(["templates", "projects", "avatars", "voices"]);
  });

  it("detects public vs authenticated AppShell routes", () => {
    expect(isAppShellRoute("/")).toBe(false);
    expect(isAppShellRoute("/login")).toBe(false);
    expect(isAppShellRoute("/signup")).toBe(false);
    expect(isAppShellRoute("/pricing")).toBe(false);
    expect(isAppShellRoute("/legal/privacy")).toBe(false);

    expect(isAppShellRoute("/dashboard")).toBe(true);
    expect(isAppShellRoute("/apps")).toBe(true);
    expect(isAppShellRoute("/sessions")).toBe(true);
    expect(isAppShellRoute("/library/characters")).toBe(true);
    expect(isAppShellRoute("/projects/123")).toBe(true);
    expect(isAppShellRoute("/playground")).toBe(true);
    expect(isAppShellRoute("/analytics")).toBe(true);
    expect(isAppShellRoute("/settings/billing")).toBe(true);
  });

  it("resolves Director vs Tools mode from active route", () => {
    expect(resolveSidebarModeForPath("/dashboard")).toBe("director");
    expect(resolveSidebarModeForPath("/apps")).toBe("director");
    expect(resolveSidebarModeForPath("/sessions")).toBe("director");

    expect(resolveSidebarModeForPath("/playground")).toBe("tools");
    expect(resolveSidebarModeForPath("/projects/abc")).toBe("tools");
    expect(resolveSidebarModeForPath("/analytics")).toBe("tools");
    expect(resolveSidebarModeForPath("/calendar")).toBe("tools");
    expect(resolveSidebarModeForPath("/automations")).toBe("tools");
  });
});
