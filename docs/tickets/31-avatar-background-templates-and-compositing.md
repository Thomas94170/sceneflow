# 31: Avatar Background Templates (Pixabay/Pexels Presets, Saved Media & Bust Compositing)

**Module:** Templates Hub (`/library?tab=templates`), Library Characters (`/library/characters`), Modal (`/extract-frame`)
**Blocked by:** 20a, 28, 29, 30
**Status:** done

---

## Goal
Allow users to pick predefined or custom Pixabay/Pexels scene backgrounds (*Bureau*, *Espace*, *Nature*, *Factory*, *Studio*) for their AI Avatar medallion/portrait, save favorites into `saved-media`, and preview the bust cutout composited onto that background at **0 HeyGen credit cost**.

---

## Scope

### Part A — Predefined Background Presets & Custom Search (`/library?tab=templates`)
1. Define a clean catalog of **Avatar Background Presets** (`AVATAR_BG_PRESETS` in `apps/web/src/lib/avatar-bg-presets.ts`):
   - *Bureau moderne* (`modern office interior`)
   - *Espace / Sci-Fi* (`deep space nebula stars`)
   - *Nature* (`forest sunlight nature landscape`)
   - *Factory / Industrie* (`modern automated factory interior`)
   - *Studio minimal* (`minimalist studio backdrop`)
2. In `/library?tab=templates` (`apps/web/src/app/library/page.tsx`):
   - Add an **"Avatar Backgrounds"** section with 1-click preset category buttons (*Bureau*, *Espace*, *Nature*, *Factory*, *Studio*) — each displaying **5 proposed images** fetched via `/api/media/search?limit=5` (Pixabay/Pexels, with curated fallbacks) — plus a search input for custom queries.
   - Allow saving any of the 5 proposed (or searched) background images into `/api/library/saved-media` (`mediaType: "image"`).

### Part B — Modal `/extract-frame` Image Background Compositing (`services/gpu-inference/modal_app.py`)
1. Extend `ExtractFrameRequest` with optional `bgImageUrl: Optional[str] = None` and `blurBg: bool = True`.
2. When `bgImageUrl` is provided:
   - Download the background image, resize/crop (`ImageOps.fit`) to match the foreground frame dimensions, apply a subtle Gaussian blur (`radius=4`) when `blurBg=True` for studio depth-of-field, and composite the `rembg` (`u2netp`) bust cutout on top.

### Part C — Background Selector in `/library/characters`
1. Load both `AVATAR_BG_PRESETS` and the workspace's saved image backgrounds (`/api/library/saved-media`).
2. Allow selecting any preset or saved background (`bgImageUrl`) in both the creation form and the per-card `Fond` selector (`POST /api/library/characters/[id]/preview` with `action: "portrait"`), updating the portrait preview with **0 HeyGen credits**.

---

## Required Tests
1. **Unit (`apps/web/src/lib/avatar-bg-presets.test.ts`)**: validate `AVATAR_BG_PRESETS` catalog structure (`id`, `label`, `query`, `fallbackUrl`) and `resolveBackgroundPayload` (`bgColor` vs `bgImageUrl`).
2. **Integration (`apps/web`)**: `handleUpdateCharacterPreview` (`action: "portrait"`) passes `bgImageUrl` to `extractModalFrame` and updates `baseImageUrl` without calling HeyGen.
3. **Full Jest suite + `tsc --noEmit`** passing.
