"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { readClientSession } from "@/lib/client-session";

export function BackToWorkspaceButton() {
  const [workspaceLabel, setWorkspaceLabel] = useState<string | null>(null);

  useEffect(() => {
    const session = readClientSession();
    if (session.workspaceId || session.userId) {
      setWorkspaceLabel(session.workspaceName ? `Back to ${session.workspaceName}` : "Back to Workspace");
    }
  }, []);

  if (!workspaceLabel) return null;

  return (
    <Link
      href="/dashboard"
      style={{
        fontSize: 14,
        fontWeight: 600,
        background: "#6366f1",
        color: "#ffffff",
        padding: "9px 16px",
        borderRadius: 8,
        textDecoration: "none",
      }}
    >
      {workspaceLabel} →
    </Link>
  );
}
