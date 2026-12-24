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

export class ProviderRouter {
  constructor(
    private readonly voiceProviders: VoiceProvider[],
    private readonly avatarProviders: AvatarProvider[],
    private readonly searchProviders: SearchProvider[],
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

  getSearchProvider(): SearchProvider {
    const match = this.searchProviders[0];
    if (!match) throw new Error("No SearchProvider registered");
    return match;
  }
}
