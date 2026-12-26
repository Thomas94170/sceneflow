import { z } from "zod";

export const LanguageCodeSchema = z.enum(["en", "zh", "fr", "es", "ar", "de", "pt", "ja"]);
export type LanguageCode = z.infer<typeof LanguageCodeSchema>;

export const AspectRatioSchema = z.enum(["9:16", "16:9", "1:1", "4:5"]);
export type AspectRatio = z.infer<typeof AspectRatioSchema>;

export const AvatarDisplayModeSchema = z.enum(["medallion", "focus_cut"]);
export type AvatarDisplayMode = z.infer<typeof AvatarDisplayModeSchema>;

export const CitationOverlaySchema = z.object({
  id: z.string(),
  claimText: z.string(),
  sourceTitle: z.string(),
  sourceUrl: z.string().url(),
  verified: z.boolean().default(false),
  enabled: z.boolean().default(true),
  startMs: z.number().nonnegative(),
  endMs: z.number().positive(),
});

export const WordTimestampSchema = z.object({
  word: z.string(),
  startMs: z.number().nonnegative(),
  endMs: z.number().positive(),
});

export const AvatarOverlaySchema = z.object({
  enabled: z.boolean().default(true),
  shape: z.enum(["circle", "rounded_rect"]).default("circle"),
  position: z.enum(["bottom-left", "bottom-right", "top-left", "top-right"]).default("bottom-right"),
  size: z.enum(["S", "M", "L"]).default("M"),
});

export const BackgroundAudioModeSchema = z.enum(["mute", "duck_20db", "original_only"]);
export const BackgroundFitSchema = z.enum(["contain", "cover"]);

export const SceneSegmentSchema = z.object({
  id: z.string(),
  role: z.enum(["intro", "body"]),
  variantLabel: z.enum(["A", "B", "C"]).optional(),
  startMs: z.number().nonnegative(),
  endMs: z.number().positive(),
  scriptText: z.string(),
  language: LanguageCodeSchema.optional(),
  voiceId: z.string().optional(),
  avatarDisplayMode: AvatarDisplayModeSchema.optional(),
  /** When true, full-screen B-roll replaces avatar and skips GPU lip-sync compute */
  skipLipSyncOnFullBroll: z.boolean().default(false),
  avatarVideoUrl: z.string().url().optional(),
  brollMediaUrl: z.string().url().optional(),
  audioUrl: z.string().url().optional(),
  avatarOverlay: AvatarOverlaySchema.optional(),
  backgroundAudioMode: BackgroundAudioModeSchema.optional(),
  backgroundFit: BackgroundFitSchema.optional(),
  startOffsetSec: z.number().nonnegative().optional(),
  words: z.array(WordTimestampSchema).default([]),
  citations: z.array(CitationOverlaySchema).default([]),
});

export const DurationModeSchema = z.enum(["auto", "manual"]);
export const EndBehaviorSchema = z.enum(["stop_on_speech_end", "hold_until_target", "cut_at_sec"]);
export const CaptionSizeSchema = z.enum(["S", "M", "L", "XL"]);

export const CaptionStyleSchema = z.object({
  size: CaptionSizeSchema.default("M"),
  xPct: z.number().min(5).max(95).default(50),
  yPct: z.number().min(8).max(92).default(72),
});

export const BrollTrackClipSchema = z.object({
  id: z.string(),
  url: z.string().url(),
  title: z.string().default("B-Roll Clip"),
  source: z.enum(["upload", "pexels", "pixabay", "unsplash"]).default("upload"),
  mediaType: z.enum(["video", "image"]).optional(),
  startMs: z.number().nonnegative(),
  endMs: z.number().positive(),
  fit: BackgroundFitSchema.default("cover"),
  audioMode: BackgroundAudioModeSchema.default("mute"),
  showAvatarMedallion: z.boolean().default(true),
  startOffsetSec: z.number().nonnegative().default(0),
});

export const SceneGraphSchema = z.object({
  projectId: z.string(),
  appId: z.string().optional(),
  voiceId: z.string().optional(),
  language: LanguageCodeSchema.default("en"),
  rtl: z.boolean().default(false),
  fps: z.number().int().positive().default(30),
  aspectRatio: AspectRatioSchema.default("9:16"),
  characterId: z.string(),
  durationMode: DurationModeSchema.optional(),
  targetDurationSec: z.number().positive().optional(),
  introDurationSec: z.number().positive().optional(),
  endBehavior: EndBehaviorSchema.optional(),
  cutAtSec: z.number().positive().optional(),
  captionStyle: CaptionStyleSchema.optional(),
  brollTracks: z.array(BrollTrackClipSchema).optional(),
  segments: z.array(SceneSegmentSchema).min(1),
});

export type CaptionSize = z.infer<typeof CaptionSizeSchema>;
export type CaptionStyle = z.infer<typeof CaptionStyleSchema>;
export type BrollTrackClip = z.infer<typeof BrollTrackClipSchema>;

export type SceneSegment = z.infer<typeof SceneSegmentSchema>;
export type SceneGraph = z.infer<typeof SceneGraphSchema>;
export type CitationOverlay = z.infer<typeof CitationOverlaySchema>;
export type AvatarOverlay = z.infer<typeof AvatarOverlaySchema>;
export type BackgroundAudioMode = z.infer<typeof BackgroundAudioModeSchema>;
export type BackgroundFit = z.infer<typeof BackgroundFitSchema>;
export type DurationMode = z.infer<typeof DurationModeSchema>;
export type EndBehavior = z.infer<typeof EndBehaviorSchema>;

export function resolveSegmentDurationMs(input: {
  role: "intro" | "body";
  startMs: number;
  currentDurationMs: number;
  speechDurationMs: number;
  durationMode?: DurationMode;
  introDurationSec?: number;
  targetDurationSec?: number;
  endBehavior?: EndBehavior;
  cutAtSec?: number;
}): { durationMs: number; warning?: string } {
  const mode = input.durationMode ?? "auto";
  const speechPlusPad = Math.max(1000, input.speechDurationMs + 300);

  if (mode === "auto") {
    return { durationMs: speechPlusPad };
  }

  if (input.role === "intro") {
    const desiredMs = input.introDurationSec ? Math.round(input.introDurationSec * 1000) : input.currentDurationMs;
    if (input.speechDurationMs > desiredMs) {
      return {
        durationMs: speechPlusPad,
        warning: `Intro auto-extended from ${(desiredMs / 1000).toFixed(1)}s to ${(speechPlusPad / 1000).toFixed(1)}s so speech is not cut off.`,
      };
    }
    return { durationMs: desiredMs };
  }

  const desiredTotalMs = input.targetDurationSec
    ? Math.round(input.targetDurationSec * 1000)
    : input.startMs + input.currentDurationMs;
  const desiredSegMs = Math.max(1000, desiredTotalMs - input.startMs);

  if (input.speechDurationMs > desiredSegMs) {
    return {
      durationMs: speechPlusPad,
      warning: `Body auto-extended from ${(desiredSegMs / 1000).toFixed(1)}s to ${(speechPlusPad / 1000).toFixed(1)}s so speech is not cut off.`,
    };
  }

  const endBehavior = input.endBehavior ?? "stop_on_speech_end";
  if (endBehavior === "hold_until_target") {
    return { durationMs: desiredSegMs };
  }
  if (endBehavior === "cut_at_sec" && typeof input.cutAtSec === "number") {
    const cutSegMs = Math.round(input.cutAtSec * 1000) - input.startMs;
    if (cutSegMs < input.speechDurationMs) {
      return {
        durationMs: speechPlusPad,
        warning: `Cut time (${input.cutAtSec}s) is shorter than speech; auto-extended to ${((input.startMs + speechPlusPad) / 1000).toFixed(1)}s.`,
      };
    }
    return { durationMs: Math.min(desiredSegMs, cutSegMs) };
  }

  return { durationMs: Math.min(desiredSegMs, speechPlusPad) };
}
