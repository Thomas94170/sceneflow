import { HttpHeyGenAvatarProvider } from "./adapters";

describe("Ticket 32 — HeyGen Photo Avatar ID Persistence & Reuse", () => {
  it("skips POST /v3/avatars when externalAvatarId is provided and calls /v3/videos directly", async () => {
    const calls: Array<{ url: string; body?: Record<string, unknown> }> = [];
    const mockFetch = async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      const body =
        typeof init?.body === "string"
          ? (JSON.parse(init.body) as Record<string, unknown>)
          : undefined;
      calls.push({ url, body });

      if (url === "https://api.heygen.com/v3/videos") {
        return new Response(
          JSON.stringify({ data: { video_url: "https://cdn.heygen.com/reused.mp4" } }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response("Unexpected call", { status: 500 });
    };

    const provider = new HttpHeyGenAvatarProvider({
      apiKey: "hg_test_key",
      fetchFn: mockFetch,
      backoffMs: 0,
    });

    const res = await provider.renderTalkingHead({
      characterBaseImageUrl: "https://cdn.example.com/portrait.jpg",
      audioUrl: "https://cdn.example.com/voice-fr.mp3",
      externalAvatarId: "av_cached_999",
    });

    expect(res.videoUrl).toBe("https://cdn.heygen.com/reused.mp4");
    expect(res.externalAvatarId).toBe("av_cached_999");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://api.heygen.com/v3/videos");
    expect(calls[0].body?.avatar_id).toBe("av_cached_999");
  });

  it("invokes onExternalAvatarCreated immediately after /v3/avatars succeeds even if /v3/videos fails", async () => {
    const persistedIds: string[] = [];
    const mockFetch = async (input: string | URL) => {
      const url = String(input);
      if (url === "https://api.heygen.com/v3/avatars") {
        return new Response(
          JSON.stringify({ data: { avatar_item: { id: "av_new_777" } } }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url === "https://api.heygen.com/v3/videos") {
        return new Response("Bad Gateway", { status: 502 });
      }
      return new Response("Not found", { status: 404 });
    };

    const provider = new HttpHeyGenAvatarProvider({
      apiKey: "hg_test_key",
      fetchFn: mockFetch,
      backoffMs: 0,
    });

    await expect(
      provider.renderTalkingHead({
        characterBaseImageUrl: "https://cdn.example.com/portrait.jpg",
        audioUrl: "https://cdn.example.com/voice.mp3",
        onExternalAvatarCreated: async (id) => {
          persistedIds.push(id);
        },
      }),
    ).rejects.toThrow();

    expect(persistedIds).toEqual(["av_new_777"]);
  });

  it("returns externalAvatarId from /v3/avatars on first render", async () => {
    const mockFetch = async (input: string | URL) => {
      const url = String(input);
      if (url === "https://api.heygen.com/v3/avatars") {
        return new Response(JSON.stringify({ id: "av_first_111" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url === "https://api.heygen.com/v3/videos") {
        return new Response(
          JSON.stringify({ data: { video_url: "https://cdn.heygen.com/first.mp4" } }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response("Not found", { status: 404 });
    };

    const provider = new HttpHeyGenAvatarProvider({
      apiKey: "hg_test_key",
      fetchFn: mockFetch,
      backoffMs: 0,
    });

    const res = await provider.renderTalkingHead({
      characterBaseImageUrl: "https://cdn.example.com/portrait.jpg",
      audioUrl: "https://cdn.example.com/voice.mp3",
    });

    expect(res.videoUrl).toBe("https://cdn.heygen.com/first.mp4");
    expect(res.externalAvatarId).toBe("av_first_111");
  });

  it("recreates a fresh Photo Avatar once if a cached externalAvatarId returns 404 on /v3/videos", async () => {
    const calls: string[] = [];
    const recreatedIds: string[] = [];
    let videoCalls = 0;

    const mockFetch = async (input: string | URL) => {
      const url = String(input);
      calls.push(url);
      if (url === "https://api.heygen.com/v3/videos") {
        videoCalls += 1;
        if (videoCalls === 1) {
          return new Response("Avatar not found", { status: 404 });
        }
        return new Response(
          JSON.stringify({ data: { video_url: "https://cdn.heygen.com/recovered.mp4" } }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url === "https://api.heygen.com/v3/avatars") {
        return new Response(JSON.stringify({ id: "av_recreated_222" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("Not found", { status: 404 });
    };

    const provider = new HttpHeyGenAvatarProvider({
      apiKey: "hg_test_key",
      fetchFn: mockFetch,
      backoffMs: 0,
    });

    const res = await provider.renderTalkingHead({
      characterBaseImageUrl: "https://cdn.example.com/portrait.jpg",
      audioUrl: "https://cdn.example.com/voice.mp3",
      externalAvatarId: "av_stale_dead",
      onExternalAvatarCreated: async (id) => {
        recreatedIds.push(id);
      },
    });

    expect(res.videoUrl).toBe("https://cdn.heygen.com/recovered.mp4");
    expect(res.externalAvatarId).toBe("av_recreated_222");
    expect(recreatedIds).toEqual(["av_recreated_222"]);
    expect(calls).toEqual([
      "https://api.heygen.com/v3/videos",
      "https://api.heygen.com/v3/avatars",
      "https://api.heygen.com/v3/videos",
    ]);
  });
});
