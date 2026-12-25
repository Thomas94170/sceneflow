import { NextResponse } from "next/server";
import { STARTER_VOICES } from "@/lib/starter-voices";

const voiceAudioCache = new Map<string, Uint8Array>();

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { voiceId?: string };
    const voice = STARTER_VOICES.find((v) => v.id === body.voiceId);
    if (!voice) {
      return NextResponse.json({ error: "Starter voice not found" }, { status: 404 });
    }

    const cached = voiceAudioCache.get(voice.id);
    if (cached) {
      return new Response(Buffer.from(cached), {
        status: 200,
        headers: { "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=3600" },
      });
    }

    const apiKey = process.env.ELEVENLABS_API_KEY ?? "";
    if (!apiKey) {
      return NextResponse.json(
        { error: "ELEVENLABS_API_KEY not configured", fallback: "speech_synthesis" },
        { status: 503 },
      );
    }

    const res = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice.providerVoiceId)}`,
      {
        method: "POST",
        headers: {
          "xi-api-key": apiKey,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text: voice.sampleLine,
          model_id: "eleven_multilingual_v2",
        }),
      },
    );

    if (!res.ok) {
      return NextResponse.json(
        { error: `ElevenLabs returned ${res.status}`, fallback: "speech_synthesis" },
        { status: 502 },
      );
    }

    const bytes = new Uint8Array(await res.arrayBuffer());
    voiceAudioCache.set(voice.id, bytes);

    return new Response(Buffer.from(bytes), {
      status: 200,
      headers: { "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=3600" },
    });
  } catch (err) {
    console.error("[voices/preview] POST error:", err);
    return NextResponse.json({ error: "Voice preview failed" }, { status: 500 });
  }
}
