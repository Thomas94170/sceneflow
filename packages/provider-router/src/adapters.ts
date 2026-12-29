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
  videoUrl: string,
  opts: AdapterHttpOptions = {},
): Promise<{ imageUrl: string } | null> {
  const endpoint = opts.endpointUrl ?? process.env.MODAL_ENDPOINT_URL;
  const token = opts.apiKey ?? process.env.MODAL_API_TOKEN;
  if (!endpoint) return null;

  const res = await fetchWithBoundedRetry(
    `${endpoint.replace(/\/$/, "")}/extract-frame`,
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

  async renderTalkingHead(input: AvatarRenderInput) {
    const apiKey = this.opts.apiKey ?? process.env.HEYGEN_API_KEY;
    if (!apiKey) {
      return { videoUrl: `https://r2.sceneflow.local/video/heygen-${Date.now()}.mp4` };
    }

    const fetchImpl = this.opts.fetchFn ?? fetch;

    // 1. Upload portrait image to HeyGen talking_photo
    let talkingPhotoId = input.characterBaseImageUrl;
    if (/^https?:\/\//i.test(input.characterBaseImageUrl)) {
      const imgRes = await fetchWithBoundedRetry(
        input.characterBaseImageUrl,
        { method: "GET" },
        { fetchFn: this.opts.fetchFn, backoffMs: this.opts.backoffMs },
      );
      const imgBuf = await imgRes.arrayBuffer();
      const imgType = imgRes.headers.get("content-type") || "image/jpeg";
      const uploadRes = await fetchWithBoundedRetry(
        "https://upload.heygen.com/v1/talking_photo",
        {
          method: "POST",
          headers: {
            "Content-Type": imgType,
            "X-Api-Key": apiKey,
          },
          body: imgBuf,
        },
        { fetchFn: this.opts.fetchFn, backoffMs: this.opts.backoffMs },
      );
      const uploadData = (await uploadRes.json().catch(() => ({}))) as {
        data?: { talking_photo_id?: string };
      };
      if (uploadData.data?.talking_photo_id) {
        talkingPhotoId = uploadData.data.talking_photo_id;
      }
    }

    // 2. Start HeyGen v2 video generation
    const res = await fetchWithBoundedRetry(
      "https://api.heygen.com/v2/video/generate",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Api-Key": apiKey,
        },
        body: JSON.stringify({
          video_inputs: [
            {
              character: {
                type: "talking_photo",
                talking_photo_id: talkingPhotoId,
              },
              voice: {
                type: "audio",
                audio_url: input.audioUrl,
              },
            },
          ],
          dimension: { width: 720, height: 1280 },
        }),
      },
      { fetchFn: this.opts.fetchFn, backoffMs: this.opts.backoffMs },
    );

    const data = (await res.json().catch(() => ({}))) as {
      data?: { video_id?: string; video_url?: string };
      videoUrl?: string;
    };
    if (data.videoUrl || data.data?.video_url) {
      return { videoUrl: (data.videoUrl ?? data.data?.video_url)! };
    }

    const videoId = data.data?.video_id;
    if (!videoId) {
      return { videoUrl: `https://r2.sceneflow.local/video/heygen-${Date.now()}.mp4` };
    }

    // 3. Poll HeyGen status until completed
    const pollIntervalMs = this.opts.backoffMs === 0 ? 0 : 4000;
    const maxPolls = 24;
    for (let attempt = 0; attempt < maxPolls; attempt++) {
      if (pollIntervalMs > 0) {
        await new Promise((r) => setTimeout(r, pollIntervalMs));
      }
      const statusRes = await fetchImpl(
        `https://api.heygen.com/v1/video_status.get?video_id=${encodeURIComponent(videoId)}`,
        {
          method: "GET",
          headers: { "X-Api-Key": apiKey },
        },
      );
      const statusData = (await statusRes.json().catch(() => ({}))) as {
        data?: { status?: string; video_url?: string; error?: string };
      };
      if (statusData.data?.status === "completed" && statusData.data.video_url) {
        return { videoUrl: statusData.data.video_url };
      }
      if (statusData.data?.status === "failed") {
        throw new Error(statusData.data.error ?? "HeyGen video generation failed");
      }
    }

    return {
      videoUrl: `https://r2.sceneflow.local/video/heygen-${videoId}.mp4`,
    };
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
