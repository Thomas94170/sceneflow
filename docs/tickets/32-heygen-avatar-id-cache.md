# 32: HeyGen Photo Avatar ID Persistence & Reuse (Eliminate Repeated $1.32 Photo Avatar Creation)

**Module:** Provider Router (`packages/provider-router`), Library Characters (`apps/web/src/lib/library-handlers.ts`), Workers (`apps/workers/src/index.ts`)
**Blocked by:** 27, 29, 30, 31
**Status:** done

---

## Problem
Currently, `HttpHeyGenAvatarProvider.renderTalkingHead` calls `POST https://api.heygen.com/v3/avatars` (`type: "photo"`, billed at **$1.32** per call by HeyGen) on **every single invocation** whenever `characterBaseImageUrl` is an `http(s)://` URL, and immediately discards the returned `avatarId` after calling `POST /v3/videos`.

This causes two major billing & reliability bugs:
1. **Repeated $1.32 charges** when generating a second video or another language for the same SceneFlow avatar.
2. **Orphaned $1.32 charges** if `/v3/videos` fails or times out after `/v3/avatars` has already succeeded, forcing the next retry to create yet another Photo Avatar.

---

## Goal
Persist the HeyGen `avatarId` (`heygenAvatarId`) on the SceneFlow character (`voiceProviderConfig.heygenAvatarId` and/or `voiceProviderConfig.heygenAvatarIdsByPortrait`) as soon as `POST /v3/avatars` succeeds, and reuse it on all subsequent `renderTalkingHead` calls for that portrait so `POST /v3/avatars` is called **at most once per portrait** (`$0.00` on subsequent video renders, only `~$0.1155` for `/v3/videos`).

---

## Scope

### Part A — `AvatarProvider` & `HttpHeyGenAvatarProvider` (`packages/provider-router`)
1. Extend `AvatarRenderInput` with optional:
   - `externalAvatarId?: string` (an already-registered HeyGen `avatar_id` to reuse directly without calling `POST /v3/avatars`).
   - `onExternalAvatarCreated?: (avatarId: string) => Promise<void> | void` (callback invoked **immediately** after `POST /v3/avatars` returns a `createdId`, before `/v3/videos` runs, so the ID is persisted even if `/v3/videos` later fails).
2. Extend `AvatarRenderOutput` with optional `externalAvatarId?: string`.
3. In `HttpHeyGenAvatarProvider.renderTalkingHead`:
   - If `input.externalAvatarId` is non-empty, skip `POST /v3/avatars` completely and pass `avatar_id: input.externalAvatarId` directly to `POST /v3/videos`.
   - Otherwise, when `POST /v3/avatars` succeeds and returns `createdId`, immediately `await input.onExternalAvatarCreated?.(createdId)` before calling `POST /v3/videos`, and include `externalAvatarId: createdId` in the returned result.

### Part B — Persist & Reuse in `library-handlers.ts`
1. Track `heygenAvatarIdsByPortrait?: Record<string, string>` (keyed by portrait URL / asset key) and `heygenAvatarId?: string` inside `character.voiceProviderConfig`.
   - Why keyed by portrait URL? If the user changes the portrait background (`action: "portrait"` with a new `bgImageUrl` or `bgColor`), `baseImageUrl` changes, so a new Photo Avatar is needed for the new visual; if the portrait is unchanged (e.g. generating English, French, Arabic videos on the same portrait), the cached `heygenAvatarId` is reused at **$0.00** avatar creation cost!
   - Note: Strip signed query params (`?X-Amz-...`) when keying by R2 path so refreshing a 24h signed URL for the **same** portrait still hits the cache!
2. In both `handleCreateCharacter` (`generateAvatarVideo === true`) and `handleUpdateCharacterPreview` (`action: "heygen_video"`):
   - Look up `cachedHeygenAvatarId = heygenAvatarIdsByPortrait[portraitCacheKey]`.
   - Pass `externalAvatarId: cachedHeygenAvatarId` and `onExternalAvatarCreated` (which persists `heygenAvatarId` + `heygenAvatarIdsByPortrait[portraitCacheKey]` into DB immediately via `updateCharacterAssets`, even if `/v3/videos` fails!).

### Part C — Reuse in Workers (`apps/workers/src/index.ts`)
1. Support optional `externalAvatarId` in worker render inputs (`SegmentedRenderJobInput`, etc.) and forward it to `avatarProvider.renderTalkingHead`.

---

## Required Tests (TDD)
1. **Unit (`packages/provider-router/src/ticket32.test.ts`)**:
   - Skips `POST /v3/avatars` when `externalAvatarId` is provided and calls `POST /v3/videos` directly with that ID.
   - Calls `onExternalAvatarCreated(createdId)` immediately when `/v3/avatars` succeeds, even if `/v3/videos` subsequently fails (so the ID is never lost).
   - Returns `externalAvatarId` in the output.
2. **Integration (`apps/web/src/app/api/library/characters/ticket32.integration.test.ts`)**:
   - First `action: "heygen_video"` call triggers `onExternalAvatarCreated` and persists `heygenAvatarIdsByPortrait` in `voiceProviderConfig` (even if `/v3/videos` fails on first try!).
   - Second `action: "heygen_video"` call (e.g. after switching language to French or retrying) passes the cached `externalAvatarId` to `renderTalkingHead` so HeyGen `/v3/avatars` is NOT called again.
   - Changing the portrait (`action: "portrait"` producing a new R2 object path) invalidates the cache key for the new portrait so a fresh Photo Avatar is created for the new look, while keeping the previous key intact.
3. **Full Jest suite + `tsc --noEmit` + `next build`**.
