# 23: Gated Creation Funnel & Modular NLE Editor

**Module:** Funnel Orchestration, Multi-Template Base Video, Multilingual Avatar Appearances & Modular NLE Editor
**Blocked by:** 04b, 05, 11, 12, 13, 21, 22
**Supersedes (UI):** 18 (replaces the 3-column monolithic `/projects/[id]/edit` layout while keeping backend APIs intact)
**Status:** done

---

## Goal
Align SceneFlow with a real video-editor workflow: a **strict, gated step-by-step funnel** where the user cannot skip ahead without validating each stage (either creating a new asset or reusing an existing one), culminating in a **clean, modular NLE Editor** (`/projects/[id]/edit`).

---

## End-to-End Gated Funnel

1. **Step 1 — Workspace**
   - Create a workspace or select an existing workspace (`1 workspace = 1 Brand Kit`; future plans will gate workspace count, e.g., Starter = 2 workspaces).
   - **Gate:** active `workspaceId` selected.

2. **Step 2 — Brand Kit (`/library/brand`)**
   - Reuse the workspace's existing Brand Kit or configure/save it (primary/accent colors, LTR & RTL fonts, logo, C2PA).
   - Brand Kit styles are applied to captions, citation badges, and overlays in the NLE preview/render.
   - **Gate:** Brand Kit saved/confirmed for the workspace.

3. **Step 3 — Base Video Creation (`/dashboard`)**
   - Multi-select **1 to 10 video templates** by clicking template cards (no photo insertion in this step for now; deferred to Ticket `24`).
   - Write the script / prompt and generate the base video preview right below.
   - User clicks **Reject** (regenerate/adjust) or **Approve** (persists the base video on the project and advances to Step 4).
   - **Gate:** base video explicitly approved (`approvedBaseVideo`).

4. **Step 4 — Avatar Selection or Creation (`/library/characters`)**
   - **Reuse** an existing Avatar (Video Twin / synthetic + voice), OR
   - **Create** a new Avatar via ~1 min guided recording (spoken consent phrase + ~30s natural speech → extracts face twin + voice timbre).
   - **Gate:** `characterId` (+ `voiceId`) selected/created and ready.

5. **Step 5 — Modular NLE Editor (`/projects/[id]/edit`)**
   - Refactor the 2,226-line `apps/web/src/app/projects/[id]/edit/page.tsx` monolith into dedicated external components under `apps/web/src/components/editor/`:
     - `EditorTopBar.tsx`: project breadcrumb, aspect ratio switcher (`16:9`, `9:16`, `1:1`, `4:5`), save status, Undo/Redo, `Export`.
     - `MediaBinPanel.tsx`: `Médias` / `Sous-titres` tabs, `Tous / Vidéo / Images / Audio` filters, search & upload, pre-populated with the approved base video and avatar assets.
     - `EditorPreviewPlayer.tsx`: ratio-aware canvas, transport controls (`Play/Pause`, timecode, frame step, loop, volume), Brand Kit-styled captions & citations, and avatar rendering.
     - `MultiTrackTimeline.tsx`: multi-track timeline (`+ Piste vidéo`, `+ Piste audio`, select/cut/link tools, zoom, time ruler).
     - `AvatarAppearancesPanel.tsx`: configure **N successive avatar appearances**, each with:
       - `scriptText` (own script per appearance)
       - `language` (independent language per appearance)
       - `displayMode`: `"medallion"` (PiP overlay while base video continues) or `"focus_cut"` (base video pauses/cuts, avatar speaks full-screen, base video resumes)
     - `FactCheckPanel.tsx` (optional): run fact-check or skip explicitly (`"No fact-check needed"`), toggle multiple timed proofs.

6. **Post-Editor Flow (Existing Modules)**
   - **Step 6 — External Review (`/review/[token]`)**: optional shareable link with timecoded comments & approval gate.
   - **Step 7 — Calendar / Publish (`/publish`) or Direct Download**: optional social scheduling or direct MP4 download.
   - **Step 8 — Analytics (`/analytics`)**: retention & performance tracking.

---

## Out of Scope (Deferred to Ticket 24)
- Photo/image interruption insertion inside Step 3 (Base Video) — keep Step 3 video-templates-only until the core funnel is rock solid.
- Multiple Brand Kits per workspace (will be tied to subscription tiers later).
- Advanced NLE track effects/transitions beyond core multi-track cut, avatar medallion/focus-cut, captions, and optional fact-check overlays.

---

## Required Tests (Zero Regression Gate)
1. **Unit (`packages/timeline-schema`)**: `1:1` aspect ratio, per-segment `language`, `voiceId`, `displayMode: "medallion" | "focus_cut"`, and funnel step validation helpers.
2. **Unit/Integration (`apps/web`)**:
   - Multi-template selection (1..10 cap) & base video approval state transition.
   - Funnel gate enforcement (cannot jump to Step 5 if Brand Kit, Base Video, or Avatar is missing).
   - Modular editor components & existing project/render/fact-check routes remain green.
3. **Full Jest suite** passing on `feat/ticket-23-funnel-and-modular-nle-editor` before merge.
