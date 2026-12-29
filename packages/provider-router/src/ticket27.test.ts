import { HttpHeyGenAvatarProvider } from "./adapters";

describe("Ticket 27 — HeyGen v3 Photo Avatar & Status Polling", () => {
  it("registers portrait via /v3/avatars, generates via /v3/videos, and polls until completed", async () => {
    const calls: string[] = [];
    let statusCalls = 0;

    const mockFetch = async (input: string | URL) => {
      const url = String(input);
      calls.push(url);
      if (url === "https://api.heygen.com/v3/avatars") {
        return new Response(JSON.stringify({ id: "av_photo_123" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url === "https://api.heygen.com/v3/videos") {
        return new Response(JSON.stringify({ id: "hg_vid_999" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.startsWith("https://api.heygen.com/v1/video_status.get")) {
        statusCalls += 1;
        const payload =
          statusCalls === 1
            ? { data: { status: "processing" } }
            : { data: { status: "completed", video_url: "https://cdn.heygen.com/final.mp4" } };
        return new Response(JSON.stringify(payload), {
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
      targetDurationSec: 5,
    });

    expect(res.videoUrl).toBe("https://cdn.heygen.com/final.mp4");
    expect(statusCalls).toBe(2);
    expect(calls[0]).toBe("https://api.heygen.com/v3/avatars");
    expect(calls[1]).toBe("https://api.heygen.com/v3/videos");
  });
});
