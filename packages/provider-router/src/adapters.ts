import { fetchWithBoundedRetry, type FetchLike } from "./http-retry";
import type {
  AvatarProvider,
  AvatarRenderInput,
  CharacterImageInput,
  CharacterImageProvider,
  ProviderTier,
  VoiceProvider,
  VoiceSynthesisInput,
} from "./index";

export interface AdapterHttpOptions {
  apiKey?: string;
  endpointUrl?: string;
  fetchFn?: FetchLike;
  backoffMs?: number;
}

export interface ElevenLabsCloneInput {
  name: string;
  sampleUrl: string;
  description?: string;
}

export async function extractModalFrame(
  input:
    | string
    | { videoUrl: string; frameSec?: number; bgColor?: string; bgImageUrl?: string; blurBg?: boolean },
  opts: AdapterHttpOptions = {},
): Promise<{ imageUrl: string } | null> {
  const endpoint = opts.endpointUrl ?? process.env.MODAL_ENDPOINT_URL;
  const token = opts.apiKey ?? process.env.MODAL_API_TOKEN;
  if (!endpoint) return null;

  const payload =
    typeof input === "string"
      ? { videoUrl: input }
      : {
          videoUrl: input.videoUrl,
          frameSec: input.frameSec ?? 1.0,
          bgColor: input.bgColor,
          bgImageUrl: input.bgImageUrl,
          blurBg: input.blurBg ?? true,
        };

  const res = await fetchWithBoundedRetry(
    `${endpoint.replace(/\/$/, "")}/extract-frame`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    },
    { fetchFn: opts.fetchFn, backoffMs: opts.backoffMs },
  );
  const data = (await res.json()) as { imageUrl?: string };
  return data.imageUrl ? { imageUrl: data.imageUrl } : null;
}

export async function extractModalAudio(
  videoUrl: string,
  opts: AdapterHttpOptions = {},
): Promise<{ audioUrl: string } | null> {
  const endpoint = opts.endpointUrl ?? process.env.MODAL_ENDPOINT_URL;
  const token = opts.apiKey ?? process.env.MODAL_API_TOKEN;
  if (!endpoint) return null;

  const res = await fetchWithBoundedRetry(
    `${endpoint.replace(/\/$/, "")}/extract-audio`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ videoUrl }),
    },
    { fetchFn: opts.fetchFn, backoffMs: opts.backoffMs },
  );
  const data = (await res.json()) as { audioUrl?: string };
  return data.audioUrl ? { audioUrl: data.audioUrl } : null;
}

export async function cloneElevenLabsVoice(
  input: ElevenLabsCloneInput,
  opts: AdapterHttpOptions = {},
): Promise<{ voiceId: string } | null> {
  const apiKey = opts.apiKey ?? process.env.ELEVENLABS_API_KEY;
  if (!apiKey) return null;

  const fetchImpl = opts.fetchFn ?? fetch;
  const sampleRes = await fetchImpl(input.sampleUrl);
  if (!sampleRes.ok) {
    throw new Error(`Failed to fetch voice sample: HTTP ${sampleRes.status}`);
  }
  const sampleBuf = await sampleRes.arrayBuffer();
  const sampleType = sampleRes.headers.get("content-type") || "audio/mpeg";
  const ext = sampleType.includes("mp4") ? "mp4" : sampleType.includes("wav") ? "wav" : "mp3";

  const form = new FormData();
  form.append("name", input.name.slice(0, 80));
  form.append("remove_background_noise", "true");
  if (input.description) {
    form.append("description", input.description);
  }
  form.append("files", new Blob([sampleBuf], { type: sampleType }), `sample.${ext}`);

  const res = await fetchWithBoundedRetry(
    "https://api.elevenlabs.io/v1/voices/add",
    {
      method: "POST",
      headers: {
        "xi-api-key": apiKey,
      },
      body: form,
    },
    { fetchFn: opts.fetchFn, backoffMs: opts.backoffMs },
  );
  const data = (await res.json().catch(() => ({}))) as { voice_id?: string };
  return data.voice_id ? { voiceId: data.voice_id } : null;
}

export class HttpElevenLabsVoiceProvider implements VoiceProvider {
  readonly id = "elevenlabs";
  readonly tier: ProviderTier = "premium";

  constructor(private readonly opts: AdapterHttpOptions = {}) {}

  async synthesize(input: VoiceSynthesisInput) {
    const apiKey = this.opts.apiKey ?? process.env.ELEVENLABS_API_KEY;
    if (!apiKey) {
      const approxMs = Math.max(1500, input.text.length * 65);
      return {
        audioUrl: `https://r2.sceneflow.local/audio/elevenlabs-${input.language}-${Date.now()}.mp3`,
        durationMs: approxMs,
      };
    }

    const rawRef = input.voiceRefUrl?.trim();
    const voiceId =
      rawRef && !/^https?:\/\//i.test(rawRef) ? rawRef : "21m00Tcm4TlvDq8ikWAM";

    const res = await fetchWithBoundedRetry(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
          "xi-api-key": apiKey,
        },
        body: JSON.stringify({
          text: input.text,
          model_id: "eleven_multilingual_v2",
          ...(input.voiceSettings ? { voice_settings: input.voiceSettings } : {}),
        }),
      },
      { fetchFn: this.opts.fetchFn, backoffMs: this.opts.backoffMs },
    );

    const contentType = res.headers.get("content-type") ?? "";
    if (contentType.includes("audio/") || contentType.includes("octet-stream")) {
      const audioBuf = Buffer.from(await res.arrayBuffer());
      const dataUrl = `data:audio/mpeg;base64,${audioBuf.toString("base64")}`;
      return {
        audioUrl: dataUrl,
        durationMs: Math.max(1500, input.text.length * 65),
      };
    }

    const data = (await res.json().catch(() => ({}))) as { audioUrl?: string };
    return {
      audioUrl: data.audioUrl ?? `https://r2.sceneflow.local/audio/elevenlabs-${input.language}-${Date.now()}.mp3`,
      durationMs: Math.max(1500, input.text.length * 65),
    };
  }
}

export class HttpHeyGenAvatarProvider implements AvatarProvider {
  readonly id = "heygen-avatar-iii";
  readonly tier: ProviderTier = "premium";

  constructor(private readonly opts: AdapterHttpOptions = {}) {}

  private async createPhotoAvatar(
    apiKey: string,
    imageUrl: string,
    onCreated?: (avatarId: string) => Promise<void> | void,
  ): Promise<string | undefined> {
    const avatarRes = await fetchWithBoundedRetry(
      "https://api.heygen.com/v3/avatars",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Api-Key": apiKey,
        },
        body: JSON.stringify({
          type: "photo",
          name: `SceneFlow Avatar ${Date.now()}`,
          file: {
            type: "url",
            url: imageUrl,
          },
        }),
      },
      { fetchFn: this.opts.fetchFn, backoffMs: this.opts.backoffMs },
    );
    const avatarData = (await avatarRes.json().catch(() => ({}))) as {
      id?: string;
      data?: {
        id?: string;
        avatar_id?: string;
        avatar_item?: { id?: string };
        avatar_group?: { id?: string };
      };
    };
    const rawCreatedId =
      avatarData.id ??
      avatarData.data?.avatar_item?.id ??
      avatarData.data?.avatar_group?.id ??
      avatarData.data?.id ??
      avatarData.data?.avatar_id;
    const createdId = typeof rawCreatedId === "string" ? rawCreatedId.trim() : "";
    if (!createdId || /^https?:\/\//i.test(createdId)) {
      return undefined;
    }
    try {
      await onCreated?.(createdId);
    } catch (err) {
      console.warn(
        "[heygen] onExternalAvatarCreated persistence warning:",
        err instanceof Error ? err.message : err,
      );
    }
    return createdId;
  }

  private async postHeyGenVideo(
    apiKey: string,
    avatarId: string,
    audioUrl: string,
    allowPropagationRetries: boolean,
  ): Promise<{ res: Response | null; notFoundError: Error | null }> {
    const videoBody = JSON.stringify({
      type: "avatar",
      avatar_id: avatarId,
      audio_url: audioUrl,
      resolution: "720p",
      aspect_ratio: "9:16",
    });
    const maxAttempts = allowPropagationRetries ? 6 : 1;
    let lastNotFound: Error | null = null;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (attempt > 0 && this.opts.backoffMs !== 0) {
        await new Promise((r) => setTimeout(r, 3000));
      }
      try {
        const candidate = await fetchWithBoundedRetry(
          "https://api.heygen.com/v3/videos",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Api-Key": apiKey,
            },
            body: videoBody,
          },
          { fetchFn: this.opts.fetchFn, backoffMs: this.opts.backoffMs },
        );
        return { res: candidate, notFoundError: null };
      } catch (err) {
        const isNotFound = err instanceof Error && err.message.includes("404");
        const isConflict = err instanceof Error && err.message.includes("409");
        if (!allowPropagationRetries && isNotFound) {
          lastNotFound = err;
          return { res: null, notFoundError: lastNotFound };
        }
        if (attempt < maxAttempts - 1 && (isNotFound || isConflict)) {
          continue;
        }
        throw err;
      }
    }
    return { res: null, notFoundError: lastNotFound };
  }

  async renderTalkingHead(input: AvatarRenderInput) {
    const apiKey = this.opts.apiKey ?? process.env.HEYGEN_API_KEY;
    if (!apiKey) {
      return { videoUrl: `https://r2.sceneflow.local/video/heygen-${Date.now()}.mp4` };
    }

    const fetchImpl = this.opts.fetchFn ?? fetch;
    const cachedId = input.externalAvatarId?.trim();
    const isHttpPortrait = /^https?:\/\//i.test(input.characterBaseImageUrl);

    // 1. Reuse cached HeyGen avatar ID when available; otherwise register Photo Avatar via HeyGen v3/avatars
    let avatarId = cachedId || input.characterBaseImageUrl;
    let usedCachedId = Boolean(cachedId);
    if (!usedCachedId && isHttpPortrait) {
      const createdId = await this.createPhotoAvatar(
        apiKey,
        input.characterBaseImageUrl,
        input.onExternalAvatarCreated,
      );
      if (createdId) {
        avatarId = createdId;
      }
    }

    // 2. Start HeyGen v3 video generation; if a cached ID returns 404 (stale/deleted), recreate once
    let { res, notFoundError } = await this.postHeyGenVideo(
      apiKey,
      avatarId,
      input.audioUrl,
      !usedCachedId,
    );
    if (!res && usedCachedId && notFoundError && isHttpPortrait) {
      const recreatedId = await this.createPhotoAvatar(
        apiKey,
        input.characterBaseImageUrl,
        input.onExternalAvatarCreated,
      );
      if (recreatedId) {
        avatarId = recreatedId;
        usedCachedId = false;
        const retryResult = await this.postHeyGenVideo(apiKey, avatarId, input.audioUrl, true);
        res = retryResult.res;
      }
    }
    if (!res) {
      throw notFoundError ?? new Error("HeyGen /v3/videos failed after avatar propagation retries");
    }

    const resolvedExternalId =
      avatarId && !/^https?:\/\//i.test(avatarId) ? avatarId : undefined;
    const withExternalId = (videoUrl: string) => ({
      videoUrl,
      ...(resolvedExternalId ? { externalAvatarId: resolvedExternalId } : {}),
    });

    const data = (await res.json().catch(() => ({}))) as {
      id?: string;
      video_url?: string;
      data?: { video_id?: string; id?: string; video_url?: string };
      videoUrl?: string;
    };
    if (data.videoUrl || data.video_url || data.data?.video_url) {
      return withExternalId((data.videoUrl ?? data.video_url ?? data.data?.video_url)!);
    }

    const videoId = data.id ?? data.data?.video_id ?? data.data?.id;
    if (!videoId) {
      return withExternalId(`https://r2.sceneflow.local/video/heygen-${Date.now()}.mp4`);
    }

    // 3. Poll HeyGen status until completed
    const pollIntervalMs = this.opts.backoffMs === 0 ? 0 : 4000;
    const maxPolls = 24;
    for (let attempt = 0; attempt < maxPolls; attempt++) {
      if (pollIntervalMs > 0) {
        await new Promise((r) => setTimeout(r, pollIntervalMs));
      }
      let statusRes = await fetchImpl(
        `https://api.heygen.com/v3/videos/${encodeURIComponent(videoId)}`,
        {
          method: "GET",
          headers: { "X-Api-Key": apiKey },
        },
      );
      if (statusRes.status === 404) {
        statusRes = await fetchImpl(
          `https://api.heygen.com/v1/video_status.get?video_id=${encodeURIComponent(videoId)}`,
          {
            method: "GET",
            headers: { "X-Api-Key": apiKey },
          },
        );
      }
      const statusData = (await statusRes.json().catch(() => ({}))) as {
        status?: string;
        video_url?: string;
        error?: string;
        data?: { status?: string; video_url?: string; error?: string };
      };
      const jobStatus = statusData.status ?? statusData.data?.status;
      const jobVideoUrl = statusData.video_url ?? statusData.data?.video_url;
      const jobError = statusData.error ?? statusData.data?.error;
      if (jobStatus === "completed" && jobVideoUrl) {
        return withExternalId(jobVideoUrl);
      }
      if (jobStatus === "failed") {
        throw new Error(jobError ?? "HeyGen video generation failed");
      }
    }

    return withExternalId(`https://r2.sceneflow.local/video/heygen-${videoId}.mp4`);
  }
}

export class HttpModalVoiceProvider implements VoiceProvider {
  readonly id = "kokoro-fish-cosyvoice2";
  readonly tier: ProviderTier = "open_source";

  constructor(private readonly opts: AdapterHttpOptions = {}) {}

  async synthesize(input: VoiceSynthesisInput) {
    const endpoint = this.opts.endpointUrl ?? process.env.MODAL_ENDPOINT_URL;
    const token = this.opts.apiKey ?? process.env.MODAL_API_TOKEN;
    const approxMs = Math.max(1500, input.text.length * 65);
    if (!endpoint) {
      return {
        audioUrl: `https://r2.sceneflow.local/audio/${input.language}-${Date.now()}.wav`,
        durationMs: approxMs,
      };
    }

    try {
      const res = await fetchWithBoundedRetry(
        `${endpoint.replace(/\/$/, "")}/tts`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(input),
        },
        { fetchFn: this.opts.fetchFn, backoffMs: this.opts.backoffMs },
      );
      const data = (await res.json()) as { audioUrl?: string; durationMs?: number };
      return {
        audioUrl: data.audioUrl ?? `https://r2.sceneflow.local/audio/${input.language}-${Date.now()}.wav`,
        durationMs: data.durationMs ?? approxMs,
      };
    } catch (err) {
      if (process.env.ELEVENLABS_API_KEY) {
        return new HttpElevenLabsVoiceProvider({
          fetchFn: this.opts.fetchFn,
          backoffMs: this.opts.backoffMs,
        }).synthesize(input);
      }
      throw err;
    }
  }
}

export class HttpModalAvatarProvider implements AvatarProvider {
  readonly id = "echomimic-hallo2-serverless";
  readonly tier: ProviderTier = "open_source";

  constructor(private readonly opts: AdapterHttpOptions = {}) {}

  async renderTalkingHead(input: AvatarRenderInput) {
    const endpoint = this.opts.endpointUrl ?? process.env.MODAL_ENDPOINT_URL;
    const token = this.opts.apiKey ?? process.env.MODAL_API_TOKEN;
    if (!endpoint) {
      return { videoUrl: `https://r2.sceneflow.local/video/${Date.now()}.mp4` };
    }

    const res = await fetchWithBoundedRetry(
      `${endpoint.replace(/\/$/, "")}/lip-sync`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(input),
      },
      { fetchFn: this.opts.fetchFn, backoffMs: this.opts.backoffMs },
    );
    const data = (await res.json()) as { videoUrl?: string };
    return {
      videoUrl: data.videoUrl ?? `https://r2.sceneflow.local/video/${Date.now()}.mp4`,
    };
  }
}

export async function concatModalVideos(
  videoUrls: string[],
  opts: AdapterHttpOptions = {},
): Promise<{ videoUrl: string } | null> {
  const endpoint = opts.endpointUrl ?? process.env.MODAL_ENDPOINT_URL;
  const token = opts.apiKey ?? process.env.MODAL_API_TOKEN;
  if (!endpoint || videoUrls.length < 2) return null;

  const res = await fetchWithBoundedRetry(
    `${endpoint.replace(/\/$/, "")}/concat`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ videoUrls }),
    },
    { fetchFn: opts.fetchFn, backoffMs: opts.backoffMs },
  );
  const data = (await res.json()) as { videoUrl?: string };
  return data.videoUrl ? { videoUrl: data.videoUrl } : null;
}

export interface ComposeVideoPayload {
  baseVideoUrl: string;
  brollTracks: Array<{
    url: string;
    mediaType?: "video" | "image";
    startMs: number;
    endMs: number;
    fit?: "contain" | "cover";
    audioMode?: "mute" | "duck_20db" | "original_only";
    showAvatarMedallion?: boolean;
    startOffsetSec?: number;
  }>;
  captionStyle?: {
    size?: "S" | "M" | "L" | "XL";
    xPct?: number;
    yPct?: number;
  };
  citations: Array<{
    sourceTitle: string;
    startMs: number;
    endMs: number;
    verified?: boolean;
  }>;
  words: Array<{
    word: string;
    startMs: number;
    endMs: number;
  }>;
}

export async function composeModalVideo(
  payload: ComposeVideoPayload,
  opts: AdapterHttpOptions = {},
): Promise<{ videoUrl: string } | null> {
  const endpoint = opts.endpointUrl ?? process.env.MODAL_ENDPOINT_URL;
  const token = opts.apiKey ?? process.env.MODAL_API_TOKEN;
  if (!endpoint) return null;

  const res = await fetchWithBoundedRetry(
    `${endpoint.replace(/\/$/, "")}/compose`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    },
    { fetchFn: opts.fetchFn, backoffMs: opts.backoffMs },
  );
  const data = (await res.json()) as { videoUrl?: string };
  return data.videoUrl ? { videoUrl: data.videoUrl } : null;
}

export class HttpModalCharacterImageProvider implements CharacterImageProvider {
  readonly id = "flux-pulid-serverless";
  readonly tier: ProviderTier = "open_source";

  constructor(private readonly opts: AdapterHttpOptions = {}) {}

  async generateCharacterSheet(input: CharacterImageInput) {
    const endpoint = this.opts.endpointUrl ?? process.env.MODAL_ENDPOINT_URL;
    const token = this.opts.apiKey ?? process.env.MODAL_API_TOKEN;
    if (!endpoint) {
      const slug = encodeURIComponent(input.prompt.slice(0, 24).toLowerCase().replace(/\s+/g, "-"));
      return {
        baseImageUrl: `https://r2.sceneflow.local/characters/${slug}-${Date.now()}.png`,
        pulidEmbeddingRef: `pulid_${Date.now()}`,
      };
    }

    const res = await fetchWithBoundedRetry(
      `${endpoint.replace(/\/$/, "")}/character-sheet`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(input),
      },
      { fetchFn: this.opts.fetchFn, backoffMs: this.opts.backoffMs },
    );
    const data = (await res.json()) as { baseImageUrl: string; pulidEmbeddingRef: string };
    return data;
  }
}

export class HttpOpenRouterLlmProvider {
  constructor(private readonly opts: AdapterHttpOptions = {}) {}

  async complete(input: { model: string; systemPrompt: string; userPrompt: string }): Promise<string> {
    const apiKey = this.opts.apiKey ?? process.env.OPENROUTER_API_KEY;
    if (!apiKey) {
      return JSON.stringify({ fallback: true, model: input.model });
    }

    const res = await fetchWithBoundedRetry(
      "https://openrouter.ai/api/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: input.model,
          messages: [
            { role: "system", content: input.systemPrompt },
            { role: "user", content: input.userPrompt },
          ],
        }),
      },
      { fetchFn: this.opts.fetchFn, backoffMs: this.opts.backoffMs },
    );
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return data.choices?.[0]?.message?.content ?? "";
  }
}
