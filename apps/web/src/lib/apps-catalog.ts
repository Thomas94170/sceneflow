export type AppCategory = "All" | "Create" | "Educate" | "Repurpose" | "Market" | "Grow";

export type TemplateTarget =
  | "Creators & YouTubers"
  | "Founders & SaaS"
  | "Media & Fact-Check"
  | "Marketers & E-commerce"
  | "Agencies & B2B";

export const TEMPLATE_TARGETS: TemplateTarget[] = [
  "Creators & YouTubers",
  "Founders & SaaS",
  "Media & Fact-Check",
  "Marketers & E-commerce",
  "Agencies & B2B",
];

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
  target: TemplateTarget;
  title: string;
  subtitle: string;
  category: string;
  stockQuery: string;
  pixabayId?: number;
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
  // 1. Creators & YouTubers (3)
  {
    id: "tpl-viral-ab-hook",
    appId: "short-hook-remix",
    target: "Creators & YouTubers",
    title: "A/B Hook Challenger",
    subtitle: "Test 2 contrasting first-3-second openings",
    category: "Growth",
    stockQuery: "creator filming studio",
    aspectRatio: "9:16",
    durationMode: "manual",
    targetDurationSec: 30,
    generateAbHooks: true,
    promptTemplate:
      "Create a 30-second vertical short on [topic] with a contrarian Hook A and a data-backed Hook B.",
    accentGradient: "linear-gradient(135deg, #831843 0%, #09090b 100%)",
  },
  {
    id: "tpl-creator-storytime",
    appId: "script-to-video",
    target: "Creators & YouTubers",
    title: "Storytime Behind the Scenes",
    subtitle: "Fast-paced creator POV with retention beats",
    category: "Storytelling",
    stockQuery: "podcast microphone",
    aspectRatio: "9:16",
    durationMode: "auto",
    targetDurationSec: 45,
    generateAbHooks: true,
    promptTemplate:
      "Tell the story behind [project/video]: open with the biggest mistake, show what turned it around, and ask viewers a question.",
    accentGradient: "linear-gradient(135deg, #581c87 0%, #09090b 100%)",
  },
  {
    id: "tpl-creator-commentary",
    appId: "script-to-video",
    target: "Creators & YouTubers",
    title: "Deep-Dive Commentary",
    subtitle: "16:9 YouTube essay with dynamic B-roll cuts",
    category: "Commentary",
    stockQuery: "podcast microphone audio sound wave",
    pixabayId: 361591,
    aspectRatio: "16:9",
    durationMode: "auto",
    targetDurationSec: 60,
    generateAbHooks: true,
    promptTemplate:
      "Break down why [trend] is changing everything for creators in 2026: 1 bold thesis, 3 clear examples, and 1 takeaway.",
    accentGradient: "linear-gradient(135deg, #312e81 0%, #09090b 100%)",
  },

  // 2. Founders & SaaS (3)
  {
    id: "tpl-saas-medallion",
    appId: "saas-product-demo",
    target: "Founders & SaaS",
    title: "SaaS Medallion Walkthrough",
    subtitle: "16:9 product demo with presenter corner",
    category: "Product",
    stockQuery: "laptop software workspace",
    aspectRatio: "16:9",
    durationMode: "auto",
    targetDurationSec: 60,
    generateAbHooks: true,
    promptTemplate:
      "Introduce [Product Name]: state the core pain point in 5 seconds, show how it works in 3 steps, and close with a clear CTA.",
    accentGradient: "linear-gradient(135deg, #1e3a8a 0%, #09090b 100%)",
  },
  {
    id: "tpl-feature-launch-teaser",
    appId: "short-hook-remix",
    target: "Founders & SaaS",
    title: "Feature Launch Teaser",
    subtitle: "Punchy 30s vertical product release announcement",
    category: "Launch",
    stockQuery: "coding screen",
    aspectRatio: "9:16",
    durationMode: "manual",
    targetDurationSec: 30,
    generateAbHooks: true,
    promptTemplate:
      "Announce [New Feature]: hook with the old manual workflow, reveal the 1-click solution, and invite users to try it.",
    accentGradient: "linear-gradient(135deg, #1d4ed8 0%, #09090b 100%)",
  },
  {
    id: "tpl-founder-manifesto",
    appId: "script-to-video",
    target: "Founders & SaaS",
    title: "Founder Story & Vision",
    subtitle: "Direct-to-camera narrative with retention pacing",
    category: "Storytelling",
    stockQuery: "startup founder office",
    aspectRatio: "9:16",
    durationMode: "auto",
    targetDurationSec: 45,
    generateAbHooks: true,
    promptTemplate:
      "Share why we built [Company]: start with the moment everything broke, explain what changed, and end with our mission.",
    accentGradient: "linear-gradient(135deg, #4c1d95 0%, #09090b 100%)",
  },

  // 3. Media & Fact-Check (3)
  {
    id: "tpl-breaking-fact-check",
    appId: "fact-check-breakdown",
    target: "Media & Fact-Check",
    title: "Breaking Fact-Check",
    subtitle: "Claims checked on screen with timed citations",
    category: "News & Trust",
    stockQuery: "checkmark tick check approval",
    pixabayId: 121069,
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
    target: "Media & Fact-Check",
    title: "Morning News Brief",
    subtitle: "The news, calmly, in four structured points",
    category: "News & Trust",
    stockQuery: "newspaper coffee morning",
    aspectRatio: "9:16",
    durationMode: "auto",
    targetDurationSec: 45,
    generateAbHooks: false,
    promptTemplate:
      "Summarize this morning's key takeaways on [topic] into an intro hook and 3 crisp bullet segments.",
    accentGradient: "linear-gradient(135deg, #0f766e 0%, #09090b 100%)",
  },
  {
    id: "tpl-data-research-explainer",
    appId: "fact-check-breakdown",
    target: "Media & Fact-Check",
    title: "Data & Research Explainer",
    subtitle: "Turn a study or report into cited visual insights",
    category: "Education",
    stockQuery: "data analytics chart",
    aspectRatio: "16:9",
    durationMode: "auto",
    targetDurationSec: 60,
    generateAbHooks: false,
    promptTemplate:
      "Explain the key findings from [Report/Study]: highlight 3 surprising stats with exact source names and practical impact.",
    accentGradient: "linear-gradient(135deg, #065f46 0%, #09090b 100%)",
  },

  // 4. Marketers & E-commerce (3)
  {
    id: "tpl-article-deep-dive",
    appId: "article-to-video",
    target: "Marketers & E-commerce",
    title: "Article / Blog to Video",
    subtitle: "Long-form post distilled into landscape scenes",
    category: "Repurpose",
    stockQuery: "social media marketing",
    aspectRatio: "16:9",
    durationMode: "auto",
    targetDurationSec: 60,
    generateAbHooks: false,
    promptTemplate:
      "Turn this blog post into a 60-second explainer: open with the surprising thesis, cover 3 supporting examples, and summarize.",
    accentGradient: "linear-gradient(135deg, #78350f 0%, #09090b 100%)",
  },
  {
    id: "tpl-product-benefit-breakdown",
    appId: "saas-product-demo",
    target: "Marketers & E-commerce",
    title: "Product Benefit Breakdown",
    subtitle: "3-reason vertical showcase for paid & organic social",
    category: "E-commerce",
    stockQuery: "modern product studio",
    aspectRatio: "9:16",
    durationMode: "manual",
    targetDurationSec: 30,
    generateAbHooks: true,
    promptTemplate:
      "Showcase [Product]: hook with the #1 customer frustration, demonstrate 3 tangible benefits, and close with an offer.",
    accentGradient: "linear-gradient(135deg, #9a3412 0%, #09090b 100%)",
  },
  {
    id: "tpl-myth-vs-reality-ad",
    appId: "short-hook-remix",
    target: "Marketers & E-commerce",
    title: "Myth vs Reality Ad",
    subtitle: "High-converting comparison hook for scroll-stopping",
    category: "Performance",
    stockQuery: "laptop computer online business",
    pixabayId: 233043,
    aspectRatio: "9:16",
    durationMode: "manual",
    targetDurationSec: 30,
    generateAbHooks: true,
    promptTemplate:
      "Debunk the biggest myth in [industry]: contrast common misconception vs proven result with a crisp call-to-action.",
    accentGradient: "linear-gradient(135deg, #b45309 0%, #09090b 100%)",
  },

  // 5. Agencies & B2B (3)
  {
    id: "tpl-client-case-study",
    appId: "saas-product-demo",
    target: "Agencies & B2B",
    title: "Client Case Study",
    subtitle: "Before/after metrics formatted for B2B buyers",
    category: "Case Study",
    stockQuery: "business team meeting",
    aspectRatio: "16:9",
    durationMode: "auto",
    targetDurationSec: 60,
    generateAbHooks: true,
    promptTemplate:
      "Present how [Client] achieved [Metric]: state the initial bottleneck, the 3-step rollout, and the verified ROI.",
    accentGradient: "linear-gradient(135deg, #1e293b 0%, #09090b 100%)",
  },
  {
    id: "tpl-multilingual-localization",
    appId: "script-to-video",
    target: "Agencies & B2B",
    title: "Multilingual Global Campaign",
    subtitle: "One master script localized for EN/FR/ES/AR/ZH",
    category: "Localization",
    stockQuery: "shanghai china city skyline",
    pixabayId: 267747,
    aspectRatio: "9:16",
    durationMode: "auto",
    targetDurationSec: 45,
    generateAbHooks: false,
    promptTemplate:
      "Deliver a concise global brand message for [Campaign] designed for clear lip-sync and localized subtitles across markets.",
    accentGradient: "linear-gradient(135deg, #334155 0%, #09090b 100%)",
  },
  {
    id: "tpl-weekly-executive-recap",
    appId: "article-to-video",
    target: "Agencies & B2B",
    title: "Weekly Executive Recap",
    subtitle: "Turn client reports or newsletters into crisp video updates",
    category: "B2B Briefing",
    stockQuery: "business meeting presentation",
    pixabayId: 110124,
    aspectRatio: "16:9",
    durationMode: "auto",
    targetDurationSec: 60,
    generateAbHooks: false,
    promptTemplate:
      "Summarize this week's key client performance highlights into 3 clear takeaways and next week's priorities.",
    accentGradient: "linear-gradient(135deg, #0f172a 0%, #09090b 100%)",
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

export function filterStarterTemplates(filters: {
  target?: string;
  aspectRatio?: string;
  appId?: string;
  query?: string;
}): StarterTemplate[] {
  const q = (filters.query ?? "").trim().toLowerCase();
  return STARTER_TEMPLATES.filter((tpl) => {
    if (filters.target && filters.target !== "All" && tpl.target !== filters.target) {
      return false;
    }
    if (
      filters.aspectRatio &&
      filters.aspectRatio !== "All" &&
      tpl.aspectRatio !== filters.aspectRatio
    ) {
      return false;
    }
    if (filters.appId && filters.appId !== "All" && tpl.appId !== filters.appId) {
      return false;
    }
    if (
      q &&
      !tpl.title.toLowerCase().includes(q) &&
      !tpl.subtitle.toLowerCase().includes(q) &&
      !tpl.target.toLowerCase().includes(q) &&
      !tpl.category.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });
}
