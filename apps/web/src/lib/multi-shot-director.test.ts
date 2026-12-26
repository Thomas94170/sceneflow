import { buildKenBurnsFilter, isImageMediaUrl } from "@sceneflow/workers";
import {
  generateAiBriefScript,
  generateAiBrollImage,
} from "./ai-brief-service";

describe("Ticket 22 — Multi-Shot AI Script, AI B-Roll Images & Ken Burns", () => {
  it("plans alternating face_cam and broll_ai_image shots so the avatar appears 3+ times", async () => {
    const fetchMock = jest.fn(async () => {
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  title: "SceneFlow Launch",
                  introText: "Stop wasting hours editing.",
                  bodyText: "Here is how SceneFlow works.",
                  stockQuery: "creator studio",
                  shots: [
                    { kind: "face_cam", spokenText: "Stop wasting 5 hours editing every video." },
                    {
                      kind: "broll_ai_image",
                      spokenText: "Most teams juggle scripts, avatars, and timelines.",
                      visualPrompt: "Minimalist dark SaaS video timeline floating in studio light",
                    },
                    { kind: "face_cam", spokenText: "SceneFlow unifies everything in one flow." },
                    {
                      kind: "broll_ai_image",
                      spokenText: "Test 3-second A/B hooks and verify every claim on screen.",
                      visualPrompt: "Futuristic analytics retention curve glowing on dark glass",
                    },
                    { kind: "face_cam", spokenText: "Try SceneFlow today and publish faster." },
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const res = await generateAiBriefScript(
      { briefText: "Sell SceneFlow", language: "en" },
      { openaiApiKey: "oa-key", fetchFn: fetchMock as unknown as typeof fetch },
    );

    expect(res.shots).toHaveLength(5);
    const faceCamCount = res.shots!.filter((s) => s.kind === "face_cam").length;
    const brollCount = res.shots!.filter((s) => s.kind === "broll_ai_image").length;
    expect(faceCamCount).toBe(3);
    expect(brollCount).toBe(2);
    expect(res.shots![1]?.visualPrompt).toContain("SaaS");
  });

  it("generates an AI B-roll image via OpenAI Images API", async () => {
    const fetchMock = jest.fn(async (url: string) => {
      expect(url).toContain("api.openai.com/v1/images/generations");
      return new Response(
        JSON.stringify({
          data: [{ b64_json: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB" }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const imageUrl = await generateAiBrollImage("Dark futuristic studio", {
      aspectRatio: "9:16",
      openaiApiKey: "oa-key",
      fetchFn: fetchMock as unknown as typeof fetch,
    });
    expect(imageUrl).toBe("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB");
  });

  it("detects image URLs and builds valid FFmpeg Ken Burns zoompan filters", () => {
    expect(isImageMediaUrl("data:image/png;base64,abc")).toBe(true);
    expect(isImageMediaUrl("https://cdn.example.com/frame.webp")).toBe(true);
    expect(isImageMediaUrl("https://cdn.pixabay.com/clip.mp4")).toBe(false);

    const filter916 = buildKenBurnsFilter("9:16", 5);
    expect(filter916).toContain("zoompan=");
    expect(filter916).toContain("1080x1920");
    expect(filter916).toContain("d=150");

    const filter169 = buildKenBurnsFilter("16:9", 4);
    expect(filter169).toContain("1920x1080");
    expect(filter169).toContain("d=120");
  });
});
