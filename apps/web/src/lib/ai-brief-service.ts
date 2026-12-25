import { VOICE_LANGUAGE_LABELS, type VoiceLanguage } from "./starter-voices";

export interface AiBriefInput {
  briefText: string;
  sourceUrl?: string;
  appId?: string;
  language?: VoiceLanguage;
  generateAbHooks?: boolean;
}

export interface AiBriefResult {
  mode: "ai" | "fallback";
  title: string;
  introText: string;
  bodyText: string;
  hookA?: string;
  hookB?: string;
  stockQuery: string;
}

interface AiBriefDeps {
  openaiApiKey?: string;
  openrouterApiKey?: string;
  pixabayApiKey?: string;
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
                `You are an expert short-form video scriptwriter for SceneFlow. Write in ${langLabel}. ` +
                `Return ONLY valid JSON with keys: title (max 60 chars), introText (1 punchy 3-second hook sentence), ` +
                `bodyText (2-4 crisp spoken sentences), hookA (variant opening), hookB (contrasting variant opening), ` +
                `stockQuery (2-4 English keywords for Pixabay stock video B-roll).`,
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
            return {
              mode: "ai",
              title: parsed.title?.trim() || input.briefText.slice(0, 56) || "Untitled Video",
              introText: parsed.introText.trim(),
              bodyText: parsed.bodyText.trim(),
              hookA: input.generateAbHooks ? parsed.hookA?.trim() : undefined,
              hookB: input.generateAbHooks ? parsed.hookB?.trim() : undefined,
              stockQuery: parsed.stockQuery?.trim() || "modern workspace technology",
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
  };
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
      `https://pixabay.com/api/videos/?key=${encodeURIComponent(pixabayKey)}&q=${encodeURIComponent(query.trim())}&per_page=3`,
    );
    if (!res.ok) return undefined;
    const data = (await res.json()) as {
      hits?: Array<{ videos?: { medium?: { url?: string }; small?: { url?: string } } }>;
    };
    const hit = data.hits?.[0];
    return hit?.videos?.medium?.url ?? hit?.videos?.small?.url;
  } catch {
    return undefined;
  }
}
