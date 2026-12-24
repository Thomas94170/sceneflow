import {
  HttpElevenLabsVoiceProvider,
  HttpHeyGenAvatarProvider,
  HttpOpenRouterLlmProvider,
  PlanUpgradeRequiredError,
  resolvePlanExecutionPolicy,
} from "./index";

describe("Ticket 16 — Plan Policy, Real HTTP Adapters & Bounded Retries", () => {
  it("enforces Starter vs Growth vs Agency plan gating and 2x HeyGen multiplier", () => {
    const starterPolicy = resolvePlanExecutionPolicy({ planTier: "starter" });
    expect(starterPolicy.voiceTier).toBe("open_source");
    expect(starterPolicy.creditMultiplier).toBe(1);
    expect(starterPolicy.llmModel).toBe("google/gemini-2.5-flash");

    expect(() =>
      resolvePlanExecutionPolicy({ planTier: "starter", requestedAvatarEngine: "heygen" }),
    ).toThrow(PlanUpgradeRequiredError);

    expect(() =>
      resolvePlanExecutionPolicy({ planTier: "starter", requestedVoiceEngine: "elevenlabs" }),
    ).toThrow(PlanUpgradeRequiredError);

    const growthEleven = resolvePlanExecutionPolicy({
      planTier: "growth",
      requestedVoiceEngine: "elevenlabs",
      requestedAvatarEngine: "open_source",
    });
    expect(growthEleven.voiceTier).toBe("premium");
    expect(growthEleven.creditMultiplier).toBe(1);

    const growthHeygen = resolvePlanExecutionPolicy({
      planTier: "growth",
      requestedVoiceEngine: "elevenlabs",
      requestedAvatarEngine: "heygen",
    });
    expect(growthHeygen.avatarTier).toBe("premium");
    expect(growthHeygen.creditMultiplier).toBe(2);

    const agencyByok = resolvePlanExecutionPolicy({
      planTier: "agency",
      requestedVoiceEngine: "elevenlabs",
      requestedAvatarEngine: "heygen",
      byokKeys: { heygenApiKey: "hg_byok_123" },
    });
    expect(agencyByok.usingByok).toBe(true);
    expect(agencyByok.creditMultiplier).toBe(2);
  });

  it("retries transient 503 up to 3 attempts on HeyGen and stops immediately (0 retries) on 401", async () => {
    let calls = 0;
    const flakyFetch = async () => {
      calls += 1;
      if (calls < 3) {
        return new Response("Service Unavailable", { status: 503 });
      }
      return new Response(JSON.stringify({ data: { video_url: "https://heygen.cdn/out.mp4" } }), {
        status: 200,
      });
    };

    const heygen = new HttpHeyGenAvatarProvider({ apiKey: "test_key", fetchFn: flakyFetch, backoffMs: 0 });
    const out = await heygen.renderTalkingHead({
      characterBaseImageUrl: "https://r2.local/char.png",
      audioUrl: "https://r2.local/audio.wav",
    });
    expect(calls).toBe(3);
    expect(out.videoUrl).toBe("https://heygen.cdn/out.mp4");

    let authCalls = 0;
    const authFailFetch = async () => {
      authCalls += 1;
      return new Response("Unauthorized", { status: 401 });
    };
    const eleven = new HttpElevenLabsVoiceProvider({ apiKey: "bad_key", fetchFn: authFailFetch, backoffMs: 0 });
    await expect(eleven.synthesize({ text: "Hello", language: "en" })).rejects.toThrow("HTTP 401");
    expect(authCalls).toBe(1);
  });

  it("routes OpenRouter completions cleanly", async () => {
    const llm = new HttpOpenRouterLlmProvider({
      apiKey: "or_key",
      fetchFn: async (_url, init) => {
        const body = JSON.parse(String(init?.body)) as { model: string };
        return new Response(
          JSON.stringify({ choices: [{ message: { content: `model:${body.model}` } }] }),
          { status: 200 },
        );
      },
    });
    const res = await llm.complete({
      model: "anthropic/claude-3.7-sonnet",
      systemPrompt: "sys",
      userPrompt: "usr",
    });
    expect(res).toBe("model:anthropic/claude-3.7-sonnet");
  });
});
