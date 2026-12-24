import { createDefaultProviderRouter, ProviderRouter, type VoiceProvider, type AvatarProvider, type SearchProvider } from "./index";

const mockVoiceOS: VoiceProvider = {
  id: "kokoro",
  tier: "open_source",
  synthesize: async () => ({ audioUrl: "https://r2.example.com/os.wav", durationMs: 3000 }),
};

const mockVoicePremium: VoiceProvider = {
  id: "elevenlabs",
  tier: "premium",
  synthesize: async () => ({ audioUrl: "https://r2.example.com/pro.mp3", durationMs: 3000 }),
};

const mockAvatarOS: AvatarProvider = {
  id: "echomimic",
  tier: "open_source",
  renderTalkingHead: async () => ({ videoUrl: "https://r2.example.com/head.mp4" }),
};

const mockSearch: SearchProvider = {
  id: "brave",
  search: async () => [],
};

describe("ProviderRouter", () => {
  const router = new ProviderRouter([mockVoiceOS, mockVoicePremium], [mockAvatarOS], [mockSearch]);

  it("routes to open_source by default and premium when requested", () => {
    expect(router.getVoiceProvider().id).toBe("kokoro");
    expect(router.getVoiceProvider("premium").id).toBe("elevenlabs");
  });

  it("falls back to available provider if preferred tier is not registered", () => {
    expect(router.getAvatarProvider("premium").id).toBe("echomimic");
  });

  it("provides Flux+PuLID and multilingual voice providers in createDefaultProviderRouter", async () => {
    const defaultRouter = createDefaultProviderRouter();
    expect(defaultRouter.getVoiceProvider("open_source").id).toBe("kokoro-fish-cosyvoice2");
    expect(defaultRouter.getVoiceProvider("premium").id).toBe("elevenlabs");

    const sheet = await defaultRouter
      .getCharacterImageProvider("open_source")
      .generateCharacterSheet({ prompt: "News anchor" });
    expect(sheet.baseImageUrl).toContain("characters/");
    expect(sheet.pulidEmbeddingRef).toContain("pulid_");
  });
});
