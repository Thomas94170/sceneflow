import {
  SceneGraphSchema,
  type AspectRatio,
  type LanguageCode,
  type SceneGraph,
} from "@sceneflow/timeline-schema";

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

export interface CompileBriefInput extends DirectorContext {
  projectId: string;
  characterId: string;
  briefText: string;
  sourceUrl?: string;
  aspectRatio?: AspectRatio;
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

function splitBriefIntoHookAndBody(briefText: string, sourceUrl?: string): { intro: string; body: string } {
  const cleaned = briefText.trim();
  const sentences = cleaned.split(/(?<=[.!?])\s+/).filter(Boolean);
  const intro =
    sentences[0] && sentences[0].length <= 140
      ? sentences[0]
      : cleaned.slice(0, 110).trim() + (cleaned.length > 110 ? "..." : "");
  const rest = sentences.slice(1).join(" ").trim();
  const body = rest || cleaned;
  const suffix = sourceUrl ? ` (Ref: ${sourceUrl})` : "";
  return { intro, body: `${body}${suffix}` };
}

export function compileSceneGraphFromBrief(input: CompileBriefInput): {
  systemPrompt: string;
  sceneGraph: SceneGraph;
} {
  const trimmedBrief = input.briefText.trim();
  if (!trimmedBrief && !input.sourceUrl) {
    throw new Error("Either briefText or sourceUrl is required to compile a SceneGraph");
  }

  const systemPrompt = compileDirectorSystemPrompt(input);
  const effectiveText = trimmedBrief || `Summarize and present insights from ${input.sourceUrl}`;
  const { intro, body } = splitBriefIntoHookAndBody(effectiveText, input.sourceUrl);

  const sceneGraph = SceneGraphSchema.parse({
    projectId: input.projectId,
    language: input.language,
    rtl: input.language === "ar",
    fps: 30,
    aspectRatio: input.aspectRatio ?? "9:16",
    characterId: input.characterId,
    segments: [
      {
        id: "seg-intro-a",
        role: "intro",
        variantLabel: "A",
        startMs: 0,
        endMs: 3000,
        scriptText: intro,
        skipLipSyncOnFullBroll: false,
      },
      {
        id: "seg-body-1",
        role: "body",
        startMs: 3000,
        endMs: 15000,
        scriptText: body,
        skipLipSyncOnFullBroll: false,
      },
    ],
  });

  return { systemPrompt, sceneGraph };
}
