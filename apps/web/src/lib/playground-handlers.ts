import { NextResponse } from "next/server";
import { isWorkspaceMember, type DrizzleDb } from "@sceneflow/db";
import { getRuntimeDb } from "./db-runtime";
import { checkRateLimit } from "./rate-limit";
import { STARTER_VOICES, VOICE_LANGUAGE_LABELS, type VoiceLanguage } from "./starter-voices";
import { isValidUuid } from "./validation";

const MAX_PLAYGROUND_TEXT_LEN = 300;

interface PlaygroundDeps {
  db?: DrizzleDb;
  elevenlabsApiKey?: string;
  openaiApiKey?: string;
  fetchFn?: typeof fetch;
}

async function translateToVoiceLanguage(
  text: string,
  targetLang: VoiceLanguage,
  openaiApiKey: string,
  fetchImpl: typeof fetch,
): Promise<string> {
  if (!openaiApiKey) return text;
  const targetLabel = VOICE_LANGUAGE_LABELS[targetLang] ?? "English";
  try {
    const res = await fetchImpl("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${openaiApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content: `Translate the user's text naturally into ${targetLabel}. If it is already in ${targetLabel}, return it unchanged. Output ONLY the text in ${targetLabel}, with no quotes or explanation.`,
          },
          { role: "user", content: text },
        ],
      }),
    });
    if (!res.ok) return text;
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const translated = data.choices?.[0]?.message?.content?.trim();
    return translated || text;
  } catch {
    return text;
  }
}

export async function handlePlaygroundPreview(req: Request, deps: PlaygroundDeps = {}) {
  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      text?: string;
      language?: string;
      voiceId?: string;
    };

    const userId = body.userId ?? req.headers.get("x-user-id");
    const text = (body.text ?? "").trim();

    if (
      !body.workspaceId ||
      !userId ||
      !isValidUuid(body.workspaceId) ||
      !text ||
      text.length > MAX_PLAYGROUND_TEXT_LEN
    ) {
      return NextResponse.json(
        {
          error: `Valid workspaceId, userId, and text (1–${MAX_PLAYGROUND_TEXT_LEN} chars) are required`,
        },
        { status: 400 },
      );
    }

    const rl = checkRateLimit(`playground-preview:${body.workspaceId}`, 20, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many Playground previews. Please wait a minute." },
        { status: 429 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const apiKey = deps.elevenlabsApiKey ?? process.env.ELEVENLABS_API_KEY ?? "";
    const openaiKey = deps.openaiApiKey ?? process.env.OPENAI_API_KEY ?? "";
    const fetchImpl = deps.fetchFn ?? fetch;
    const starterVoice = STARTER_VOICES.find((v) => v.id === body.voiceId);
    const providerVoiceId = starterVoice?.providerVoiceId ?? "21m00Tcm4TlvDq8ikWAM";
    const targetLang = (starterVoice?.language ?? body.language ?? "en") as VoiceLanguage;
    const spokenText = await translateToVoiceLanguage(text, targetLang, openaiKey, fetchImpl);

    if (apiKey) {
      try {
        const ttsRes = await fetchImpl(
          `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(providerVoiceId)}`,
          {
            method: "POST",
            headers: {
              "xi-api-key": apiKey,
              "Content-Type": "application/json",
              Accept: "audio/mpeg",
            },
            body: JSON.stringify({
              text: spokenText,
              model_id: "eleven_multilingual_v2",
            }),
          },
        );

        if (ttsRes.ok) {
          const bytes = Buffer.from(await ttsRes.arrayBuffer());
          const audioDataUrl = `data:audio/mpeg;base64,${bytes.toString("base64")}`;
          return NextResponse.json(
            {
              mode: "elevenlabs",
              audioDataUrl,
              text: spokenText,
              language: targetLang,
            },
            { status: 200 },
          );
        }
      } catch {
        // Fall through to browser SpeechSynthesis fallback
      }
    }

    return NextResponse.json(
      {
        mode: "speech_synthesis",
        text: spokenText,
        language: targetLang,
      },
      { status: 200 },
    );
  } catch (err) {
    console.error("[playground/preview] POST error:", err);
    return NextResponse.json({ error: "Playground preview failed" }, { status: 500 });
  }
}
