"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import {
  SCENEFLOW_APPS,
  TEMPLATE_TARGETS,
  type TemplateTarget,
} from "@/lib/apps-catalog";
import { AvatarBackgroundTemplatesSection } from "@/components/AvatarBackgroundTemplatesSection";
import { readClientSession } from "@/lib/client-session";
import type { StockMediaItem } from "@/lib/media-search-handlers";
import type { HydratedTemplate } from "@/lib/templates-handlers";

interface SavedMediaItem {
  id: string;
  provider: "pixabay" | "unsplash";
  externalId: string;
  mediaType: "video" | "image";
  title: string;
  previewUrl: string;
  thumbnailUrl?: string | null;
  aspectRatio: string;
}

function LibraryTemplatesContent() {
  const searchParams = useSearchParams();
  const initialApp = searchParams.get("app") || "All";

  const [selectedTarget, setSelectedTarget] = useState<TemplateTarget | "All">("All");
  const [selectedRatio, setSelectedRatio] = useState<"All" | "9:16" | "16:9">("All");
  const [selectedApp, setSelectedApp] = useState<string>(initialApp);
  const [query, setQuery] = useState("");

  const [templates, setTemplates] = useState<HydratedTemplate[]>([]);
  const [mode, setMode] = useState<string>("loading");
  const [loading, setLoading] = useState(true);

  const [workspaceId, setWorkspaceId] = useState("");
  const [userId, setUserId] = useState("");
  const [savedItems, setSavedItems] = useState<SavedMediaItem[]>([]);
  const [savedMediaFilter, setSavedMediaFilter] = useState<"all" | "video" | "image">("all");
  const [savedLimit, setSavedLimit] = useState<number>(10);
  const [planTier, setPlanTier] = useState<string>("starter");

  const [stockResults, setStockResults] = useState<StockMediaItem[]>([]);
  const [searchingStock, setSearchingStock] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<{ type: "ok" | "err"; msg: string } | null>(
    null,
  );

  // Load workspace & saved media
  useEffect(() => {
    const session = readClientSession();
    if (!session.userId) return;
    setUserId(session.userId);

    fetch(`/api/workspaces?userId=${encodeURIComponent(session.userId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { workspaces?: Array<{ id: string }> } | null) => {
        const list = d?.workspaces ?? [];
        const activeId =
          (session.workspaceId && list.find((w) => w.id === session.workspaceId)?.id) ||
          list[0]?.id ||
          "";
        if (!activeId) return;
        setWorkspaceId(activeId);

        const qs = new URLSearchParams({ workspaceId: activeId, userId: session.userId! });
        fetch(`/api/library/saved-media?${qs.toString()}`)
          .then((r) => (r.ok ? r.json() : null))
          .then(
            (
              s: {
                items?: SavedMediaItem[];
                limit?: number;
                planTier?: string;
              } | null,
            ) => {
              if (!s) return;
              setSavedItems(s.items ?? []);
              if (typeof s.limit === "number") setSavedLimit(s.limit);
              if (s.planTier) setPlanTier(s.planTier);
            },
          )
          .catch(() => {});
      })
      .catch(() => {});
  }, []);

  // Load 15 curated templates
  useEffect(() => {
    let active = true;
    setLoading(true);
    const qs = new URLSearchParams();
    if (selectedTarget !== "All") qs.set("target", selectedTarget);
    if (selectedRatio !== "All") qs.set("aspectRatio", selectedRatio);
    if (selectedApp !== "All") qs.set("appId", selectedApp);
    if (query.trim()) qs.set("q", query.trim());

    fetch(`/api/templates?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { templates?: HydratedTemplate[]; mode?: string } | null) => {
        if (!active) return;
        setTemplates(d?.templates ?? []);
        setMode(d?.mode ?? "missing_api_key");
      })
      .catch(() => {
        if (!active) return;
        setTemplates([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedTarget, selectedRatio, selectedApp, query]);

  // Live Pixabay + Unsplash search when user types >= 2 chars
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2 || !workspaceId || !userId) {
      setStockResults([]);
      setSearchingStock(false);
      return;
    }

    let active = true;
    setSearchingStock(true);
    const timer = setTimeout(() => {
      const qs = new URLSearchParams({
        workspaceId,
        userId,
        q,
        provider: "all",
      });
      fetch(`/api/media/search?${qs.toString()}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { items?: StockMediaItem[] } | null) => {
          if (!active) return;
          setStockResults(d?.items ?? []);
        })
        .catch(() => {
          if (!active) return;
          setStockResults([]);
        })
        .finally(() => {
          if (active) setSearchingStock(false);
        });
    }, 350);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, workspaceId, userId]);

  function isAlreadySaved(item: StockMediaItem): boolean {
    if (item.source !== "pixabay" && item.source !== "unsplash") return false;
    return savedItems.some(
      (s) => s.provider === item.source && s.externalId === item.id,
    );
  }

  async function handleSaveToProfile(item: StockMediaItem) {
    if (!workspaceId || !userId) return;
    if (item.source !== "pixabay" && item.source !== "unsplash") return;

    setSavingId(item.id);
    setSaveFeedback(null);
    try {
      const res = await fetch("/api/library/saved-media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceId,
          userId,
          provider: item.source,
          externalId: item.id,
          mediaType: item.mediaType ?? "video",
          title: item.title,
          previewUrl: item.url,
          thumbnailUrl: item.thumbnailUrl,
          aspectRatio: selectedRatio === "9:16" ? "9:16" : "16:9",
        }),
      });
      const data = (await res.json()) as {
        item?: SavedMediaItem;
        error?: string;
        code?: string;
      };
      if (!res.ok || !data.item) {
        setSaveFeedback({
          type: "err",
          msg: data.error ?? "Could not save media to your workspace.",
        });
        return;
      }
      setSavedItems((prev) =>
        prev.some((p) => p.id === data.item!.id) ? prev : [data.item!, ...prev],
      );
      setSaveFeedback({ type: "ok", msg: `Saved "${item.title}" to your Library.` });
    } catch {
      setSaveFeedback({ type: "err", msg: "Network error while saving media." });
    } finally {
      setSavingId(null);
    }
  }

  async function handleRemoveSaved(id: string) {
    if (!workspaceId || !userId) return;
    try {
      const qs = new URLSearchParams({ workspaceId, userId, id });
      const res = await fetch(`/api/library/saved-media?${qs.toString()}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setSavedItems((prev) => prev.filter((item) => item.id !== id));
      }
    } catch {
      // ignore
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", padding: "32px" }}>
      <div style={{ maxWidth: 1180, margin: "0 auto", display: "grid", gap: 22 }}>
        {/* Header & Quick Tabs */}
        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div>
            <h1 style={{ fontSize: 28, fontWeight: 700, margin: 0 }}>Templates</h1>
            <p style={{ fontSize: 13, color: "#a1a1aa", margin: "4px 0 0" }}>
              15 blueprints across 5 SceneFlow targets — plus live Pixabay &amp; Unsplash search.
            </p>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Link href="/library?tab=templates" style={activePillStyle}>
              Templates (15)
            </Link>
            <Link href="/sessions" style={pillStyle}>
              Projects
            </Link>
            <Link href="/library/avatars" style={pillStyle}>
              Avatars
            </Link>
            <Link href="/library/voices" style={pillStyle}>
              Voices
            </Link>
            <Link href="/library/files" style={pillStyle}>
              My Files
            </Link>
            <Link href="/library/brand" style={pillStyle}>
              Brand Kit
            </Link>
          </div>
        </header>

        {/* Target Pills */}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => setSelectedTarget("All")}
            style={selectedTarget === "All" ? activeFilterBtn : filterBtn}
          >
            All targets (15)
          </button>
          {TEMPLATE_TARGETS.map((target) => (
            <button
              key={target}
              type="button"
              onClick={() => setSelectedTarget(target)}
              style={selectedTarget === target ? activeFilterBtn : filterBtn}
            >
              {target}
            </button>
          ))}
        </div>

        {/* Secondary Filter Bar: App, Ratio, Search */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <select
              aria-label="Filter by app"
              value={selectedApp}
              onChange={(e) => setSelectedApp(e.target.value)}
              style={selectStyle}
            >
              <option value="All">All apps</option>
              {SCENEFLOW_APPS.map((app) => (
                <option key={app.id} value={app.id}>
                  {app.title}
                </option>
              ))}
            </select>

            <div
              style={{
                display: "inline-flex",
                padding: 3,
                borderRadius: 999,
                background: "#121216",
                border: "1px solid #27272a",
                gap: 2,
              }}
            >
              {(["All", "9:16", "16:9"] as const).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => setSelectedRatio(ratio)}
                  style={{
                    padding: "5px 11px",
                    borderRadius: 999,
                    border: "none",
                    background: selectedRatio === ratio ? "#27272a" : "transparent",
                    color: selectedRatio === ratio ? "#fafafa" : "#a1a1aa",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {ratio}
                </button>
              ))}
            </div>
          </div>

          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search templates or Pixabay / Unsplash..."
            style={{
              padding: "8px 14px",
              borderRadius: 999,
              border: "1px solid #27272a",
              background: "#121216",
              color: "#fafafa",
              fontSize: 13,
              minWidth: 280,
              outline: "none",
            }}
          />
        </div>

        {/* Missing API Key Banner */}
        {!loading && mode === "missing_api_key" && (
          <div
            style={{
              padding: "12px 16px",
              borderRadius: 12,
              border: "1px solid #78350f",
              background: "#1c1306",
              color: "#fcd34d",
              fontSize: 13,
            }}
          >
            <strong>Pixabay / Pexels API key missing:</strong> Set <code>PIXABAY_API_KEY</code> in your <code>.env</code> file to stream the 15 live preview videos directly from Pixabay.
          </div>
        )}

        {/* Save Feedback Banner */}
        {saveFeedback && (
          <div
            style={{
              padding: "10px 14px",
              borderRadius: 10,
              border:
                saveFeedback.type === "err" ? "1px solid #7f1d1d" : "1px solid #065f46",
              background: saveFeedback.type === "err" ? "#1f0909" : "#06281e",
              color: saveFeedback.type === "err" ? "#fca5a5" : "#6ee7b7",
              fontSize: 13,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            <span>{saveFeedback.msg}</span>
            {saveFeedback.type === "err" && (
              <Link href="/settings/billing" style={{ color: "#fafafa", fontWeight: 700 }}>
                Upgrade plan →
              </Link>
            )}
          </div>
        )}

        {/* Live Pixabay & Unsplash Search Results */}
        {query.trim().length >= 2 && (
          <section style={{ display: "grid", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>
                Live Pixabay &amp; Unsplash Results for “{query.trim()}”
              </h2>
              <span style={{ fontSize: 12, color: "#71717a" }}>
                {searchingStock ? "Searching..." : `${stockResults.length} results (URL-only, 0 MB stored)`}
              </span>
            </div>

            {!searchingStock && stockResults.length > 0 && (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))",
                  gap: 12,
                }}
              >
                {stockResults.map((item) => {
                  const saved = isAlreadySaved(item);
                  const isImage = item.mediaType === "image" || item.source === "unsplash";
                  return (
                    <article
                      key={item.id}
                      style={{
                        borderRadius: 12,
                        border: "1px solid #27272a",
                        background: "#121216",
                        overflow: "hidden",
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                      }}
                    >
                      <div style={{ position: "relative", aspectRatio: "16 / 10", background: "#18181b" }}>
                        {isImage ? (
                          <img
                            src={item.thumbnailUrl ?? item.url}
                            alt={item.title}
                            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                          />
                        ) : (
                          <video
                            src={item.url}
                            muted
                            loop
                            playsInline
                            preload="metadata"
                            onMouseEnter={(e) => void e.currentTarget.play().catch(() => {})}
                            onMouseLeave={(e) => e.currentTarget.pause()}
                            style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                          />
                        )}
                        <span
                          style={{
                            position: "absolute",
                            top: 8,
                            left: 8,
                            padding: "2px 8px",
                            borderRadius: 999,
                            background: "rgba(9, 9, 11, 0.8)",
                            fontSize: 10,
                            fontWeight: 700,
                            color: "#fafafa",
                            textTransform: "capitalize",
                          }}
                        >
                          {item.source} · {isImage ? "Photo" : "Video"}
                        </span>
                      </div>

                      <div style={{ padding: 12, display: "grid", gap: 8 }}>
                        <strong
                          style={{
                            fontSize: 13,
                            color: "#fafafa",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {item.title}
                        </strong>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                          <button
                            type="button"
                            disabled={saved || savingId === item.id}
                            onClick={() => void handleSaveToProfile(item)}
                            style={{
                              padding: "5px 10px",
                              borderRadius: 999,
                              border: "1px solid #3f3f46",
                              background: saved ? "#064e3b" : "#18181b",
                              color: saved ? "#6ee7b7" : "#fafafa",
                              fontSize: 11,
                              fontWeight: 600,
                              cursor: saved ? "default" : "pointer",
                            }}
                          >
                            {saved ? "✓ Added" : savingId === item.id ? "Saving..." : "+ Save"}
                          </button>

                          {!isImage && (
                            <Link
                              href={`/dashboard?video=${encodeURIComponent(item.url)}`}
                              style={{
                                padding: "5px 10px",
                                borderRadius: 999,
                                background: "#fafafa",
                                color: "#09090b",
                                fontSize: 11,
                                fontWeight: 700,
                                textDecoration: "none",
                              }}
                            >
                              Use →
                            </Link>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Saved to Profile / Workspace Section */}
        {savedItems.length > 0 && (
          <section style={{ display: "grid", gap: 12 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>
                  Saved to Your Library
                </h2>
                <div
                  style={{
                    display: "inline-flex",
                    padding: 2,
                    borderRadius: 999,
                    background: "#121216",
                    border: "1px solid #27272a",
                    gap: 2,
                  }}
                >
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "video", label: "Videos" },
                      { id: "image", label: "Photos" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSavedMediaFilter(opt.id)}
                      style={{
                        padding: "4px 10px",
                        borderRadius: 999,
                        border: "none",
                        background: savedMediaFilter === opt.id ? "#27272a" : "transparent",
                        color: savedMediaFilter === opt.id ? "#fafafa" : "#a1a1aa",
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <span style={{ fontSize: 12, color: "#a1a1aa" }}>
                {savedItems.length} / {savedLimit} saved ({planTier})
              </span>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))",
                gap: 12,
              }}
            >
              {savedItems
                .filter((item) => savedMediaFilter === "all" || item.mediaType === savedMediaFilter)
                .map((item) => (
                <article
                  key={item.id}
                  style={{
                    borderRadius: 12,
                    border: "1px solid #065f46",
                    background: "#0d1614",
                    overflow: "hidden",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                  }}
                >
                  <div style={{ position: "relative", aspectRatio: "16 / 10", background: "#18181b" }}>
                    {item.mediaType === "image" ? (
                      <img
                        src={item.thumbnailUrl ?? item.previewUrl}
                        alt={item.title}
                        style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                      />
                    ) : (
                      <video
                        src={item.previewUrl}
                        muted
                        loop
                        playsInline
                        preload="metadata"
                        onMouseEnter={(e) => void e.currentTarget.play().catch(() => {})}
                        onMouseLeave={(e) => e.currentTarget.pause()}
                        style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                      />
                    )}
                    <span
                      style={{
                        position: "absolute",
                        top: 8,
                        left: 8,
                        padding: "2px 8px",
                        borderRadius: 999,
                        background: "#065f46",
                        fontSize: 10,
                        fontWeight: 700,
                        color: "#d1fae5",
                        textTransform: "capitalize",
                      }}
                    >
                      Added · {item.provider} · {item.mediaType === "image" ? "Photo" : "Video"}
                    </span>
                  </div>

                  <div style={{ padding: 12, display: "grid", gap: 8 }}>
                    <strong
                      style={{
                        fontSize: 13,
                        color: "#fafafa",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {item.title}
                    </strong>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                      <button
                        type="button"
                        onClick={() => void handleRemoveSaved(item.id)}
                        style={{
                          padding: "5px 10px",
                          borderRadius: 999,
                          border: "1px solid #27272a",
                          background: "transparent",
                          color: "#a1a1aa",
                          fontSize: 11,
                          cursor: "pointer",
                        }}
                      >
                        Remove
                      </button>

                      {item.mediaType === "video" && (
                        <Link
                          href={`/dashboard?video=${encodeURIComponent(item.previewUrl)}`}
                          style={{
                            padding: "5px 10px",
                            borderRadius: 999,
                            background: "#fafafa",
                            color: "#09090b",
                            fontSize: 11,
                            fontWeight: 700,
                            textDecoration: "none",
                          }}
                        >
                          Use →
                        </Link>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Curated 15 Templates Grid */}
        {loading ? (
          <div style={{ padding: 40, textAlign: "center", color: "#a1a1aa", fontSize: 13 }}>
            Loading live Pixabay / Pexels templates...
          </div>
        ) : templates.length === 0 ? (
          <div
            style={{
              padding: 24,
              borderRadius: 14,
              border: "1px dashed #27272a",
              textAlign: "center",
              color: "#71717a",
              fontSize: 13,
            }}
          >
            No curated templates match “{query.trim()}” — use the live Pixabay &amp; Unsplash results above to save stock media!
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
              gap: 16,
            }}
          >
            {templates.map((tpl) => (
              <TemplatePreviewCard key={tpl.id} tpl={tpl} />
            ))}
          </div>
        )}
      </div>

      <AvatarBackgroundTemplatesSection
        workspaceId={workspaceId}
        userId={userId}
        onSaved={() => {
          if (!workspaceId || !userId) return;
          const qs = new URLSearchParams({ workspaceId, userId });
          fetch(`/api/library/saved-media?${qs.toString()}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((s: { items?: SavedMediaItem[] } | null) => {
              if (s?.items) setSavedItems(s.items);
            })
            .catch(() => {});
        }}
      />
    </div>
  );
}

function TemplatePreviewCard({ tpl }: { tpl: HydratedTemplate }) {
  return (
    <article
      style={{
        borderRadius: 14,
        border: "1px solid #27272a",
        background: "#121216",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
      }}
    >
      {/* Live Pixabay/Pexels Video Preview */}
      <div
        style={{
          position: "relative",
          aspectRatio: tpl.aspectRatio === "9:16" ? "9 / 11" : "16 / 10",
          background: tpl.accentGradient,
          overflow: "hidden",
        }}
      >
        {tpl.previewVideoUrl ? (
          <video
            src={tpl.previewVideoUrl}
            poster={tpl.previewThumbnailUrl}
            muted
            loop
            playsInline
            preload="metadata"
            onMouseEnter={(e) => {
              void e.currentTarget.play().catch(() => {});
            }}
            onMouseLeave={(e) => {
              e.currentTarget.pause();
            }}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              display: "block",
            }}
          />
        ) : (
          <div
            style={{
              width: "100%",
              height: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
              textAlign: "center",
              fontSize: 12,
              color: "#a1a1aa",
            }}
          >
            Pixabay query: “{tpl.stockQuery}”
          </div>
        )}
        <div
          style={{
            position: "absolute",
            top: 10,
            left: 10,
            right: 10,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            pointerEvents: "none",
          }}
        >
          <span
            style={{
              padding: "3px 8px",
              borderRadius: 999,
              background: "rgba(9, 9, 11, 0.78)",
              fontSize: 10,
              fontWeight: 700,
              color: "#fafafa",
            }}
          >
            {tpl.target}
          </span>
          <span
            style={{
              padding: "3px 8px",
              borderRadius: 999,
              background: "rgba(9, 9, 11, 0.78)",
              fontSize: 10,
              fontWeight: 700,
              color: "#d4d4d8",
            }}
          >
            {tpl.aspectRatio}
          </span>
        </div>
      </div>

      {/* Info & Action */}
      <div style={{ padding: 14, display: "grid", gap: 10 }}>
        <div style={{ display: "grid", gap: 4 }}>
          <strong style={{ fontSize: 15, color: "#fafafa" }}>{tpl.title}</strong>
          <span style={{ fontSize: 12, color: "#a1a1aa", lineHeight: 1.4 }}>
            {tpl.subtitle}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: 11, color: "#71717a", textTransform: "capitalize" }}>
            via {tpl.source}
          </span>
          <Link
            href={`/dashboard?template=${encodeURIComponent(tpl.id)}&video=${encodeURIComponent(tpl.previewVideoUrl)}`}
            style={{
              padding: "6px 12px",
              borderRadius: 999,
              background: "#fafafa",
              color: "#09090b",
              fontSize: 12,
              fontWeight: 700,
              textDecoration: "none",
            }}
          >
            Use template →
          </Link>
        </div>
      </div>
    </article>
  );
}

const pillStyle: React.CSSProperties = {
  padding: "7px 13px",
  borderRadius: 999,
  border: "1px solid #27272a",
  background: "#121216",
  color: "#a1a1aa",
  fontSize: 12,
  fontWeight: 600,
  textDecoration: "none",
};

const activePillStyle: React.CSSProperties = {
  ...pillStyle,
  background: "#fafafa",
  color: "#09090b",
};

const filterBtn: React.CSSProperties = {
  padding: "7px 13px",
  borderRadius: 999,
  border: "1px solid #27272a",
  background: "#121216",
  color: "#a1a1aa",
  fontSize: 12,
  fontWeight: 600,
  cursor: "pointer",
};

const activeFilterBtn: React.CSSProperties = {
  ...filterBtn,
  background: "#27272a",
  color: "#fafafa",
  borderColor: "#3f3f46",
};

const selectStyle: React.CSSProperties = {
  padding: "7px 12px",
  borderRadius: 999,
  border: "1px solid #27272a",
  background: "#121216",
  color: "#fafafa",
  fontSize: 12,
  fontWeight: 600,
};

export default function LibraryOverviewPage() {
  return (
    <Suspense fallback={<div style={{ padding: 36, color: "#a1a1aa" }}>Loading templates...</div>}>
      <LibraryTemplatesContent />
    </Suspense>
  );
}
