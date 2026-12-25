# 18: Studio Workspace v3 — 3-Column Director, Listen & Approve, Asset Explorer & Image B-Roll

**Module:** Studio Editor & AI Director Copilot
**Blocked by:** 17
**Status:** done

**What to build:**
Refactor `/projects/[id]/edit` into a clean **3-column Studio Workspace** inspired by modern AI video studios (without copying any third-party brand), while preserving SceneFlow's A/B Hooks, Retention Loop, Timed Citations, and Agency Review:

1. **Left Column — Brief Card, Task Log, Listen & Approve, and Director Copilot:**
   - Compact **Brief Summary** + 5 visual tiles (`Style`, `Character`, `Voice`, `Format`, `Resolution`).
   - Collapsible **Task Execution Log** (*tasks completed* with step status, word count, audio duration).
   - **Listen & Approve Voice Gate (`POST /api/projects/[id]/voice-preview`):** generate & listen to the voice narration (exact duration + word count) and approve it before triggering full video GPU rendering (optional 1-click `Render MP4` still available).
   - **Iterative Director Prompt (`POST /api/projects/[id]/director-chat`):** bottom prompt input (*Describe the next step...* + `+ References`) backed by `OPENROUTER_API_KEY` (with deterministic rule-based fallback when key is empty) to update `SceneGraph` (durations, caption size, scripts, sources, B-rolls) in-place, enforcing auth (`403`), rate limiting (`429`), and bounded retries (`maxAttempts = 3`).

2. **Center Column — `Preview` | `Editor` Switch & Isolated Asset Viewer:**
   - Top bar: **`Preview`** | **`Editor`** toggle, **`Download`** button (exports latest rendered MP4), and **`Files`** quick toggle.
   - In **`Preview`** mode: shows either the clean 9:16 video player (`Play/Pause`, timecode, volume, fullscreen) OR **isolated preview** of any individual Image, Video, or Audio clicked in the right-hand `Files` explorer (with asset title underneath).
   - In **`Editor`** mode: shows our full timeline controls (Intro/Body segments, multi-clip B-roll track, timed `+ Add Source`, draggable `S/M/L/XL` captions, Auto/Manual duration & end-of-speech controls).

3. **Right Column — Session Assets (`Library` | `Files` | `Outputs`):**
   - **`Library` tab:** active `Character`, `Voice`, and `Brand Style` used in the project.
   - **`Files` tab:** structured folder explorer (`Images`, `Videos`, `Audio` with item counts, search bar `Find an asset...`, and breadcrumb `← Files > Images`), where clicking any asset previews it alone in the center viewer.
   - **`Outputs` tab/section:** session render history with thumbnails, `Ready` status, and click-to-play / download.

4. **Image-to-B-Roll Support (`mediaType: "video" | "image"`):**
   - Extend `BrollTrackClipSchema` with `mediaType: z.enum(["video", "image"]).default("video")` so Unsplash/uploaded images can be placed on the B-roll track (`startSec` → `endSec`).
   - Update `remotion-preview` to render `<img />` when `activeBrollClip.mediaType === "image"`, and update Modal `POST /compose` to animate image clips with a subtle Ken Burns `zoompan` over `[startMs..endMs]`.

**Acceptance criteria:**
- [x] `BrollTrackClipSchema` supports `mediaType: "video" | "image"` with unit tests.
- [x] `POST /api/projects/[id]/voice-preview` synthesizes & returns segment voice URLs + total duration/word count without running full video lip-sync; `POST /api/projects/[id]/director-chat` updates `SceneGraph` via OpenRouter (or deterministic fallback) with `403`, `429`, and bounded retries.
- [x] `/projects/[id]/edit` implements the 3-column layout (`Director & Brief` | `Preview / Editor` | `Library / Files / Outputs`), isolated asset preview, `Listen & Approve` voice player, and `Download` button.
- [x] Modal `POST /compose` animates `mediaType: "image"` B-roll clips with Ken Burns `zoompan`.
- [x] Jest unit & integration tests + Cypress E2E (`studio-v3.cy.ts`) pass with CI green.
