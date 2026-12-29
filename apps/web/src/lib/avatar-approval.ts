export type VoiceToneDirective = "natural" | "calm" | "energetic";

export interface AvatarApprovalState {
  voiceApproved: boolean;
  avatarApproved: boolean;
}

export function canUseAvatarInEditor(state: AvatarApprovalState): boolean {
  return Boolean(state.voiceApproved && state.avatarApproved);
}

export function resolveElevenLabsVoiceSettings(tone: VoiceToneDirective = "natural"): {
  stability: number;
  similarity_boost: number;
  style: number;
} {
  switch (tone) {
    case "calm":
      return { stability: 0.72, similarity_boost: 0.85, style: 0.1 };
    case "energetic":
      return { stability: 0.35, similarity_boost: 0.8, style: 0.65 };
    case "natural":
    default:
      return { stability: 0.5, similarity_boost: 0.82, style: 0.3 };
  }
}
