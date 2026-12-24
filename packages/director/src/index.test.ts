import { compileDirectorSystemPrompt } from "./index";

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
});
