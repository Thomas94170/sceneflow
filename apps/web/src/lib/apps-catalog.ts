export type AppCategory = "All" | "Create" | "Educate" | "Repurpose" | "Market" | "Grow";

export interface SceneFlowApp {
  id: string;
  title: string;
  badge: string;
  category: Exclude<AppCategory, "All">;
  description: string;
  inputOutputSummary: string;
  estimatedCredits: number;
  defaultAspectRatio: "9:16" | "16:9";
  defaultPromptPlaceholder: string;
  accentColor: string;
}

export interface StarterTemplate {
  id: string;
  appId: string;
  title: string;
  subtitle: string;
  category: string;
  aspectRatio: "9:16" | "16:9";
  durationMode: "auto" | "manual";
  targetDurationSec: number;
  generateAbHooks: boolean;
  promptTemplate: string;
  accentGradient: string;
}

export const APP_CATEGORIES: AppCategory[] = [
  "All",
  "Create",
  "Educate",
  "Repurpose",
  "Market",
  "Grow",
];

export const SCENEFLOW_APPS: SceneFlowApp[] = [
  {
    id: "script-to-video",
    title: "Script / Idea to Video",
    badge: "Sv",
    category: "Create",
    description:
      "Turn any rough idea or talking-point brief into a structured multi-segment video with A/B hooks.",
    inputOutputSummary: "Idea or script → Multi-scene video + A/B Hooks",
    estimatedCredits: 10,
    defaultAspectRatio: "9:16",
    defaultPromptPlaceholder:
      "Describe your video idea, target audience, or paste your script...",
    accentColor: "#6366f1",
  },
  {
    id: "article-to-video",
    title: "Article / URL to Video",
    badge: "Av",
    category: "Repurpose",
    description:
      "Convert any blog post, newsletter, or article link into a crisp narrated video with visual scenes.",
    inputOutputSummary: "Article or URL → Narrated video + B-roll scenes",
    estimatedCredits: 12,
    defaultAspectRatio: "16:9",
    defaultPromptPlaceholder: "Paste your article, newsletter, or a link to it...",
    accentColor: "#f59e0b",
  },
  {
    id: "fact-check-breakdown",
    title: "Fact-Check / News Breakdown",
    badge: "Fc",
    category: "Educate",
    description:
      "Break down breaking news or claims with timed source citations and high-trust presenter framing.",
    inputOutputSummary: "Claim or news → Cited breakdown + timeline sources",
    estimatedCredits: 15,
    defaultAspectRatio: "9:16",
    defaultPromptPlaceholder:
      "Paste the news claim, report, or topic to fact-check with sources...",
    accentColor: "#10b981",
  },
  {
    id: "saas-product-demo",
    title: "Product / SaaS Explainer",
    badge: "Pd",
    category: "Market",
    description:
      "Showcase your product or feature with a presenter medallion overlay and timed visual callouts.",
    inputOutputSummary: "Product brief → Medallion presenter + visual demo",
    estimatedCredits: 12,
    defaultAspectRatio: "16:9",
    defaultPromptPlaceholder:
      "Describe your product, key benefit, and call-to-action...",
    accentColor: "#3b82f6",
  },
  {
    id: "short-hook-remix",
    title: "Short / Hook Remix",
    badge: "Hr",
    category: "Grow",
    description:
      "Build punchy 9:16 shorts with dynamic karaoke captions and two testable opening hooks.",
    inputOutputSummary: "Topic or draft → 9:16 short + 2 testable opening hooks",
    estimatedCredits: 8,
    defaultAspectRatio: "9:16",
    defaultPromptPlaceholder:
      "Enter a hook angle or short-form topic to test two openings...",
    accentColor: "#ec4899",
  },
];

export const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    id: "tpl-breaking-fact-check",
    appId: "fact-check-breakdown",
    title: "Breaking Fact-Check",
    subtitle: "Claims checked on screen with timed citations",
    category: "News & Trust",
    aspectRatio: "9:16",
    durationMode: "auto",
    targetDurationSec: 45,
    generateAbHooks: true,
    promptTemplate:
      "Break down the latest claim about [topic] in 3 verified points with clear source citations and a 3-second opening hook.",
    accentGradient: "linear-gradient(135deg, #064e3b 0%, #09090b 100%)",
  },
  {
    id: "tpl-morning-brief",
    appId: "article-to-video",
    title: "Morning Brief",
    subtitle: "The news, calmly, in four structured points",
    category: "News & Trust",
    aspectRatio: "9:16",
    durationMode: "auto",
    targetDurationSec: 45,
    generateAbHooks: false,
    promptTemplate:
      "Summarize this morning's key takeaways on [topic] into an intro hook and 3 crisp bullet segments.",
    accentGradient: "linear-gradient(135deg, #312e81 0%, #09090b 100%)",
  },
  {
    id: "tpl-saas-medallion",
    appId: "saas-product-demo",
    title: "SaaS Medallion Launch",
    subtitle: "16:9 product walkthrough with presenter corner",
    category: "Product",
    aspectRatio: "16:9",
    durationMode: "auto",
    targetDurationSec: 60,
    generateAbHooks: true,
    promptTemplate:
      "Introduce [Product Name]: state the core pain point in 5 seconds, show how it works in 3 steps, and close with a clear CTA.",
    accentGradient: "linear-gradient(135deg, #1e3a8a 0%, #09090b 100%)",
  },
  {
    id: "tpl-founder-story",
    appId: "script-to-video",
    title: "Founder Story",
    subtitle: "Direct-to-camera narrative with retention pacing",
    category: "Storytelling",
    aspectRatio: "9:16",
    durationMode: "auto",
    targetDurationSec: 45,
    generateAbHooks: true,
    promptTemplate:
      "Share why we built [Company/Project]: start with the moment everything broke, explain what changed, and end with our lesson.",
    accentGradient: "linear-gradient(135deg, #4c1d95 0%, #09090b 100%)",
  },
  {
    id: "tpl-viral-ab-hook",
    appId: "short-hook-remix",
    title: "A/B Hook Challenger",
    subtitle: "Test 2 contrasting first-3-second openings",
    category: "Growth",
    aspectRatio: "9:16",
    durationMode: "manual",
    targetDurationSec: 30,
    generateAbHooks: true,
    promptTemplate:
      "Create a 30-second vertical short on [topic] with a contrarian Hook A and a data-backed Hook B.",
    accentGradient: "linear-gradient(135deg, #831843 0%, #09090b 100%)",
  },
  {
    id: "tpl-article-deep-dive",
    appId: "article-to-video",
    title: "Article Deep Dive",
    subtitle: "Long-form post distilled into landscape scenes",
    category: "Repurpose",
    aspectRatio: "16:9",
    durationMode: "auto",
    targetDurationSec: 60,
    generateAbHooks: false,
    promptTemplate:
      "Turn this article into a 60-second explainer: open with the surprising thesis, cover 3 supporting examples, and summarize.",
    accentGradient: "linear-gradient(135deg, #78350f 0%, #09090b 100%)",
  },
];

export function getAppById(id: string): SceneFlowApp | undefined {
  return SCENEFLOW_APPS.find((app) => app.id === id);
}

export function getStarterTemplateById(id: string): StarterTemplate | undefined {
  return STARTER_TEMPLATES.find((tpl) => tpl.id === id);
}

export function filterApps(category: AppCategory, query: string): SceneFlowApp[] {
  const q = query.trim().toLowerCase();
  return SCENEFLOW_APPS.filter((app) => {
    const matchesCategory = category === "All" || app.category === category;
    const matchesQuery =
      !q ||
      app.title.toLowerCase().includes(q) ||
      app.description.toLowerCase().includes(q) ||
      app.category.toLowerCase().includes(q);
    return matchesCategory && matchesQuery;
  });
}
