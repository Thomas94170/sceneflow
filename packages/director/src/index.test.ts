import { compileDirectorSystemPrompt, compileSceneGraphFromBrief } from "./index";

describe("compileDirectorSystemPrompt", () => {
  it("includes playbook, language, and only active rules", () => {
    const prompt = compileDirectorSystemPrompt({
      playbook: "newsroom",
      language: "en",
      brandTone: "Authoritative and concise",
      activeRules: [
        { id: "r1", ruleText: "Keep hooks under 2.5s", source: "ab_test", isActive: true },
        { id: "r2", ruleText: "Deprecated rule", source: "manual", isActive: false },
      ],
    });

    expect(prompt).toContain("Playbook mode: newsroom");
    expect(prompt).toContain("Output language: en");
    expect(prompt).toContain("Keep hooks under 2.5s");
    expect(prompt).not.toContain("Deprecated rule");
  });

  it("compiles brief into a validated SceneGraph with 0-3s intro, body, and RTL for Arabic", () => {
    const compiled = compileSceneGraphFromBrief({
      projectId: "proj-1",
      characterId: "char-1",
      briefText: "Stop scrolling now! Here is how AI video hooks double retention.",
      language: "ar",
      aspectRatio: "4:5",
      playbook: "creator",
      brandTone: "Punchy",
      activeRules: [{ id: "r1", ruleText: "Open with pattern interrupt", source: "manual", isActive: true }],
    });

    expect(compiled.sceneGraph.rtl).toBe(true);
    expect(compiled.sceneGraph.aspectRatio).toBe("4:5");
    expect(compiled.sceneGraph.segments).toHaveLength(2);
    expect(compiled.sceneGraph.segments[0]).toMatchObject({
      role: "intro",
      startMs: 0,
      endMs: 3000,
      scriptText: "Stop scrolling now!",
    });
    expect(compiled.sceneGraph.segments[1].role).toBe("body");
    expect(compiled.systemPrompt).toContain("Open with pattern interrupt");
  });

  it("throws when both briefText and sourceUrl are empty", () => {
    expect(() =>
      compileSceneGraphFromBrief({
        projectId: "proj-2",
        characterId: "char-1",
        briefText: "   ",
        language: "en",
        playbook: "business",
        brandTone: "Clear",
        activeRules: [],
      }),
    ).toThrow("Either briefText or sourceUrl is required");
  });
});
