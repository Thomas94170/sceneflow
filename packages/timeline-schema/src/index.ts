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
