import type { ProviderTier } from "./index";

export type PlanTier = "starter" | "growth" | "agency";
export type VoiceEngine = "open_source" | "elevenlabs";
export type AvatarEngine = "open_source" | "heygen";

export interface WorkspaceByokKeys {
  elevenlabsApiKey?: string;
  heygenApiKey?: string;
  openrouterApiKey?: string;
}

export class PlanUpgradeRequiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlanUpgradeRequiredError";
  }
}

export interface PlanExecutionPolicy {
  planTier: PlanTier;
  voiceTier: ProviderTier;
  avatarTier: ProviderTier;
  voiceEngine: VoiceEngine;
  avatarEngine: AvatarEngine;
  creditMultiplier: 1 | 2;
  llmModel: string;
  usingByok: boolean;
}

export function maxVideoTwinsForPlan(planTier: PlanTier): number {
  if (planTier === "agency") return 20;
  if (planTier === "growth") return 2;
  return 0;
}

export function resolvePlanExecutionPolicy(input: {
  planTier: PlanTier;
  requestedVoiceEngine?: VoiceEngine;
  requestedAvatarEngine?: AvatarEngine;
  byokKeys?: WorkspaceByokKeys;
}): PlanExecutionPolicy {
  const voiceEngine = input.requestedVoiceEngine ?? "open_source";
  const avatarEngine = input.requestedAvatarEngine ?? "open_source";

  if (input.planTier === "starter") {
    if (voiceEngine === "elevenlabs" || avatarEngine === "heygen") {
      throw new PlanUpgradeRequiredError(
        "Starter plan only supports Open-Source AI engines. Upgrade to Growth or Agency for ElevenLabs and HeyGen.",
      );
    }
    return {
      planTier: "starter",
      voiceTier: "open_source",
      avatarTier: "open_source",
      voiceEngine: "open_source",
      avatarEngine: "open_source",
      creditMultiplier: 1,
      llmModel: "google/gemini-2.5-flash",
      usingByok: false,
    };
  }

  const creditMultiplier: 1 | 2 = avatarEngine === "heygen" ? 2 : 1;
  const usingByok =
    input.planTier === "agency" &&
    Boolean(
      input.byokKeys?.elevenlabsApiKey ||
        input.byokKeys?.heygenApiKey ||
        input.byokKeys?.openrouterApiKey,
    );

  return {
    planTier: input.planTier,
    voiceTier: voiceEngine === "elevenlabs" ? "premium" : "open_source",
    avatarTier: avatarEngine === "heygen" ? "premium" : "open_source",
    voiceEngine,
    avatarEngine,
    creditMultiplier,
    llmModel: "anthropic/claude-3.7-sonnet",
    usingByok,
  };
}
