import { NextResponse } from "next/server";
import { fetchWithBoundedRetry } from "@sceneflow/provider-router";
import { filterStarterTemplates, type StarterTemplate } from "./apps-catalog";

export interface HydratedTemplate extends StarterTemplate {
  previewVideoUrl: string;
  previewThumbnailUrl?: string;
  source: "pixabay" | "pexels" | "none";
}

interface TemplatesDeps {
  pixabayApiKey?: string;
  pexelsApiKey?: string;
  fetchFn?: typeof fetch;
  backoffMs?: number;
}

interface CachedStockClip {
  url: string;
  thumbnailUrl?: string;
  source: "pixabay" | "pexels" | "none";
  expiresAt: number;
}

const CACHE_TTL_MS = 15 * 60 * 1000;
const stockQueryCache = new Map<string, CachedStockClip>();

export function resetTemplatesCacheForTests(): void {
  stockQueryCache.clear();
}

async function resolveLiveStockVideo(
  query: string,
  deps: TemplatesDeps,
  pixabayId?: number,
): Promise<{
  url: string;
  thumbnailUrl?: string;
  source: "pixabay" | "pexels" | "none";
  live: boolean;
}> {
  const cacheKey = pixabayId ? `id:${pixabayId}` : `q:${query}`;
  const now = Date.now();
  const cached = stockQueryCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return {
      url: cached.url,
      thumbnailUrl: cached.thumbnailUrl,
      source: cached.source,
      live: cached.source !== "none",
    };
  }

  const pixabayKey = deps.pixabayApiKey ?? process.env.PIXABAY_API_KEY ?? "";
  const pexelsKey = deps.pexelsApiKey ?? process.env.PEXELS_API_KEY ?? "";

  if (!pixabayKey && !pexelsKey) {
    return { url: "", source: "none", live: false };
  }

  const encodedQ = encodeURIComponent(query);

  if (pixabayKey) {
    try {
      const apiUrl = pixabayId
        ? `https://pixabay.com/api/videos/?key=${encodeURIComponent(pixabayKey)}&id=${pixabayId}`
        : `https://pixabay.com/api/videos/?key=${encodeURIComponent(pixabayKey)}&q=${encodedQ}&per_page=3`;
      const res = await fetchWithBoundedRetry(
        apiUrl,
        {},
        { fetchFn: deps.fetchFn, backoffMs: deps.backoffMs },
      );
      if (res.ok) {
        const data = (await res.json()) as {
          hits?: Array<{
            videos?: {
              medium?: { url?: string; thumbnail?: string };
              small?: { url?: string; thumbnail?: string };
            };
          }>;
        };
        const hit = data.hits?.[0];
        const videoUrl = hit?.videos?.medium?.url ?? hit?.videos?.small?.url;
        const thumbUrl = hit?.videos?.medium?.thumbnail ?? hit?.videos?.small?.thumbnail;
        if (videoUrl) {
          stockQueryCache.set(cacheKey, {
            url: videoUrl,
            thumbnailUrl: thumbUrl,
            source: "pixabay",
            expiresAt: now + CACHE_TTL_MS,
          });
          return { url: videoUrl, thumbnailUrl: thumbUrl, source: "pixabay", live: true };
        }
      }
    } catch {
      // Fall through to Pexels or demo fallback
    }
  }

  if (pexelsKey) {
    try {
      const res = await fetchWithBoundedRetry(
        `https://api.pexels.com/videos/search?query=${encodedQ}&per_page=3`,
        { headers: { Authorization: pexelsKey } },
        { fetchFn: deps.fetchFn, backoffMs: deps.backoffMs },
      );
      if (res.ok) {
        const data = (await res.json()) as {
          videos?: Array<{
            image?: string;
            video_files?: Array<{ link?: string; quality?: string }>;
          }>;
        };
        const video = data.videos?.[0];
        const file =
          video?.video_files?.find((f) => f.quality === "hd") ??
          video?.video_files?.[0];
        if (file?.link) {
          stockQueryCache.set(cacheKey, {
            url: file.link,
            thumbnailUrl: video?.image,
            source: "pexels",
            expiresAt: now + CACHE_TTL_MS,
          });
          return {
            url: file.link,
            thumbnailUrl: video?.image,
            source: "pexels",
            live: true,
          };
        }
      }
    } catch {
      // Fall through to demo fallback
    }
  }

  return { url: "", source: "none", live: false };
}

export async function handleListTemplates(req: Request, deps: TemplatesDeps = {}) {
  try {
    const url = new URL(req.url);
    const target = url.searchParams.get("target") ?? undefined;
    const aspectRatio = url.searchParams.get("aspectRatio") ?? undefined;
    const appId = url.searchParams.get("appId") ?? undefined;
    const query = url.searchParams.get("q") ?? undefined;

    const matching = filterStarterTemplates({ target, aspectRatio, appId, query });
    const hasApiKey = Boolean(
      (deps.pixabayApiKey ?? process.env.PIXABAY_API_KEY ?? "") ||
        (deps.pexelsApiKey ?? process.env.PEXELS_API_KEY ?? ""),
    );

    let anyLive = false;
    const templates: HydratedTemplate[] = await Promise.all(
      matching.map(async (tpl) => {
        const stock = await resolveLiveStockVideo(tpl.stockQuery, deps, tpl.pixabayId);
        if (stock.live) anyLive = true;
        return {
          ...tpl,
          previewVideoUrl: stock.url,
          previewThumbnailUrl: stock.thumbnailUrl,
          source: stock.source,
        };
      }),
    );

    return NextResponse.json(
      {
        mode: anyLive ? "live" : hasApiKey ? "provider_empty" : "missing_api_key",
        templates,
      },
      { status: 200 },
    );
  } catch (err) {
    console.error("[templates] GET error:", err);
    return NextResponse.json({ error: "Failed to load templates" }, { status: 500 });
  }
}
