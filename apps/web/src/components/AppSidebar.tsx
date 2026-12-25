"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { readClientSession, saveClientSession } from "@/lib/client-session";
import {
  LIBRARY_SHORTCUTS,
  loadPinnedLibraryItems,
  resolveSidebarModeForPath,
  savePinnedLibraryItems,
  togglePinnedLibraryItem,
  type LibraryShortcutId,
  type SidebarMode,
} from "@/lib/sidebar-prefs";
import type { SessionSummary } from "@/lib/sessions-handlers";

interface WorkspaceSummary {
  id: string;
  name: string;
  planTier?: string;
}

export function AppSidebar() {
  const pathname = usePathname() || "/dashboard";
  const router = useRouter();

  const [collapsed, setCollapsed] = useState(false);
  const [mode, setMode] = useState<SidebarMode>(() => resolveSidebarModeForPath(pathname));
  const [libraryExpanded, setLibraryExpanded] = useState(true);
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);

  const [workspaceId, setWorkspaceId] = useState("");
  const [workspaceName, setWorkspaceName] = useState("My workspace");
  const [userEmail, setUserEmail] = useState("");
  const [userId, setUserId] = useState("");
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [creditBalance, setCreditBalance] = useState<number | null>(null);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [pinnedItems, setPinnedItems] = useState<LibraryShortcutId[]>([
    "templates",
    "projects",
    "avatars",
    "voices",
  ]);

  useEffect(() => {
    setMode(resolveSidebarModeForPath(pathname));
  }, [pathname]);

  useEffect(() => {
    const session = readClientSession();
    if (!session.userId) return;
    setUserId(session.userId);
    if (session.email) setUserEmail(session.email);
    if (session.workspaceName) setWorkspaceName(session.workspaceName);

    fetch(`/api/workspaces?userId=${encodeURIComponent(session.userId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { workspaces?: WorkspaceSummary[] } | null) => {
        const list = d?.workspaces ?? [];
        setWorkspaces(list);
        const preferred =
          (session.workspaceId && list.find((w) => w.id === session.workspaceId)) ||
          list[0];
        if (!preferred) return;
        setWorkspaceId(preferred.id);
        setWorkspaceName(preferred.name);
        setPinnedItems(loadPinnedLibraryItems(preferred.id));
        saveClientSession({
          workspaceId: preferred.id,
          workspaceName: preferred.name,
          userId: session.userId,
        });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!workspaceId || !userId) return;
    const qs = new URLSearchParams({ workspaceId, userId });

    fetch(`/api/billing?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { creditBalance?: number } | null) => {
        if (typeof d?.creditBalance === "number") setCreditBalance(d.creditBalance);
      })
      .catch(() => {});

    fetch(`/api/sessions?${qs.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { sessions?: SessionSummary[] } | null) => {
        if (Array.isArray(d?.sessions)) setSessions(d.sessions.slice(0, 6));
      })
      .catch(() => {});
  }, [workspaceId, userId, pathname]);

  function handleSwitchWorkspace(w: WorkspaceSummary) {
    setWorkspaceId(w.id);
    setWorkspaceName(w.name);
    setPinnedItems(loadPinnedLibraryItems(w.id));
    saveClientSession({ workspaceId: w.id, workspaceName: w.name });
    setWorkspaceMenuOpen(false);
    router.refresh();
  }

  function handleTogglePin(id: LibraryShortcutId) {
    const next = togglePinnedLibraryItem(pinnedItems, id);
    setPinnedItems(next);
    savePinnedLibraryItems(next, workspaceId);
  }

  function handleSignOut() {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("sceneflow_session");
    }
    router.push("/login");
  }

  const visibleShortcuts = LIBRARY_SHORTCUTS.filter((s) => pinnedItems.includes(s.id));
  const initials = workspaceName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("") || "SF";

  return (
    <aside
      data-testid="app-sidebar"
      style={{
        width: collapsed ? 68 : 252,
        minWidth: collapsed ? 68 : 252,
        height: "100vh",
        position: "sticky",
        top: 0,
        background: "#0c0c0f",
        borderRight: "1px solid #1f1f24",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: collapsed ? "14px 10px" : "14px 12px",
        color: "#fafafa",
        transition: "width 0.18s ease",
        overflowY: "auto",
      }}
    >
      {/* Top & Main Navigation */}
      <div style={{ display: "grid", gap: 14 }}>
        {/* Brand Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: collapsed ? "center" : "space-between",
            padding: "2px 4px",
          }}
        >
          {!collapsed && (
            <Link
              href="/dashboard"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                textDecoration: "none",
                color: "#fafafa",
                fontWeight: 700,
                fontSize: 15,
                letterSpacing: "-0.02em",
              }}
            >
              <span
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 6,
                  background: "linear-gradient(135deg, #38bdf8 0%, #6366f1 100%)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 12,
                  fontWeight: 800,
                  color: "#09090b",
                }}
              >
                S
              </span>
              <span>SceneFlow</span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            style={{
              background: "transparent",
              border: "1px solid #27272a",
              borderRadius: 7,
              color: "#a1a1aa",
              cursor: "pointer",
              width: 28,
              height: 28,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 12,
            }}
          >
            {collapsed ? "»" : "«"}
          </button>
        </div>

        {/* Director | Tools Segmented Switch */}
        {!collapsed && (
          <div
            role="tablist"
            aria-label="Sidebar mode"
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: 4,
              padding: 3,
              borderRadius: 999,
              background: "#141418",
              border: "1px solid #27272a",
            }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "director"}
              onClick={() => setMode("director")}
              style={{
                padding: "6px 10px",
                borderRadius: 999,
                border: "none",
                cursor: "pointer",
                fontSize: 12,
                fontWeight: 600,
                background: mode === "director" ? "#27272a" : "transparent",
                color: mode === "director" ? "#fafafa" : "#a1a1aa",
              }}
            >
              ✦ Director
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "tools"}
              onClick={() => setMode("tools")}
              style={{
                padding: "6px 10px",
                borderRadius: 999,
                border: "none",
                cursor: "pointer",
                fontSize: 12,
                fontWeight: 600,
                background: mode === "tools" ? "#27272a" : "transparent",
                color: mode === "tools" ? "#fafafa" : "#a1a1aa",
              }}
            >
              ⚙ Tools
            </button>
          </div>
        )}

        {/* Mode-specific primary navigation */}
        {mode === "director" ? (
          <div style={{ display: "grid", gap: 6 }}>
            <Link
              href="/dashboard"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: collapsed ? "center" : "flex-start",
                gap: 8,
                padding: collapsed ? "9px 0" : "9px 14px",
                borderRadius: 999,
                background: "linear-gradient(90deg, #38bdf8 0%, #6366f1 100%)",
                color: "#09090b",
                fontWeight: 700,
                fontSize: 13,
                textDecoration: "none",
              }}
            >
              <span>+</span>
              {!collapsed && <span>New video</span>}
            </Link>

            <NavLinkItem href="/apps" label="Apps" icon="⊞" active={pathname === "/apps"} collapsed={collapsed} />
          </div>
        ) : (
          <div style={{ display: "grid", gap: 4 }}>
            <NavLinkItem href="/playground" label="Playground" icon="⚗" active={pathname === "/playground"} collapsed={collapsed} />
            <NavLinkItem
              href="/projects/new"
              label="Editor"
              icon="🎬"
              active={pathname.startsWith("/projects")}
              collapsed={collapsed}
            />
            <NavLinkItem href="/analytics" label="Analytics" icon="📈" active={pathname === "/analytics"} collapsed={collapsed} />
            <NavLinkItem href="/calendar" label="Calendar" icon="📅" active={pathname === "/calendar"} collapsed={collapsed} />
            <NavLinkItem href="/automations" label="Automations" icon="⚡" active={pathname === "/automations"} collapsed={collapsed} />
          </div>
        )}

        {/* Shared Library Section with Pinnable Shortcuts */}
        <div style={{ display: "grid", gap: 2 }}>
          <button
            type="button"
            onClick={() => setLibraryExpanded((v) => !v)}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: collapsed ? "center" : "space-between",
              padding: "7px 10px",
              borderRadius: 8,
              background: pathname.startsWith("/library") ? "#18181b" : "transparent",
              border: "none",
              color: pathname.startsWith("/library") ? "#fafafa" : "#d4d4d8",
              cursor: "pointer",
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span>◫</span>
              {!collapsed && <span>Library</span>}
            </span>
            {!collapsed && <span style={{ fontSize: 10, color: "#71717a" }}>{libraryExpanded ? "▾" : "▸"}</span>}
          </button>

          {!collapsed && libraryExpanded && (
            <div style={{ display: "grid", gap: 2, paddingLeft: 16 }}>
              {visibleShortcuts.map((item) => {
                const isActive =
                  pathname === item.href ||
                  (item.id === "avatars" && pathname.startsWith("/library/characters"));
                return (
                  <div
                    key={item.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      borderRadius: 7,
                      background: isActive ? "#18181b" : "transparent",
                    }}
                  >
                    <Link
                      href={item.href}
                      style={{
                        flex: 1,
                        padding: "6px 8px",
                        fontSize: 13,
                        color: isActive ? "#fafafa" : "#a1a1aa",
                        textDecoration: "none",
                        fontWeight: isActive ? 600 : 400,
                      }}
                    >
                      {item.label}
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleTogglePin(item.id)}
                      title={`Unpin ${item.label}`}
                      aria-label={`Unpin ${item.label}`}
                      style={{
                        background: "transparent",
                        border: "none",
                        color: "#52525b",
                        cursor: "pointer",
                        fontSize: 11,
                        padding: "4px 6px",
                      }}
                    >
                      ×
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Sessions History (Director Mode) */}
        {mode === "director" && !collapsed && (
          <div style={{ display: "grid", gap: 6, marginTop: 4 }}>
            <Link
              href="/sessions"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "4px 10px",
                color: pathname === "/sessions" ? "#fafafa" : "#a1a1aa",
                fontSize: 12,
                fontWeight: 600,
                textDecoration: "none",
              }}
            >
              <span>Sessions</span>
              <span>↗</span>
            </Link>

            {sessions.length === 0 ? (
              <p style={{ fontSize: 12, color: "#71717a", padding: "0 10px", margin: 0, lineHeight: 1.4 }}>
                No sessions yet. Start a new video!
              </p>
            ) : (
              <div style={{ display: "grid", gap: 2 }}>
                {sessions.map((s) => (
                  <Link
                    key={s.id}
                    href={`/projects/${s.projectId}/edit`}
                    style={{
                      padding: "6px 10px",
                      borderRadius: 7,
                      fontSize: 12,
                      color: pathname === `/projects/${s.projectId}/edit` ? "#fafafa" : "#a1a1aa",
                      background: pathname === `/projects/${s.projectId}/edit` ? "#18181b" : "transparent",
                      textDecoration: "none",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                    title={s.title}
                  >
                    {s.title}
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Footer: Credits + Workspace Menu */}
      <div style={{ display: "grid", gap: 10, paddingTop: 12, borderTop: "1px solid #1f1f24" }}>
        {!collapsed && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "6px 8px",
              borderRadius: 9,
              background: "#141418",
              border: "1px solid #27272a",
            }}
          >
            <div style={{ display: "grid" }}>
              <span style={{ fontSize: 11, color: "#a1a1aa", fontWeight: 600 }}>Credits</span>
              <span style={{ fontSize: 12, fontWeight: 700, color: "#fafafa" }}>
                {creditBalance !== null ? `${creditBalance} credits` : "—"}
              </span>
            </div>
            <Link
              href="/settings/billing"
              style={{
                padding: "5px 10px",
                borderRadius: 999,
                border: "1px solid #3f3f46",
                background: "#18181b",
                color: "#fafafa",
                fontSize: 11,
                fontWeight: 600,
                textDecoration: "none",
              }}
            >
              Upgrade
            </Link>
          </div>
        )}

        {/* Workspace Switcher & Settings Menu */}
        <div style={{ position: "relative" }}>
          <button
            type="button"
            onClick={() => setWorkspaceMenuOpen((v) => !v)}
            style={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: collapsed ? "center" : "space-between",
              gap: 8,
              padding: "6px 8px",
              borderRadius: 9,
              background: "transparent",
              border: "none",
              color: "#fafafa",
              cursor: "pointer",
              textAlign: "left",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
              <span
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 999,
                  background: "#f4f4f5",
                  color: "#09090b",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 11,
                  fontWeight: 800,
                  flexShrink: 0,
                }}
              >
                {initials}
              </span>
              {!collapsed && (
                <div style={{ display: "grid", minWidth: 0 }}>
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {workspaceName}
                  </span>
                  {userEmail && (
                    <span
                      style={{
                        fontSize: 11,
                        color: "#71717a",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {userEmail}
                    </span>
                  )}
                </div>
              )}
            </div>
            {!collapsed && <span style={{ fontSize: 10, color: "#71717a" }}>⌄</span>}
          </button>

          {workspaceMenuOpen && !collapsed && (
            <div
              style={{
                position: "absolute",
                bottom: "108%",
                left: 0,
                right: 0,
                background: "#18181b",
                border: "1px solid #27272a",
                borderRadius: 10,
                padding: 6,
                display: "grid",
                gap: 2,
                zIndex: 50,
                boxShadow: "0 12px 32px rgba(0,0,0,0.5)",
              }}
            >
              {workspaces.length > 1 && (
                <div style={{ padding: "4px 6px", borderBottom: "1px solid #27272a", marginBottom: 4 }}>
                  <div style={{ fontSize: 10, color: "#71717a", marginBottom: 4 }}>Switch workspace</div>
                  {workspaces.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => handleSwitchWorkspace(w)}
                      style={{
                        width: "100%",
                        textAlign: "left",
                        padding: "5px 6px",
                        borderRadius: 6,
                        border: "none",
                        background: w.id === workspaceId ? "#27272a" : "transparent",
                        color: "#fafafa",
                        fontSize: 12,
                        cursor: "pointer",
                      }}
                    >
                      {w.name}
                    </button>
                  ))}
                </div>
              )}
              <MenuLink href="/settings/billing" label="Billing & Plan" onClick={() => setWorkspaceMenuOpen(false)} />
              <MenuLink href="/library/brand" label="Brand Kit" onClick={() => setWorkspaceMenuOpen(false)} />
              <MenuLink href="/settings/team" label="Team" onClick={() => setWorkspaceMenuOpen(false)} />
              <MenuLink href="/review" label="Agency Review" onClick={() => setWorkspaceMenuOpen(false)} />
              <MenuLink href="/settings/integrations" label="Integrations" onClick={() => setWorkspaceMenuOpen(false)} />
              <button
                type="button"
                onClick={handleSignOut}
                style={{
                  textAlign: "left",
                  padding: "6px 8px",
                  borderRadius: 6,
                  border: "none",
                  background: "transparent",
                  color: "#fda4af",
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                Sign out
              </button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

function NavLinkItem({
  href,
  label,
  icon,
  active,
  collapsed,
}: {
  href: string;
  label: string;
  icon: string;
  active: boolean;
  collapsed: boolean;
}) {
  return (
    <Link
      href={href}
      title={label}
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: collapsed ? "center" : "flex-start",
        gap: 9,
        padding: collapsed ? "8px 0" : "7px 10px",
        borderRadius: 8,
        background: active ? "#18181b" : "transparent",
        color: active ? "#fafafa" : "#a1a1aa",
        textDecoration: "none",
        fontSize: 13,
        fontWeight: active ? 600 : 500,
      }}
    >
      <span style={{ fontSize: 14 }}>{icon}</span>
      {!collapsed && <span>{label}</span>}
    </Link>
  );
}

function MenuLink({
  href,
  label,
  onClick,
}: {
  href: string;
  label: string;
  onClick: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      style={{
        padding: "6px 8px",
        borderRadius: 6,
        color: "#e4e4e7",
        fontSize: 12,
        textDecoration: "none",
      }}
    >
      {label}
    </Link>
  );
}
