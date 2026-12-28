import { VOICE_LANGUAGE_LABELS, type VoiceLanguage } from "./starter-voices";

export interface AiShotPlan {
  kind: "face_cam" | "broll_ai_image";
  spokenText: string;
  visualPrompt?: string;
}

export interface AiBriefInput {
  briefText: string;
  sourceUrl?: string;
  appId?: string;
  language?: VoiceLanguage;
  generateAbHooks?: boolean;
  targetDurationSec?: number;
}

export interface AiBriefResult {
  mode: "ai" | "fallback";
  title: string;
  introText: string;
  bodyText: string;
  hookA?: string;
  hookB?: string;
  stockQuery: string;
  shots?: AiShotPlan[];
}

interface AiBriefDeps {
  openaiApiKey?: string;
  openrouterApiKey?: string;
  pixabayApiKey?: string;
  aspectRatio?: "9:16" | "16:9";
  fetchFn?: typeof fetch;
}

export function extractReadableTextFromHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 6000);
}

async function fetchUrlExcerpt(
  sourceUrl: string,
  fetchImpl: typeof fetch,
): Promise<string> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetchImpl(sourceUrl, {
      signal: controller.signal,
      headers: { "User-Agent": "SceneFlowBot/1.0 (+https://sceneflow.app)" },
    });
    clearTimeout(timer);
    if (!res.ok) return "";
    const html = await res.text();
    return extractReadableTextFromHtml(html);
  } catch {
    return "";
  }
}

export async function generateAiBriefScript(
  input: AiBriefInput,
  deps: AiBriefDeps = {},
): Promise<AiBriefResult> {
  const fetchImpl = deps.fetchFn ?? fetch;
  const openaiKey = deps.openaiApiKey ?? process.env.OPENAI_API_KEY ?? "";
  const openrouterKey = deps.openrouterApiKey ?? process.env.OPENROUTER_API_KEY ?? "";
  const langLabel = VOICE_LANGUAGE_LABELS[input.language ?? "en"] ?? "English";

  let urlContent = "";
  if (input.sourceUrl) {
    urlContent = await fetchUrlExcerpt(input.sourceUrl, fetchImpl);
  }

  const combinedSource = urlContent
    ? `User prompt: ${input.briefText}\n\nArticle excerpt (${input.sourceUrl}):\n${urlContent}`
    : input.briefText;

  const durationMatch = input.briefText.match(/(\d{2,3})\s*(?:secondes?|sec|s)\b/i);
  const resolvedDurationSec =
    input.targetDurationSec ?? (durationMatch ? Number(durationMatch[1]) : undefined);
  const durationInstruction =
    resolvedDurationSec && resolvedDurationSec >= 10
      ? ` Target total spoken duration: ~${resolvedDurationSec} seconds (~${Math.round(resolvedDurationSec * 2.5)} spoken words total across all shots).`
      : "";

  const endpoint = openaiKey
    ? "https://api.openai.com/v1/chat/completions"
    : openrouterKey
      ? "https://openrouter.ai/api/v1/chat/completions"
      : "";
  const apiKey = openaiKey || openrouterKey;
  const model = openaiKey ? "gpt-4o-mini" : "openai/gpt-4o-mini";

  if (endpoint && apiKey) {
    try {
      const res = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          temperature: 0.4,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content:
                `You are an expert short-form video director for SceneFlow. Write spoken lines in ${langLabel}. ` +
                `Return ONLY valid JSON with keys: title (max 60 chars), introText (1 punchy 3-second hook sentence), ` +
                `bodyText (2-4 crisp spoken sentences), hookA (variant opening), hookB (contrasting variant opening), ` +
                `stockQuery (2-4 English keywords for Pixabay B-roll), and shots (array of 5 alternating objects: ` +
                `{"kind": "face_cam" | "broll_ai_image", "spokenText": "...", "visualPrompt": "English image prompt for broll_ai_image"}). ` +
                `Alternate face_cam and broll_ai_image so the presenter appears 3 times (start, middle, end).` +
                durationInstruction,
            },
            { role: "user", content: combinedSource.slice(0, 5000) },
          ],
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const raw = data.choices?.[0]?.message?.content;
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<AiBriefResult>;
          if (parsed.introText && parsed.bodyText) {
            const normalizedShots = Array.isArray(parsed.shots)
              ? parsed.shots
                  .filter(
                    (s): s is AiShotPlan =>
                      Boolean(s?.spokenText) &&
                      (s.kind === "face_cam" || s.kind === "broll_ai_image"),
                  )
                  .slice(0, 6)
              : undefined;

            return {
              mode: "ai",
              title: parsed.title?.trim() || input.briefText.slice(0, 56) || "Untitled Video",
              introText: parsed.introText.trim(),
              bodyText: parsed.bodyText.trim(),
              hookA: input.generateAbHooks ? parsed.hookA?.trim() : undefined,
              hookB: input.generateAbHooks ? parsed.hookB?.trim() : undefined,
              stockQuery: parsed.stockQuery?.trim() || "modern workspace technology",
              shots: normalizedShots && normalizedShots.length > 0 ? normalizedShots : undefined,
            };
          }
        }
      }
    } catch {
      // Fall through to deterministic fallback
    }
  }

  const cleanBrief = (urlContent || input.briefText).trim();
  const sentences = cleanBrief
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const introText =
    sentences[0] ||
    (input.sourceUrl
      ? `Here is what you need to know from ${new URL(input.sourceUrl).hostname}.`
      : "Here is the key takeaway you need to know today.");
  const bodyText =
    sentences.slice(1, 4).join(" ") ||
    cleanBrief ||
    "Let's break this down in three clear steps so you can act on it right away.";

  const fallbackShots: AiShotPlan[] = [
    { kind: "face_cam", spokenText: introText },
    {
      kind: "broll_ai_image",
      spokenText: sentences[1] || bodyText,
      visualPrompt: `Cinematic editorial illustration representing: ${cleanBrief.slice(0, 100)}`,
    },
    {
      kind: "face_cam",
      spokenText: sentences[2] || "Here is why this matters right now.",
    },
    {
      kind: "broll_ai_image",
      spokenText: sentences[3] || "See the workflow come together in seconds.",
      visualPrompt: `Clean modern tech workspace showing ${cleanBrief.slice(0, 80)}`,
    },
    {
      kind: "face_cam",
      spokenText: "Try this workflow today and share your results.",
    },
  ];

  return {
    mode: "fallback",
    title: cleanBrief.slice(0, 56) || "Untitled Video",
    introText,
    bodyText,
    hookA: input.generateAbHooks ? introText : undefined,
    hookB: input.generateAbHooks
      ? `Most people miss this about ${cleanBrief.slice(0, 40)}...`
      : undefined,
    stockQuery: "modern workspace technology",
    shots: fallbackShots,
  };
}

export async function generateAiBrollImage(
  visualPrompt: string,
  deps: AiBriefDeps = {},
): Promise<string | undefined> {
  const openaiKey = deps.openaiApiKey ?? process.env.OPENAI_API_KEY ?? "";
  if (!openaiKey || !visualPrompt.trim()) return undefined;
  const fetchImpl = deps.fetchFn ?? fetch;

  const size = deps.aspectRatio === "16:9" ? "1536x1024" : "1024x1536";

  try {
    const res = await fetchImpl("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${openaiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-image-1",
        prompt: `${visualPrompt.trim()}, high contrast, clean editorial composition, no text overlay`,
        size,
        quality: "low",
      }),
    });
    if (!res.ok) return undefined;
    const data = (await res.json()) as {
      data?: Array<{ b64_json?: string; url?: string }>;
    };
    const first = data.data?.[0];
    if (first?.b64_json) {
      return `data:image/png;base64,${first.b64_json}`;
    }
    return first?.url;
  } catch {
    return undefined;
  }
}

export async function resolvePixabayStockClip(
  query: string,
  deps: AiBriefDeps = {},
): Promise<string | undefined> {
  const pixabayKey = deps.pixabayApiKey ?? process.env.PIXABAY_API_KEY ?? "";
  if (!pixabayKey || !query.trim()) return undefined;
  const fetchImpl = deps.fetchFn ?? fetch;

  try {
    const res = await fetchImpl(
      `https://pixabay.com/api/videos/?key=${encodeURIComponent(pixabayKey)}&q=${encodeURIComponent(query.trim())}&per_page=10`,
    );
    if (!res.ok) return undefined;
    const data = (await res.json()) as {
      hits?: Array<{
        tags?: string;
        duration?: number;
        videos?: { medium?: { url?: string }; small?: { url?: string } };
      }>;
    };
    const cleanHits = (data.hits ?? []).filter((h) => {
      const tags = (h.tags ?? "").toLowerCase();
      return (
        !tags.includes("green screen") &&
        !tags.includes("greenscreen") &&
        !tags.includes("chroma")
      );
    });
    const preferred =
      cleanHits.find((h) => (h.duration ?? 0) >= 8) ?? cleanHits[0] ?? data.hits?.[0];
    return preferred?.videos?.medium?.url ?? preferred?.videos?.small?.url;
  } catch {
    return undefined;
  }
}
