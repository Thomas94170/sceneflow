export type SidebarMode = "director" | "tools";

export type LibraryShortcutId =
  | "templates"
  | "projects"
  | "avatars"
  | "voices"
  | "brand"
  | "files";

export interface LibraryShortcutMeta {
  id: LibraryShortcutId;
  label: string;
  href: string;
}

export const LIBRARY_SHORTCUTS: LibraryShortcutMeta[] = [
  { id: "templates", label: "Templates", href: "/library?tab=templates" },
  { id: "projects", label: "Projects", href: "/library?tab=projects" },
  { id: "avatars", label: "Avatars", href: "/library/characters" },
  { id: "voices", label: "Voices", href: "/library/voices" },
  { id: "brand", label: "Brand Kits", href: "/library/brand" },
  { id: "files", label: "All Files", href: "/library?tab=files" },
];

export const DEFAULT_PINNED_LIBRARY_ITEMS: LibraryShortcutId[] = [
  "templates",
  "projects",
  "avatars",
  "voices",
];

const PUBLIC_PREFIXES = ["/login", "/signup", "/pricing", "/legal", "/reset-password", "/onboarding"];

export function isAppShellRoute(pathname: string): boolean {
  if (!pathname || pathname === "/") return false;
  return !PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export function resolveSidebarModeForPath(pathname: string): SidebarMode {
  if (
    pathname.startsWith("/playground") ||
    pathname.startsWith("/projects") ||
    pathname.startsWith("/analytics") ||
    pathname.startsWith("/calendar") ||
    pathname.startsWith("/automations")
  ) {
    return "tools";
  }
  return "director";
}

export function togglePinnedLibraryItem(
  current: LibraryShortcutId[],
  item: LibraryShortcutId,
): LibraryShortcutId[] {
  if (current.includes(item)) {
    return current.filter((id) => id !== item);
  }
  return [...current, item];
}

const PIN_STORAGE_PREFIX = "sceneflow_pinned_library_";

export function loadPinnedLibraryItems(workspaceId?: string): LibraryShortcutId[] {
  if (typeof window === "undefined") return DEFAULT_PINNED_LIBRARY_ITEMS;
  try {
    const key = `${PIN_STORAGE_PREFIX}${workspaceId || "default"}`;
    const raw = window.localStorage.getItem(key);
    if (!raw) return DEFAULT_PINNED_LIBRARY_ITEMS;
    const parsed = JSON.parse(raw) as LibraryShortcutId[];
    return Array.isArray(parsed) ? parsed : DEFAULT_PINNED_LIBRARY_ITEMS;
  } catch {
    return DEFAULT_PINNED_LIBRARY_ITEMS;
  }
}

export function savePinnedLibraryItems(
  items: LibraryShortcutId[],
  workspaceId?: string,
): void {
  if (typeof window === "undefined") return;
  try {
    const key = `${PIN_STORAGE_PREFIX}${workspaceId || "default"}`;
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors.
  }
}
