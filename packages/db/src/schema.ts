import {
  boolean,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  emailVerified: boolean("email_verified").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const authTokens = pgTable("auth_tokens", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  purpose: text("purpose").$type<"verify_email" | "reset_password">().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const workspaces = pgTable("workspaces", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  playbookType: text("playbook_type").$type<"creator" | "agency" | "newsroom" | "business">().notNull(),
  planTier: text("plan_tier").$type<"starter" | "growth" | "agency">().notNull().default("starter"),
  byokKeysJson: jsonb("byok_keys_json").notNull().default({}),
  brandKitJson: jsonb("brand_kit_json").notNull().default({}),
  creditBalance: integer("credit_balance").notNull().default(0),
  autoRenderMonthlyCap: integer("auto_render_monthly_cap").notNull().default(10),
  c2paEnabled: boolean("c2pa_enabled").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const workspaceMembers = pgTable("workspace_members", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  role: text("role").$type<"admin" | "creator" | "reviewer" | "client">().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const consentChallenges = pgTable("consent_challenges", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  code: text("code").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const libraryCharacters = pgTable("library_characters", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  avatarType: text("avatar_type")
    .$type<"video_twin" | "synthetic_photo">()
    .notNull()
    .default("synthetic_photo"),
  baseImageUrl: text("base_image_url").notNull(),
  referenceVideoUrl: text("reference_video_url"),
  extractedVoiceRefUrl: text("extracted_voice_ref_url"),
  consentTranscript: text("consent_transcript"),
  pulidEmbeddingRef: text("pulid_embedding_ref"),
  voiceProviderConfig: jsonb("voice_provider_config").notNull().default({}),
  consentVerificationUrl: text("consent_verification_url"),
  consentType: text("consent_type").$type<"video_declaration" | "signed_document">(),
  consentStatus: text("consent_status")
    .$type<"pending" | "verified" | "rejected">()
    .notNull()
    .default("pending"),
  consentDeclaredName: text("consent_declared_name"),
  consentExtractedText: text("consent_extracted_text"),
  consentVerifiedAt: timestamp("consent_verified_at", { withTimezone: true }),
  consentChallengeId: uuid("consent_challenge_id").references(() => consentChallenges.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const directorRules = pgTable("director_rules", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  source: text("source").$type<"manual" | "ab_test" | "retention_audit">().notNull(),
  ruleText: text("rule_text").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  confidenceScore: real("confidence_score").notNull().default(1.0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const projects = pgTable("projects", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  status: text("status").$type<"draft" | "in_review" | "approved" | "published">().notNull().default("draft"),
  sceneGraphJson: jsonb("scene_graph_json").notNull().default({}),
  sourceTrigger: text("source_trigger")
    .$type<"manual" | "rss" | "notion" | "slack" | "webhook">()
    .notNull()
    .default("manual"),
  externalId: text("external_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const projectVariants = pgTable("project_variants", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  variantLabel: text("variant_label").$type<"A" | "B" | "C">(),
  format: text("format").$type<"9:16" | "16:9" | "carousel_4_5" | "thumbnail_16_9">().notNull(),
  renderUrl: text("render_url"),
  publishedPostUrl: text("published_post_url"),
  isWinner: boolean("is_winner").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const creditLedger = pgTable("credit_ledger", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  delta: integer("delta").notNull(),
  reason: text("reason").notNull(),
  stripeEventId: text("stripe_event_id").unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const analyticsRetention = pgTable("analytics_retention", {
  id: uuid("id").defaultRandom().primaryKey(),
  variantId: uuid("variant_id")
    .notNull()
    .references(() => projectVariants.id, { onDelete: "cascade" }),
  platform: text("platform").$type<"youtube" | "tiktok" | "instagram" | "linkedin">().notNull(),
  sourceType: text("source_type").$type<"oauth_api" | "screenshot_vision">().notNull(),
  retentionCurveJson: jsonb("retention_curve_json").notNull().default([]),
  views: integer("views").notNull().default(0),
  avgWatchTimeSec: real("avg_watch_time_sec").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const claimsCitations = pgTable("claims_citations", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  claimText: text("claim_text").notNull(),
  sourceUrl: text("source_url"),
  verificationStatus: text("verification_status")
    .$type<"verified" | "unverified">()
    .notNull()
    .default("unverified"),
  overlayEnabled: boolean("overlay_enabled").notNull().default(true),
  timecodeStartMs: integer("timecode_start_ms").notNull().default(0),
  timecodeEndMs: integer("timecode_end_ms").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const reviewComments = pgTable("review_comments", {
  id: uuid("id").defaultRandom().primaryKey(),
  projectId: uuid("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  authorName: text("author_name").notNull(),
  timecodeMs: integer("timecode_ms").notNull().default(0),
  layerTarget: text("layer_target"),
  body: text("body").notNull(),
  resolved: boolean("resolved").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const workspaceIntegrations = pgTable("workspace_integrations", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  provider: text("provider").$type<"youtube" | "tiktok" | "instagram" | "linkedin">().notNull(),
  encryptedAccessToken: text("encrypted_access_token").notNull(),
  encryptedRefreshToken: text("encrypted_refresh_token"),
  externalAccountName: text("external_account_name"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const workspaceSavedMedia = pgTable("workspace_saved_media", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  provider: text("provider").$type<"pixabay" | "unsplash">().notNull(),
  externalId: text("external_id").notNull(),
  mediaType: text("media_type").$type<"video" | "image">().notNull().default("video"),
  title: text("title").notNull(),
  previewUrl: text("preview_url").notNull(),
  thumbnailUrl: text("thumbnail_url"),
  aspectRatio: text("aspect_ratio").notNull().default("16:9"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const workspaceUserFiles = pgTable("workspace_user_files", {
  id: uuid("id").defaultRandom().primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  mediaType: text("media_type").$type<"video" | "image" | "audio">().notNull().default("video"),
  fileUrl: text("file_url").notNull(),
  fileSizeBytes: integer("file_size_bytes").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
