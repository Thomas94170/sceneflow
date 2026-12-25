import {
  PGlite,
  vector,
  createPgliteDrizzle,
  createWorkspaceWithPlaybook,
  runMigrations,
  type DrizzleDb,
} from "@sceneflow/db";
import { handleMediaSearch } from "@/lib/media-search-handlers";
import { resetRateLimitsForTests } from "@/lib/rate-limit";

describe("Ticket 17 — Stock Media Search (Pexels/Pixabay) & Guardrails", () => {
  let db: DrizzleDb;
  let wsId: string;

  beforeAll(async () => {
    const client = new PGlite({ extensions: { vector } });
    await runMigrations(client);
    db = createPgliteDrizzle(client);
    const { workspace } = await createWorkspaceWithPlaybook(db, {
      name: "Stock Media WS",
      playbookType: "creator",
      ownerUserId: "stock_owner",
    });
    wsId = workspace.id;
  });

  beforeEach(() => {
    resetRateLimitsForTests();
  });

  it("blocks unauthorized workspace member with 403", async () => {
    const res = await handleMediaSearch(
      new Request(`http://localhost/api/media/search?workspaceId=${wsId}&userId=intruder&q=ocean`),
      { db },
    );
    expect(res.status).toBe(403);
  });

  it("returns demo fallback stock clips when Pexels and Pixabay keys are empty", async () => {
    const res = await handleMediaSearch(
      new Request(`http://localhost/api/media/search?workspaceId=${wsId}&userId=stock_owner&q=studio`),
      { db, pexelsApiKey: "", pixabayApiKey: "", unsplashAccessKey: "" },
    );
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      items: Array<{ id: string; url: string; source: string; title: string }>;
      mode: string;
    };
    expect(data.mode).toBe("demo_fallback");
    expect(data.items.length).toBeGreaterThanOrEqual(2);
  });

  it("queries mocked Pexels & Pixabay with bounded retry on transient 503", async () => {
    let pexelsAttempts = 0;
    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("api.pexels.com")) {
        pexelsAttempts += 1;
        if (pexelsAttempts < 2) {
          return new Response("busy", { status: 503 });
        }
        return new Response(
          JSON.stringify({
            videos: [
              {
                id: 101,
                duration: 12,
                image: "https://images.pexels.com/thumb.jpg",
                video_files: [
                  { link: "https://videos.pexels.com/demo-hd.mp4", quality: "hd", width: 1080 },
                ],
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("api.unsplash.com")) {
        return new Response(
          JSON.stringify({
            results: [
              {
                id: "u1",
                alt_description: "Modern studio setup",
                urls: { regular: "https://images.unsplash.com/photo-1.jpg", small: "https://images.unsplash.com/photo-1-sm.jpg" },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          hits: [
            {
              id: 202,
              tags: "office tech",
              duration: 9,
              videos: { medium: { url: "https://cdn.pixabay.com/demo.mp4" } },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    const res = await handleMediaSearch(
      new Request(`http://localhost/api/media/search?workspaceId=${wsId}&userId=stock_owner&q=tech`),
      {
        db,
        pexelsApiKey: "pk_test",
        pixabayApiKey: "px_test",
        unsplashAccessKey: "un_test",
        fetchFn: mockFetch,
        backoffMs: 0,
      },
    );
    expect(res.status).toBe(200);
    expect(pexelsAttempts).toBe(2);
    const data = (await res.json()) as {
      items: Array<{ source: string; url: string }>;
      mode: string;
    };
    expect(data.mode).toBe("live");
    expect(data.items.some((i) => i.source === "pexels")).toBe(true);
    expect(data.items.some((i) => i.source === "pixabay")).toBe(true);
    expect(data.items.some((i) => i.source === "unsplash")).toBe(true);
  });

  it("enforces 429 rate limiting on media search", async () => {
    let lastStatus = 0;
    for (let i = 0; i < 31; i++) {
      const res = await handleMediaSearch(
        new Request(`http://localhost/api/media/search?workspaceId=${wsId}&userId=stock_owner&q=ai`),
        { db, pexelsApiKey: "", pixabayApiKey: "" },
      );
      lastStatus = res.status;
    }
    expect(lastStatus).toBe(429);
  });
});
