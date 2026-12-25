import {
  extractReadableTextFromHtml,
  generateAiBriefScript,
  resolvePixabayStockClip,
} from "./ai-brief-service";

describe("Ticket 21 — AI Brief Engine, URL Reader & Auto Pixabay B-Roll", () => {
  it("extracts readable text from HTML while stripping scripts and styles", () => {
    const html = `
      <html>
        <head><style>.hide{display:none}</style><script>alert(1)</script></head>
        <body><h1>AI Video Trends</h1><p>Short-form retention grew 42% in 2026.</p></body>
      </html>
    `;
    const text = extractReadableTextFromHtml(html);
    expect(text).toContain("AI Video Trends");
    expect(text).toContain("Short-form retention grew 42% in 2026.");
    expect(text).not.toContain("alert(1)");
    expect(text).not.toContain("display:none");
  });

  it("generates structured script + A/B hooks via OpenAI and reads sourceUrl", async () => {
    const fetchMock = jest.fn(async (url: string) => {
      if (url.startsWith("https://example.com/article")) {
        return new Response(
          "<html><body><h1>Creator Economy 2026</h1><p>Video hooks decide 70% of retention.</p></body></html>",
          { status: 200, headers: { "Content-Type": "text/html" } },
        );
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  title: "Why 3-Second Hooks Win 2026",
                  introText: "Stop losing 70% of viewers in the first three seconds.",
                  bodyText: "Here is how top creators structure every opening frame and back it with data.",
                  hookA: "Stop losing 70% of viewers in 3 seconds.",
                  hookB: "What if one 3-second tweak doubled your watch time?",
                  stockQuery: "creator filming studio",
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const result = await generateAiBriefScript(
      {
        briefText: "Summarize this article",
        sourceUrl: "https://example.com/article",
        language: "en",
        generateAbHooks: true,
      },
      {
        openaiApiKey: "oa-test-key",
        fetchFn: fetchMock as unknown as typeof fetch,
      },
    );

    expect(result.mode).toBe("ai");
    expect(result.title).toBe("Why 3-Second Hooks Win 2026");
    expect(result.introText).toContain("70%");
    expect(result.hookA).toContain("3 seconds");
    expect(result.hookB).toContain("watch time");
    expect(result.stockQuery).toBe("creator filming studio");
  });

  it("falls back cleanly when no LLM key is configured", async () => {
    const result = await generateAiBriefScript(
      {
        briefText: "Explain why clean audio improves retention.",
        language: "en",
        generateAbHooks: true,
      },
      { openaiApiKey: "", openrouterApiKey: "" },
    );
    expect(result.mode).toBe("fallback");
    expect(result.introText.length).toBeGreaterThan(5);
    expect(result.bodyText).toContain("clean audio");
  });

  it("resolves a matching Pixabay B-roll clip when PIXABAY_API_KEY is set", async () => {
    const fetchMock = jest.fn(async (url: string) => {
      expect(url).toContain("pixabay.com/api/videos/");
      return new Response(
        JSON.stringify({
          hits: [{ videos: { medium: { url: "https://cdn.pixabay.com/video/auto-broll.mp4" } } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const url = await resolvePixabayStockClip("creator studio", {
      pixabayApiKey: "pix-key",
      fetchFn: fetchMock as unknown as typeof fetch,
    });
    expect(url).toBe("https://cdn.pixabay.com/video/auto-broll.mp4");
  });
});
