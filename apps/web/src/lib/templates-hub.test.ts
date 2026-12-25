import {
  STARTER_TEMPLATES,
  TEMPLATE_TARGETS,
  filterStarterTemplates,
} from "./apps-catalog";
import { handleListTemplates, resetTemplatesCacheForTests } from "./templates-handlers";

describe("Ticket 20a — 15 Templates (5 targets x 3) & Live Pixabay/Pexels Loader", () => {
  beforeEach(() => {
    resetTemplatesCacheForTests();
  });

  it("defines exactly 5 targets with 3 templates each (15 total)", () => {
    expect(TEMPLATE_TARGETS).toHaveLength(5);
    expect(STARTER_TEMPLATES).toHaveLength(15);

    for (const target of TEMPLATE_TARGETS) {
      const count = STARTER_TEMPLATES.filter((t) => t.target === target).length;
      expect(count).toBe(3);
    }
  });

  it("filters templates by target, aspect ratio, appId, and query", () => {
    expect(filterStarterTemplates({ target: "Creators & YouTubers" })).toHaveLength(3);
    expect(filterStarterTemplates({ target: "Agencies & B2B" })).toHaveLength(3);

    const verticalCreators = filterStarterTemplates({
      target: "Creators & YouTubers",
      aspectRatio: "9:16",
    });
    expect(verticalCreators).toHaveLength(2);

    const queryMatches = filterStarterTemplates({ query: "fact-check" });
    expect(queryMatches.length).toBeGreaterThanOrEqual(1);
  });

  it("hydrates template preview videos directly from Pixabay without storing in DB", async () => {
    const fetchMock = jest.fn(async (url: string) => {
      expect(url).toContain("pixabay.com/api/videos/");
      return new Response(
        JSON.stringify({
          hits: [
            {
              id: 777,
              duration: 14,
              videos: {
                medium: {
                  url: "https://cdn.pixabay.com/video/mock-777.mp4",
                  thumbnail: "https://cdn.pixabay.com/video/mock-777.jpg",
                },
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const req = new Request("http://localhost/api/templates?target=Creators+%26+YouTubers");
    const res = await handleListTemplates(req, {
      pixabayApiKey: "pix-test-key",
      pexelsApiKey: "",
      fetchFn: fetchMock as unknown as typeof fetch,
      backoffMs: 0,
    });

    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      mode: string;
      templates: Array<{
        id: string;
        target: string;
        previewVideoUrl: string;
        source: string;
      }>;
    };

    expect(data.mode).toBe("live");
    expect(data.templates).toHaveLength(3);
    expect(data.templates[0]?.previewVideoUrl).toBe("https://cdn.pixabay.com/video/mock-777.mp4");
    expect(data.templates[0]?.source).toBe("pixabay");
    expect(fetchMock).toHaveBeenCalledTimes(3);

    // Second call with same query hits in-memory cache (no extra API call)
    const res2 = await handleListTemplates(req, {
      pixabayApiKey: "pix-test-key",
      pexelsApiKey: "",
      fetchFn: fetchMock as unknown as typeof fetch,
      backoffMs: 0,
    });
    expect(res2.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("uses exact pixabayId lookup when pinned on a template (e.g. Agencies & B2B)", async () => {
    const calledUrls: string[] = [];
    const fetchMock = jest.fn(async (url: string) => {
      calledUrls.push(url);
      return new Response(
        JSON.stringify({
          hits: [{ videos: { medium: { url: "https://cdn.pixabay.com/video/exact.mp4" } } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const req = new Request("http://localhost/api/templates?target=Agencies+%26+B2B");
    const res = await handleListTemplates(req, {
      pixabayApiKey: "pix-test-key",
      pexelsApiKey: "",
      fetchFn: fetchMock as unknown as typeof fetch,
      backoffMs: 0,
    });
    expect(res.status).toBe(200);
    expect(calledUrls.some((u) => u.includes("id=267747"))).toBe(true);
    expect(calledUrls.some((u) => u.includes("id=110124"))).toBe(true);
  });

  it("returns missing_api_key and empty video URLs without 403 demo URLs when no API key is set", async () => {
    const req = new Request("http://localhost/api/templates?aspectRatio=16:9");
    const res = await handleListTemplates(req, {
      pixabayApiKey: "",
      pexelsApiKey: "",
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      mode: string;
      templates: Array<{ previewVideoUrl: string; aspectRatio: string; source: string }>;
    };
    expect(data.mode).toBe("missing_api_key");
    expect(data.templates.length).toBeGreaterThan(0);
    for (const tpl of data.templates) {
      expect(tpl.aspectRatio).toBe("16:9");
      expect(tpl.previewVideoUrl).toBe("");
      expect(tpl.source).toBe("none");
    }
  });
});
