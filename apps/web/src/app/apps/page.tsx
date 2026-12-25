"use client";

import Link from "next/link";
import { useState } from "react";
import {
  APP_CATEGORIES,
  filterApps,
  type AppCategory,
} from "@/lib/apps-catalog";

export default function AppsDirectoryPage() {
  const [category, setCategory] = useState<AppCategory>("All");
  const [query, setQuery] = useState("");

  const apps = filterApps(category, query);

  return (
    <div style={{ minHeight: "100vh", background: "#09090b", color: "#fafafa", padding: "36px 32px" }}>
      <div style={{ maxWidth: 1080, margin: "0 auto", display: "grid", gap: 24 }}>
        <header style={{ display: "grid", gap: 8 }}>
          <h1 style={{ fontSize: 28, fontWeight: 700, margin: 0 }}>Apps</h1>
          <p style={{ fontSize: 14, color: "#a1a1aa", margin: 0 }}>
            Purpose-built SceneFlow workflows that turn your brief, article, or claims into an editable timeline.
          </p>
        </header>

        {/* Filter Bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {APP_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                style={{
                  padding: "7px 14px",
                  borderRadius: 999,
                  border: "1px solid #27272a",
                  background: category === cat ? "#fafafa" : "#121216",
                  color: category === cat ? "#09090b" : "#a1a1aa",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {cat}
              </button>
            ))}
          </div>

          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find an app..."
            style={{
              padding: "8px 14px",
              borderRadius: 999,
              border: "1px solid #27272a",
              background: "#121216",
              color: "#fafafa",
              fontSize: 13,
              minWidth: 220,
              outline: "none",
            }}
          />
        </div>

        {/* Apps Grid */}
        {apps.length === 0 ? (
          <div
            style={{
              padding: 40,
              borderRadius: 14,
              border: "1px dashed #27272a",
              textAlign: "center",
              color: "#71717a",
            }}
          >
            No apps match your search.
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))",
              gap: 16,
            }}
          >
            {apps.map((app) => (
              <article
                key={app.id}
                style={{
                  background: "#121216",
                  border: "1px solid #27272a",
                  borderRadius: 16,
                  padding: 20,
                  display: "grid",
                  gap: 14,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: 8,
                        background: app.accentColor,
                        color: "#09090b",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 12,
                        fontWeight: 800,
                      }}
                    >
                      {app.badge}
                    </span>
                    <div>
                      <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>{app.title}</h2>
                      <span style={{ fontSize: 11, color: "#71717a" }}>{app.category}</span>
                    </div>
                  </div>
                  <span
                    style={{
                      padding: "4px 10px",
                      borderRadius: 999,
                      background: "#18181b",
                      border: "1px solid #27272a",
                      fontSize: 11,
                      color: "#d4d4d8",
                      fontWeight: 600,
                    }}
                  >
                    ~{app.estimatedCredits} credits
                  </span>
                </div>

                <p style={{ fontSize: 13, color: "#a1a1aa", margin: 0, lineHeight: 1.5 }}>
                  {app.description}
                </p>

                <div
                  style={{
                    padding: "8px 10px",
                    borderRadius: 8,
                    background: "#18181d",
                    fontSize: 12,
                    color: "#d4d4d8",
                  }}
                >
                  {app.inputOutputSummary}
                </div>

                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 4 }}>
                  <Link
                    href={`/library?tab=templates&app=${app.id}`}
                    style={{ fontSize: 12, color: "#a1a1aa", textDecoration: "none" }}
                  >
                    View templates
                  </Link>
                  <Link
                    href={`/dashboard?app=${app.id}`}
                    style={{
                      padding: "7px 14px",
                      borderRadius: 999,
                      background: "#fafafa",
                      color: "#09090b",
                      fontSize: 12,
                      fontWeight: 700,
                      textDecoration: "none",
                    }}
                  >
                    Try →
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
