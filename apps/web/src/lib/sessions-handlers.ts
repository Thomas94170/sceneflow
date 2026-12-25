import { NextResponse } from "next/server";
import { isWorkspaceMember, listProjectsByWorkspace, type DrizzleDb } from "@sceneflow/db";
import { getRuntimeDb } from "./db-runtime";
import { isValidUuid } from "./validation";

interface SessionsDeps {
  db?: DrizzleDb;
}

export interface SessionSummary {
  id: string;
  projectId: string;
  title: string;
  prompt: string;
  appId: string;
  aspectRatio: string;
  status: string;
  createdAt: string;
}

export async function handleListSessions(req: Request, deps: SessionsDeps = {}) {
  try {
    const url = new URL(req.url);
    const workspaceId = url.searchParams.get("workspaceId");
    const userId = url.searchParams.get("userId") ?? req.headers.get("x-user-id");

    if (!workspaceId || !userId || !isValidUuid(workspaceId)) {
      return NextResponse.json(
        { error: "Valid workspaceId and userId are required" },
        { status: 400 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const projects = await listProjectsByWorkspace(db, workspaceId);
    const sessions: SessionSummary[] = projects.map((proj) => {
      const sg = (proj.sceneGraphJson ?? {}) as {
        appId?: string;
        aspectRatio?: string;
        segments?: Array<{ spokenText?: string }>;
      };
      const firstSegmentText = sg.segments?.[0]?.spokenText?.trim();
      return {
        id: proj.id,
        projectId: proj.id,
        title: proj.title,
        prompt: firstSegmentText || proj.title,
        appId: sg.appId ?? "script-to-video",
        aspectRatio: sg.aspectRatio ?? "9:16",
        status: proj.status,
        createdAt:
          proj.createdAt instanceof Date
            ? proj.createdAt.toISOString()
            : String(proj.createdAt),
      };
    });

    return NextResponse.json({ sessions }, { status: 200 });
  } catch (err) {
    console.error("[sessions] GET error:", err);
    return NextResponse.json({ error: "Failed to load sessions" }, { status: 500 });
  }
}
