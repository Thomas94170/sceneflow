export type ProviderTier = "open_source" | "premium";

export interface VoiceSynthesisInput {
  text: string;
  language: string;
  voiceRefUrl?: string;
  voiceSettings?: {
    stability: number;
    similarity_boost: number;
    style?: number;
  };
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
  referenceVideoUrl?: string;
  pulidEmbeddingRef?: string;
  audioUrl: string;
  targetDurationSec?: number;
  externalAvatarId?: string;
  onExternalAvatarCreated?: (avatarId: string) => Promise<void> | void;
}

export interface AvatarRenderOutput {
  videoUrl: string;
  externalAvatarId?: string;
}

export interface AvatarProvider {
  readonly id: string;
  readonly tier: ProviderTier;
  renderTalkingHead(input: AvatarRenderInput): Promise<AvatarRenderOutput>;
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

type FetchLike = (
  input: string,
  init?: { headers?: Record<string, string> },
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

export class BraveSearchProvider implements SearchProvider {
  readonly id = "brave-search";
  private readonly apiKey: string | undefined;

  constructor(apiKey?: string) {
    const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
    this.apiKey = apiKey ?? env?.BRAVE_SEARCH_API_KEY;
  }

  async search(query: string, limit = 1): Promise<SearchResult[]> {
    if (!this.apiKey) return [];
    const fetchFn = (globalThis as { fetch?: FetchLike }).fetch;
    if (!fetchFn) return [];
    const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${limit}`;
    const res = await fetchFn(url, {
      headers: {
        Accept: "application/json",
        "X-Subscription-Token": this.apiKey,
      },
    });
    if (!res.ok) {
      const err = new Error(`Brave Search error: ${res.status}`) as Error & { statusCode?: number };
      err.statusCode = res.status;
      throw err;
    }
    const data = (await res.json()) as {
      web?: { results?: Array<{ title?: string; url?: string; description?: string }> };
    };
    return (data.web?.results ?? [])
      .filter((r) => Boolean(r.url))
      .map((r) => ({
        title: r.title ?? r.url!,
        url: r.url!,
        snippet: r.description ?? "",
      }));
  }
}

import {
  HttpElevenLabsVoiceProvider,
  HttpHeyGenAvatarProvider,
  HttpModalAvatarProvider,
  HttpModalCharacterImageProvider,
  HttpModalVoiceProvider,
} from "./adapters";

export * from "./http-retry";
export * from "./adapters";
export * from "./plan-policy";

export function createDefaultProviderRouter(): ProviderRouter {
  return new ProviderRouter(
    [new HttpModalVoiceProvider(), new HttpElevenLabsVoiceProvider()],
    [new HttpModalAvatarProvider(), new HttpHeyGenAvatarProvider()],
    [new BraveSearchProvider()],
    [new HttpModalCharacterImageProvider()],
  );
}
