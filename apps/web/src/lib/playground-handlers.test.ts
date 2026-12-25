import { handlePlaygroundPreview } from "./playground-handlers";

const WS_ID = "11111111-1111-4111-8111-111111111111";

jest.mock("@sceneflow/db", () => ({
  isWorkspaceMember: jest.fn(async (_db: unknown, workspaceId: string, userId: string) => {
    return workspaceId === WS_ID && userId === "user-1";
  }),
}));

describe("Ticket 20c — Playground Quick Test Lab (/api/playground/preview)", () => {
  it("rejects empty or overly long (>300 chars) phrases with 400", async () => {
    const emptyReq = new Request("http://localhost/api/playground/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceId: WS_ID, userId: "user-1", text: "   " }),
    });
    expect((await handlePlaygroundPreview(emptyReq, { db: {} as never })).status).toBe(400);

    const longReq = new Request("http://localhost/api/playground/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceId: WS_ID, userId: "user-1", text: "a".repeat(301) }),
    });
    expect((await handlePlaygroundPreview(longReq, { db: {} as never })).status).toBe(400);
  });

  it("enforces workspace RBAC (403 for non-member)", async () => {
    const req = new Request("http://localhost/api/playground/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workspaceId: WS_ID,
        userId: "intruder",
        text: "Hello SceneFlow",
      }),
    });
    const res = await handlePlaygroundPreview(req, { db: {} as never });
    expect(res.status).toBe(403);
  });

  it("returns audioDataUrl from ElevenLabs at 0 credits when configured", async () => {
    const fetchMock = jest.fn(async () => {
      return new Response(Uint8Array.from([1, 2, 3, 4]), {
        status: 200,
        headers: { "Content-Type": "audio/mpeg" },
      });
    });

    const req = new Request("http://localhost/api/playground/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workspaceId: WS_ID,
        userId: "user-1",
        text: "Bonjour SceneFlow, ceci est un test rapide.",
        language: "fr",
        voiceId: "starter-fr-female",
      }),
    });

    const res = await handlePlaygroundPreview(req, {
      db: {} as never,
      elevenlabsApiKey: "el-test-key",
      openaiApiKey: "",
      fetchFn: fetchMock as unknown as typeof fetch,
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      audioDataUrl?: string;
      mode: string;
    };
    expect(data.mode).toBe("elevenlabs");
    expect(data.audioDataUrl).toMatch(/^data:audio\/mpeg;base64,/);
  });

  it("returns speech_synthesis fallback if no TTS key is set", async () => {
    const req = new Request("http://localhost/api/playground/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workspaceId: WS_ID,
        userId: "user-1",
        text: "Testing browser speech fallback.",
        language: "en",
      }),
    });

    const res = await handlePlaygroundPreview(req, {
      db: {} as never,
      elevenlabsApiKey: "",
      openaiApiKey: "",
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { mode: string };
    expect(data.mode).toBe("speech_synthesis");
  });

  it("translates custom input into the selected voice language before synthesizing", async () => {
    const fetchMock = jest.fn(async (url: string) => {
      if (url.includes("api.openai.com")) {
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: "你好世界" } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(Uint8Array.from([1, 2, 3]), {
        status: 200,
        headers: { "Content-Type": "audio/mpeg" },
      });
    });

    const req = new Request("http://localhost/api/playground/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        workspaceId: WS_ID,
        userId: "user-1",
        text: "Bonjour tout le monde",
        voiceId: "starter-zh-female",
      }),
    });

    const res = await handlePlaygroundPreview(req, {
      db: {} as never,
      elevenlabsApiKey: "el-test-key",
      openaiApiKey: "oa-test-key",
      fetchFn: fetchMock as unknown as typeof fetch,
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { text: string; language: string };
    expect(data.language).toBe("zh");
    expect(data.text).toBe("你好世界");
  });
});
