import { NextResponse } from "next/server";
import { isWorkspaceMember, type DrizzleDb } from "@sceneflow/db";
import { fetchWithBoundedRetry } from "@sceneflow/provider-router";
import { getRuntimeDb } from "./db-runtime";
import { checkRateLimit } from "./rate-limit";
import { isValidUuid } from "./validation";

export interface StockMediaItem {
  id: string;
  title: string;
  url: string;
  thumbnailUrl?: string;
  durationSec: number;
  mediaType?: "video" | "image";
  source: "pexels" | "pixabay" | "unsplash";
}

export interface MediaSearchDeps {
  db?: DrizzleDb;
  pexelsApiKey?: string;
  pixabayApiKey?: string;
  unsplashAccessKey?: string;
  fetchFn?: typeof fetch;
  backoffMs?: number;
}

const DEMO_FALLBACK_CLIPS: StockMediaItem[] = [
  {
    id: "demo-pexels-studio",
    title: "AI Studio Desk (Demo Stock)",
    url: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4",
    durationSec: 15,
    source: "pexels",
  },
  {
    id: "demo-pixabay-tech",
    title: "Modern Tech Workspace (Demo Stock)",
    url: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4",
    durationSec: 15,
    source: "pixabay",
  },
];

export async function handleMediaSearch(req: Request, deps: MediaSearchDeps = {}) {
  try {
    const url = new URL(req.url);
    const workspaceId = url.searchParams.get("workspaceId");
    const userId = url.searchParams.get("userId") ?? req.headers.get("x-user-id");
    const query = (url.searchParams.get("q") ?? "").trim();
    const provider = url.searchParams.get("provider") ?? "all";
    const mediaType = url.searchParams.get("mediaType") ?? "video";

    if (!workspaceId || !userId || !isValidUuid(workspaceId)) {
      return NextResponse.json({ error: "Valid workspaceId and userId are required" }, { status: 400 });
    }

    const rl = checkRateLimit(`media-search:${workspaceId}`, 30, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Too many media search requests" }, { status: 429 });
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const pexelsKey = deps.pexelsApiKey ?? process.env.PEXELS_API_KEY ?? "";
    const pixabayKey = deps.pixabayApiKey ?? process.env.PIXABAY_API_KEY ?? "";
    const unsplashKey = deps.unsplashAccessKey ?? process.env.UNSPLASH_ACCESS_KEY ?? "";

    if (!pexelsKey && !pixabayKey && !unsplashKey) {
      return NextResponse.json(
        {
          items: DEMO_FALLBACK_CLIPS,
          mode: "demo_fallback",
        },
        { status: 200 },
      );
    }

    const searchQ = encodeURIComponent(query || "technology");
    const items: StockMediaItem[] = [];

    if (mediaType === "image") {
      if (pexelsKey && (provider === "all" || provider === "pexels")) {
        const res = await fetchWithBoundedRetry(
          `https://api.pexels.com/v1/search?query=${searchQ}&per_page=5`,
          { headers: { Authorization: pexelsKey } },
          { fetchFn: deps.fetchFn, backoffMs: deps.backoffMs },
        );
        const data = (await res.json()) as {
          photos?: Array<{ id: number; alt?: string; src?: { large2x?: string; large?: string } }>;
        };
        for (const p of data.photos ?? []) {
          const imgUrl = p.src?.large2x ?? p.src?.large;
          if (imgUrl) {
            items.push({
              id: `pexels-img-${p.id}`,
              title: p.alt || `Pexels: ${query || "background"} #${p.id}`,
              url: imgUrl,
              thumbnailUrl: imgUrl,
              durationSec: 0,
              mediaType: "image",
              source: "pexels",
            });
          }
        }
      }

      if (pixabayKey && (provider === "all" || provider === "pixabay")) {
        const res = await fetchWithBoundedRetry(
          `https://pixabay.com/api/?key=${encodeURIComponent(pixabayKey)}&q=${searchQ}&image_type=photo&per_page=5`,
          { method: "GET" },
          { fetchFn: deps.fetchFn, backoffMs: deps.backoffMs },
        );
        const data = (await res.json()) as {
          hits?: Array<{ id: number; tags?: string; largeImageURL?: string; webformatURL?: string }>;
        };
        for (const h of data.hits ?? []) {
          const imgUrl = h.largeImageURL ?? h.webformatURL;
          if (imgUrl) {
            items.push({
              id: `pixabay-img-${h.id}`,
              title: h.tags ? h.tags.split(",")[0].trim() : `Pixabay #${h.id}`,
              url: imgUrl,
              thumbnailUrl: h.webformatURL ?? imgUrl,
              durationSec: 0,
              mediaType: "image",
              source: "pixabay",
            });
          }
        }
      }

      return NextResponse.json(
        { items: items.slice(0, 5), mode: "live_api" },
        { status: 200 },
      );
    }

    if (pexelsKey && (provider === "all" || provider === "pexels")) {
      const res = await fetchWithBoundedRetry(
        `https://api.pexels.com/videos/search?query=${searchQ}&per_page=6`,
        {
          headers: { Authorization: pexelsKey },
        },
        { fetchFn: deps.fetchFn, backoffMs: deps.backoffMs },
      );
      const data = (await res.json()) as {
        videos?: Array<{
          id: number;
          duration?: number;
          image?: string;
          video_files?: Array<{ link: string; quality?: string; width?: number }>;
        }>;
      };
      for (const v of data.videos ?? []) {
        const file =
          v.video_files?.find((f) => f.quality === "hd") ?? v.video_files?.[0];
        if (file?.link) {
          items.push({
            id: `pexels-${v.id}`,
            title: query ? `Pexels: ${query} #${v.id}` : `Pexels Clip #${v.id}`,
            url: file.link,
            thumbnailUrl: v.image,
            durationSec: v.duration ?? 10,
            source: "pexels",
          });
        }
      }
    }

    if (pixabayKey && (provider === "all" || provider === "pixabay")) {
      const res = await fetchWithBoundedRetry(
        `https://pixabay.com/api/videos/?key=${encodeURIComponent(pixabayKey)}&q=${searchQ}&per_page=6`,
        {},
        { fetchFn: deps.fetchFn, backoffMs: deps.backoffMs },
      );
      const data = (await res.json()) as {
        hits?: Array<{
          id: number;
          tags?: string;
          duration?: number;
          videos?: { medium?: { url?: string }; small?: { url?: string } };
        }>;
      };
      for (const h of data.hits ?? []) {
        const videoUrl = h.videos?.medium?.url ?? h.videos?.small?.url;
        if (videoUrl) {
          items.push({
            id: `pixabay-${h.id}`,
            title: h.tags ? `Pixabay: ${h.tags.split(",")[0].trim()}` : `Pixabay Clip #${h.id}`,
            url: videoUrl,
            durationSec: h.duration ?? 10,
            source: "pixabay",
          });
        }
      }
    }

    if (unsplashKey && (provider === "all" || provider === "unsplash")) {
      const res = await fetchWithBoundedRetry(
        `https://api.unsplash.com/search/photos?query=${searchQ}&per_page=6`,
        {
          headers: { Authorization: `Client-ID ${unsplashKey}` },
        },
        { fetchFn: deps.fetchFn, backoffMs: deps.backoffMs },
      );
      const data = (await res.json()) as {
        results?: Array<{
          id: string;
          alt_description?: string | null;
          urls?: { regular?: string; small?: string };
        }>;
      };
      for (const p of data.results ?? []) {
        const imgUrl = p.urls?.regular ?? p.urls?.small;
        if (imgUrl) {
          items.push({
            id: `unsplash-${p.id}`,
            title: p.alt_description ? `Unsplash: ${p.alt_description.slice(0, 40)}` : `Unsplash Photo #${p.id}`,
            url: imgUrl,
            thumbnailUrl: p.urls?.small,
            durationSec: 5,
            mediaType: "image",
            source: "unsplash",
          });
        }
      }
    }

    return NextResponse.json({ items, mode: "live" }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to search stock media" },
      { status: 500 },
    );
  }
}
