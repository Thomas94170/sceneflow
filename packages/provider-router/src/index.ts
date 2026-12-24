export type ProviderTier = "open_source" | "premium";

export interface VoiceSynthesisInput {
  text: string;
  language: string;
  voiceRefUrl?: string;
}

export interface VoiceProvider {
  readonly id: string;
  readonly tier: ProviderTier;
  synthesize(input: VoiceSynthesisInput): Promise<{ audioUrl: string; durationMs: number }>;
}

export interface CharacterImageInput {
  prompt: string;
  style?: string;
}

export interface CharacterImageProvider {
  readonly id: string;
  readonly tier: ProviderTier;
  generateCharacterSheet(input: CharacterImageInput): Promise<{
    baseImageUrl: string;
    pulidEmbeddingRef: string;
  }>;
}

export interface AvatarRenderInput {
  characterBaseImageUrl: string;
  pulidEmbeddingRef?: string;
  audioUrl: string;
}

export interface AvatarProvider {
  readonly id: string;
  readonly tier: ProviderTier;
  renderTalkingHead(input: AvatarRenderInput): Promise<{ videoUrl: string }>;
}

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface SearchProvider {
  readonly id: string;
  search(query: string, limit?: number): Promise<SearchResult[]>;
}

export class ServerlessFluxPulidProvider implements CharacterImageProvider {
  readonly id = "flux-pulid-serverless";
  readonly tier: ProviderTier = "open_source";

  async generateCharacterSheet(input: CharacterImageInput) {
    const slug = encodeURIComponent(input.prompt.slice(0, 24).toLowerCase().replace(/\s+/g, "-"));
    return {
      baseImageUrl: `https://r2.sceneflow.local/characters/${slug}-${Date.now()}.png`,
      pulidEmbeddingRef: `pulid_${Date.now()}`,
    };
  }
}

export class ServerlessMultilingualVoiceProvider implements VoiceProvider {
  readonly id = "kokoro-fish-cosyvoice2";
  readonly tier: ProviderTier = "open_source";

  async synthesize(input: VoiceSynthesisInput) {
    const approxMs = Math.max(1500, input.text.length * 65);
    return {
      audioUrl: `https://r2.sceneflow.local/audio/${input.language}-${Date.now()}.wav`,
      durationMs: approxMs,
    };
  }
}

export class ElevenLabsVoiceProvider implements VoiceProvider {
  readonly id = "elevenlabs";
  readonly tier: ProviderTier = "premium";

  async synthesize(input: VoiceSynthesisInput) {
    const approxMs = Math.max(1500, input.text.length * 65);
    return {
      audioUrl: `https://r2.sceneflow.local/audio/elevenlabs-${input.language}-${Date.now()}.mp3`,
      durationMs: approxMs,
    };
  }
}

export class ProviderRouter {
  constructor(
    private readonly voiceProviders: VoiceProvider[],
    private readonly avatarProviders: AvatarProvider[],
    private readonly searchProviders: SearchProvider[],
    private readonly characterImageProviders: CharacterImageProvider[] = [new ServerlessFluxPulidProvider()],
  ) {}

  getVoiceProvider(preferredTier: ProviderTier = "open_source"): VoiceProvider {
    const match = this.voiceProviders.find((p) => p.tier === preferredTier) ?? this.voiceProviders[0];
    if (!match) throw new Error("No VoiceProvider registered");
    return match;
  }

  getAvatarProvider(preferredTier: ProviderTier = "open_source"): AvatarProvider {
    const match = this.avatarProviders.find((p) => p.tier === preferredTier) ?? this.avatarProviders[0];
    if (!match) throw new Error("No AvatarProvider registered");
    return match;
  }

  getCharacterImageProvider(preferredTier: ProviderTier = "open_source"): CharacterImageProvider {
    const match =
      this.characterImageProviders.find((p) => p.tier === preferredTier) ?? this.characterImageProviders[0];
    if (!match) throw new Error("No CharacterImageProvider registered");
    return match;
  }

  getSearchProvider(): SearchProvider {
    const match = this.searchProviders[0];
    if (!match) throw new Error("No SearchProvider registered");
    return match;
  }
}

export function createDefaultProviderRouter(): ProviderRouter {
  return new ProviderRouter(
    [new ServerlessMultilingualVoiceProvider(), new ElevenLabsVoiceProvider()],
    [
      {
        id: "echomimic-hallo2-serverless",
        tier: "open_source",
        renderTalkingHead: async () => ({ videoUrl: `https://r2.sceneflow.local/video/${Date.now()}.mp4` }),
      },
    ],
    [{ id: "brave-search", search: async () => [] }],
    [new ServerlessFluxPulidProvider()],
  );
}
