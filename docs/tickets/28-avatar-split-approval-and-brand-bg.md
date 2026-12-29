# 28: Avatar Split Voice/Video Approval, Bust Background Replacement & Voice Directives

**Module:** Library Characters (`/library/characters`), Modal (`/extract-frame`), Provider Router (`ElevenLabs`)
**Blocked by:** 27
**Status:** done

---

## Goal
Give the user full control on Step 4 (`/library/characters`) before entering the NLE Editor:
1. **No Auto-Redirect on Creation**: after creating an Avatar / Video Twin, stay on `/library/characters` so the user can watch the generated avatar and listen to the cloned voice.
2. **Split Voice vs Avatar Validation**:
   - Independent **✓ Valider la voix** and **✓ Valider l'avatar** toggles on each Video Twin card.
   - Ability to regenerate the avatar portrait/video (e.g. different `frameSec` or background color) without re-cloning the ElevenLabs voice, or test a custom script with the cloned voice without regenerating HeyGen.
   - **"Utiliser & Ouvrir l'Éditeur →"** unlocks only when both `voiceApproved` and `avatarApproved` are `true`.
3. **Bust Segmentation + Brand Kit / Studio Background**:
   - On Modal `/extract-frame`, accept `frameSec` (default `1.0`) and optional `bgColor` (hex, e.g. `#ffffff` studio white, `#0c0c10` dark, or workspace `brandKit.primaryColor`).
   - Use `rembg` + `Pillow` to isolate the speaker's bust and place it on the chosen solid background before sending to HeyGen.
4. **Custom Preview Script & Voice Tone Directive**:
   - Allow entering a custom preview script (`previewScript`) and selecting a voice tone (`"natural" | "calm" | "energetic"`) mapped to ElevenLabs `voice_settings` (`stability`, `style`).

---

## Required Tests
- Unit (`apps/web/src/lib/avatar-approval.test.ts`):
  - `canUseAvatarInEditor({ voiceApproved, avatarApproved })` returns `true` only when both are `true`.
  - `resolveElevenLabsVoiceSettings(tone)` maps `"calm"`, `"natural"`, `"energetic"` to valid ElevenLabs `stability`/`style` bounds.
- Full Jest suite + `tsc --noEmit` passing.
