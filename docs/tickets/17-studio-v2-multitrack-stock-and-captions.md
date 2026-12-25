# 17: Studio Timeline v2 — Multi-B-Roll Track, Stock Search (Pexels/Pixabay), Timed Sources & Draggable Captions

**Module:** Studio Editor & Compositing
**Blocked by:** 07, 08b, 11, 16b
**Status:** done

**What to build:**
Upgrade Studio Editor (`/projects/[id]/edit`), `@sceneflow/timeline-schema`, stock media search, and Modal FFmpeg compositing so creators can build rich multi-source videos with full visual control:

1. **Multi-Clip B-Roll Track + Stock Media Search (`Pexels` / `Pixabay`):**
   - Extend `SceneGraphSchema` with `brollTracks: BrollClip[]` (`id`, `url`, `title`, `source: "upload" | "pexels" | "pixabay"`, `startMs`, `endMs`, `fit: "contain" | "cover"`, `audioMode: "mute" | "duck_20db" | "original_only"`, `showAvatarMedallion: boolean`, `startOffsetSec`).
   - Add `GET /api/media/search?q=...&provider=all|pexels|pixabay` (workspace-authenticated, rate-limited `429`, `withBoundedRetry` max 3 attempts) querying **Pexels Video API** (`PEXELS_API_KEY`) and **Pixabay Video API** (`PIXABAY_API_KEY`), with a clean demo/fallback catalog when keys are empty in `.env`.
   - In Studio Editor, allow both **file upload** (`VideoUploadInput`) and **in-studio Stock Video Search** to insert as many B-roll clips as desired onto the timeline at exact `startSec` → `endSec`.

2. **Timed Sources / Citations Editor (Unlimited + Exact Second):**
   - Add `+ Add Source` UI in Studio Editor (`title`, `url`, `claimText`, `startSec`, `endSec`, `enabled` toggle, delete) alongside `Run Fact-Check`.
   - Persist custom and fact-checked citations in `claims_citations` and `sceneGraph.segments[].citations` so creators control exactly how many sources appear and at which second each `Source: ...` overlay is displayed.

3. **Draggable & Resizable Captions (`S / M / L / XL` + Mouse Drag on 9:16 Preview):**
   - Extend `SceneGraphSchema` with `captionStyle: { size: "S" | "M" | "L" | "XL", xPct: number, yPct: number }` (defaults: `size: "M"`, `xPct: 50`, `yPct: 72`).
   - In Studio Editor's `remotion-preview`, allow selecting caption size (`S`, `M`, `L`, `XL` YouTube-style) and **dragging the caption box directly with the mouse** (with gentle horizontal center snap at `50%`), persisting `(xPct, yPct)` in `SceneGraph`.

4. **Full FFmpeg Compositing on Modal (`POST /compose`):**
   - Add `POST /compose` to `services/gpu-inference/modal_app.py` to composite the final exported MP4: base avatar video + timed B-roll clips (`startMs`–`endMs`, `contain`/`cover`, audio mix) + avatar PiP medallion overlay during B-roll + ASS/drawtext 4-word synchronized captions at `(xPct, yPct)` & `S/M/L/XL` + timed `Source: ...` overlays.
   - Exported MP4 matches the interactive Studio preview.

**Acceptance criteria:**
- [x] `SceneGraphSchema` supports `brollTracks` and `captionStyle` (`size`, `xPct`, `yPct`) with backward compatibility and unit tests.
- [x] `GET /api/media/search` queries Pexels/Pixabay/Unsplash when keys are configured (with demo fallback when empty), enforces auth (`403`), rate limiting (`429`), and bounded retries (`maxAttempts = 3`).
- [x] Studio Editor supports multi-clip B-roll timeline (`startSec`–`endSec`), stock search modal/drawer, `+ Add Source` with custom `startSec`–`endSec`, `S/M/L/XL` caption size selector, and mouse drag-and-drop caption positioning.
- [x] Modal `POST /compose` renders the composited MP4 with B-rolls, medallion, captions, and source overlays; `workers` invokes `/compose` when `brollTracks` / `captionStyle` / `citations` are present.
- [x] Jest unit & integration tests + Cypress E2E (`studio-v2.cy.ts`) pass with CI green.
