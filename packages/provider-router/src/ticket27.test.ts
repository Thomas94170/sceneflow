import { HttpHeyGenAvatarProvider } from "./adapters";

describe("Ticket 27 — HeyGen Talking-Photo Upload & Status Polling", () => {
  it("uploads portrait to talking_photo, generates v2 video, and polls until completed", async () => {
    const calls: string[] = [];
    let statusCalls = 0;

    const mockFetch = async (input: string | URL) => {
      const url = String(input);
      calls.push(url);
      if (url === "https://cdn.example.com/portrait.jpg") {
        return new Response(new Uint8Array([255, 216, 255]), {
          status: 200,
          headers: { "content-type": "image/jpeg" },
        });
      }
      if (url === "https://upload.heygen.com/v1/talking_photo") {
        return new Response(JSON.stringify({ data: { talking_photo_id: "tp_123" } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url === "https://api.heygen.com/v2/video/generate") {
        return new Response(JSON.stringify({ data: { video_id: "hg_vid_999" } }), {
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
      language: "zh",
      targetDurationSec: 5,
    });

    expect(res.videoUrl).toBe("https://cdn.heygen.com/final.mp4");
    expect(statusCalls).toBe(2);
    expect(calls[1]).toBe("https://upload.heygen.com/v1/talking_photo");
    expect(calls[2]).toBe("https://api.heygen.com/v2/video/generate");
  });
});
