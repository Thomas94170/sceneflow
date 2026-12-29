import type { BrollTrackClip, SceneSegment } from "@sceneflow/timeline-schema";

export function insertImageClipAtPlayhead(
  clips: BrollTrackClip[],
  input: {
    url: string;
    title: string;
    source?: "upload" | "pexels" | "pixabay" | "unsplash";
    playheadMs: number;
    durationMs?: number;
  },
): BrollTrackClip[] {
  const startMs = Math.max(0, Math.round(input.playheadMs));
  const durationMs = Math.max(1000, Math.round(input.durationMs ?? 3000));
  const newClip: BrollTrackClip = {
    id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    url: input.url,
    title: input.title,
    source: input.source ?? "unsplash",
    mediaType: "image",
    startMs,
    endMs: startMs + durationMs,
    fit: "cover",
    audioMode: "mute",
    showAvatarMedallion: true,
    startOffsetSec: 0,
  };
  return [...clips, newClip].sort((a, b) => a.startMs - b.startMs);
}

export function splitBrollClipAtPlayhead(
  clips: BrollTrackClip[],
  playheadMs: number,
): BrollTrackClip[] {
  const cut = Math.round(playheadMs);
  const next: BrollTrackClip[] = [];
  for (const clip of clips) {
    if (cut > clip.startMs + 250 && cut < clip.endMs - 250) {
      next.push(
        { ...clip, endMs: cut },
        {
          ...clip,
          id: `${clip.id}-part2-${cut}`,
          startMs: cut,
          startOffsetSec:
            clip.startOffsetSec + Number(((cut - clip.startMs) / 1000).toFixed(2)),
        },
      );
    } else {
      next.push(clip);
    }
  }
  return next;
}

export function splitSegmentAtPlayhead(
  segments: SceneSegment[],
  playheadMs: number,
): SceneSegment[] {
  const cut = Math.round(playheadMs);
  const next: SceneSegment[] = [];
  for (const seg of segments) {
    if (cut > seg.startMs + 250 && cut < seg.endMs - 250) {
      const words = seg.scriptText.trim().split(/\s+/).filter(Boolean);
      const ratio = (cut - seg.startMs) / Math.max(1, seg.endMs - seg.startMs);
      const splitIdx = Math.max(1, Math.min(words.length - 1, Math.round(words.length * ratio)));
      const firstText = words.length > 1 ? words.slice(0, splitIdx).join(" ") : seg.scriptText;
      const secondText = words.length > 1 ? words.slice(splitIdx).join(" ") : seg.scriptText;

      next.push(
        { ...seg, endMs: cut, scriptText: firstText },
        {
          ...seg,
          id: `${seg.id}-part2-${cut}`,
          role: "body",
          startMs: cut,
          scriptText: secondText,
        },
      );
    } else {
      next.push(seg);
    }
  }
  return next;
}
