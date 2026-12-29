# 24: B-Roll Image Interruptions, Clip Split, Draggable Captions & Timed Proof Track

**Module:** Modular NLE Editor Enhancements
**Blocked by:** 23
**Status:** done

---

## Goal
Complete the NLE Editor experience introduced in Ticket `23` by adding:
1. **Image Interruptions at Playhead**: insert uploaded or Unsplash stock images directly at `playheadMs` (`mediaType: "image"`), displayed with clean preview and `🖼` marker on the timeline.
2. **Timeline Split / Cut Tool (✂️)**: split a B-Roll clip or Avatar appearance cleanly at `playheadMs` via pure, unit-tested timeline helpers.
3. **Interactive Draggable Captions (`xPct`, `yPct`)**: drag subtitles directly on `EditorPreviewPlayer` to reposition them.
4. **Fact-Check Proofs in Preview & Timeline**: render active Brand-Kit-styled `Source: ...` badges in `EditorPreviewPlayer` and display a dedicated Proofs track on `MultiTrackTimeline`.

---

## Required Tests
- Unit tests (`apps/web/src/lib/nle-timeline-ops.test.ts`):
  - `insertImageClipAtPlayhead` inserts an image clip at the exact playhead with bounded duration.
  - `splitBrollClipAtPlayhead` splits a clip into two contiguous clips only when `playheadMs` is strictly inside `(startMs, endMs)`.
  - `splitSegmentAtPlayhead` splits an avatar appearance into two contiguous segments.
- Full Jest suite + `tsc --noEmit` passing.
