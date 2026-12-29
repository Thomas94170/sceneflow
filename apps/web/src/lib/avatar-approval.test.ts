import { canUseAvatarInEditor, resolveElevenLabsVoiceSettings } from "./avatar-approval";

describe("Ticket 28 — Avatar Split Approval & Voice Directives", () => {
  it("requires both voiceApproved and avatarApproved before entering the NLE editor", () => {
    expect(canUseAvatarInEditor({ voiceApproved: false, avatarApproved: false })).toBe(false);
    expect(canUseAvatarInEditor({ voiceApproved: true, avatarApproved: false })).toBe(false);
    expect(canUseAvatarInEditor({ voiceApproved: false, avatarApproved: true })).toBe(false);
    expect(canUseAvatarInEditor({ voiceApproved: true, avatarApproved: true })).toBe(true);
  });

  it("maps voice tone directives to bounded ElevenLabs voice_settings", () => {
    const calm = resolveElevenLabsVoiceSettings("calm");
    const natural = resolveElevenLabsVoiceSettings("natural");
    const energetic = resolveElevenLabsVoiceSettings("energetic");

    expect(calm.stability).toBeGreaterThan(natural.stability);
    expect(energetic.style).toBeGreaterThan(natural.style);
    expect(energetic.stability).toBeLessThan(natural.stability);
  });
});
