import {
  HttpElevenLabsVoiceProvider,
  cloneElevenLabsVoice,
} from "./adapters";

describe("Ticket 26 — ElevenLabs Instant Voice Cloning & Multilingual Synthesis", () => {
  it("clones a voice via /v1/voices/add and returns the cloned voiceId", async () => {
    const calls: string[] = [];
    const mockFetch = async (input: string | URL) => {
      const url = String(input);
      calls.push(url);
      if (url === "https://cdn.example.com/sample.mp3") {
        return new Response(new Uint8Array([1, 2, 3, 4]), {
          status: 200,
          headers: { "content-type": "audio/mpeg" },
        });
      }
      if (url === "https://api.elevenlabs.io/v1/voices/add") {
        return new Response(JSON.stringify({ voice_id: "cloned_voice_zh_123" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("Not found", { status: 404 });
    };

    const result = await cloneElevenLabsVoice(
      {
        name: "Thomas Thirion",
        sampleUrl: "https://cdn.example.com/sample.mp3",
      },
      { apiKey: "el_test_key", fetchFn: mockFetch, backoffMs: 0 },
    );

    expect(result?.voiceId).toBe("cloned_voice_zh_123");
    expect(calls).toEqual([
      "https://cdn.example.com/sample.mp3",
      "https://api.elevenlabs.io/v1/voices/add",
    ]);
  });

  it("synthesizes binary audio/mpeg from ElevenLabs using the cloned voiceId and eleven_multilingual_v2", async () => {
    let calledUrl = "";
    let sentBody = "";
    const mockFetch = async (input: string | URL, init?: RequestInit) => {
      calledUrl = String(input);
      sentBody = String(init?.body ?? "");
      return new Response(new Uint8Array([73, 68, 51]), {
        status: 200,
        headers: { "content-type": "audio/mpeg" },
      });
    };

    const provider = new HttpElevenLabsVoiceProvider({
      apiKey: "el_test_key",
      fetchFn: mockFetch,
      backoffMs: 0,
    });

    const out = await provider.synthesize({
      text: "你好，我是Thomas，这是我的克隆声音。",
      language: "zh",
      voiceRefUrl: "cloned_voice_zh_123",
    });

    expect(calledUrl).toBe("https://api.elevenlabs.io/v1/text-to-speech/cloned_voice_zh_123");
    expect(JSON.parse(sentBody)).toEqual({
      text: "你好，我是Thomas，这是我的克隆声音。",
      model_id: "eleven_multilingual_v2",
    });
    expect(out.audioUrl.startsWith("data:audio/mpeg;base64,")).toBe(true);
  });
});
