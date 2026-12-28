import type { BrollTrackClip, SceneSegment } from "@sceneflow/timeline-schema";
import {
  insertImageClipAtPlayhead,
  splitBrollClipAtPlayhead,
  splitSegmentAtPlayhead,
} from "./nle-timeline-ops";

describe("Ticket 24 — NLE Timeline Operations", () => {
  it("inserts an image interruption at the exact playhead and keeps clips sorted", () => {
    const existing: BrollTrackClip[] = [
      {
        id: "c1",
        url: "https://example.com/a.mp4",
        title: "Template 1",
        source: "pexels",
        mediaType: "video",
        startMs: 0,
        endMs: 6000,
        fit: "cover",
        audioMode: "mute",
        showAvatarMedallion: true,
        startOffsetSec: 0,
      },
      {
        id: "c2",
        url: "https://example.com/b.mp4",
        title: "Template 2",
        source: "pexels",
        mediaType: "video",
        startMs: 6000,
        endMs: 12000,
        fit: "cover",
        audioMode: "mute",
        showAvatarMedallion: true,
        startOffsetSec: 0,
      },
    ];

    const updated = insertImageClipAtPlayhead(existing, {
      url: "https://images.unsplash.com/photo-1.jpg",
      title: "Product Shot",
      source: "unsplash",
      playheadMs: 3500,
      durationMs: 2500,
    });

    expect(updated).toHaveLength(3);
    expect(updated[1].mediaType).toBe("image");
    expect(updated[1].startMs).toBe(3500);
    expect(updated[1].endMs).toBe(6000);
  });

  it("splits a B-roll clip at playhead when cut is strictly inside the clip", () => {
    const clips: BrollTrackClip[] = [
      {
        id: "c1",
        url: "https://example.com/a.mp4",
        title: "Template 1",
        source: "pexels",
        mediaType: "video",
        startMs: 0,
        endMs: 8000,
        fit: "cover",
        audioMode: "mute",
        showAvatarMedallion: true,
        startOffsetSec: 1,
      },
    ];

    const split = splitBrollClipAtPlayhead(clips, 3000);
    expect(split).toHaveLength(2);
    expect(split[0].startMs).toBe(0);
    expect(split[0].endMs).toBe(3000);
    expect(split[1].startMs).toBe(3000);
    expect(split[1].endMs).toBe(8000);
    expect(split[1].startOffsetSec).toBe(4);
  });

  it("splits an avatar appearance segment at playhead and divides script text", () => {
    const segments: SceneSegment[] = [
      {
        id: "seg-1",
        role: "intro",
        startMs: 0,
        endMs: 6000,
        scriptText: "Bonjour tout le monde aujourd'hui on teste",
        language: "fr",
        avatarDisplayMode: "medallion",
        skipLipSyncOnFullBroll: false,
        words: [],
        citations: [],
      },
    ];

    const split = splitSegmentAtPlayhead(segments, 3000);
    expect(split).toHaveLength(2);
    expect(split[0].endMs).toBe(3000);
    expect(split[1].startMs).toBe(3000);
    expect(split[0].scriptText.length).toBeGreaterThan(0);
    expect(split[1].scriptText.length).toBeGreaterThan(0);
  });
});
