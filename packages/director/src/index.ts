import type { LanguageCode } from "@sceneflow/timeline-schema";

export type PlaybookType = "creator" | "agency" | "newsroom" | "business";

export interface DirectorRule {
  id: string;
  ruleText: string;
  source: "manual" | "ab_test" | "retention_audit";
  isActive: boolean;
}

export interface DirectorContext {
  playbook: PlaybookType;
  language: LanguageCode;
  brandTone: string;
  activeRules: DirectorRule[];
}

export function compileDirectorSystemPrompt(ctx: DirectorContext): string {
  const rulesBlock = ctx.activeRules
    .filter((r) => r.isActive)
    .map((r, idx) => `${idx + 1}. [${r.source}] ${r.ruleText}`)
    .join("\n");

  return [
    `You are SceneFlow Director, an AI video script & scene architect.`,
    `Playbook mode: ${ctx.playbook}. Output language: ${ctx.language}.`,
    `Brand tone: ${ctx.brandTone}.`,
    `Always separate the first 3 seconds as an explicit 'intro' segment for A/B hook testing.`,
    rulesBlock ? `Active learned performance rules:\n${rulesBlock}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
