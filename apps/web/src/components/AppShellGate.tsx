"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { isAppShellRoute } from "@/lib/sidebar-prefs";
import { AppSidebar } from "./AppSidebar";

export function AppShellGate({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/";

  if (!isAppShellRoute(pathname)) {
    return <>{children}</>;
  }

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "#09090b", color: "#fafafa" }}>
      <AppSidebar />
      <main style={{ flex: 1, minWidth: 0 }}>{children}</main>
    </div>
  );
}
