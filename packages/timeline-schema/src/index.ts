import { z } from "zod";

export const LanguageCodeSchema = z.enum(["en", "zh", "fr", "es", "ar", "de", "pt", "ja"]);
export type LanguageCode = z.infer<typeof LanguageCodeSchema>;

export const AspectRatioSchema = z.enum(["9:16", "16:9", "4:5"]);
export type AspectRatio = z.infer<typeof AspectRatioSchema>;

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

export const SceneGraphSchema = z.object({
  projectId: z.string(),
  language: LanguageCodeSchema.default("en"),
  rtl: z.boolean().default(false),
  fps: z.number().int().positive().default(30),
  aspectRatio: AspectRatioSchema.default("9:16"),
  characterId: z.string(),
  segments: z.array(SceneSegmentSchema).min(1),
});

export type SceneSegment = z.infer<typeof SceneSegmentSchema>;
export type SceneGraph = z.infer<typeof SceneGraphSchema>;
export type CitationOverlay = z.infer<typeof CitationOverlaySchema>;
export type AvatarOverlay = z.infer<typeof AvatarOverlaySchema>;
export type BackgroundAudioMode = z.infer<typeof BackgroundAudioModeSchema>;
export type BackgroundFit = z.infer<typeof BackgroundFitSchema>;
