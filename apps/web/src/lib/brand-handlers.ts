import { NextResponse } from "next/server";
import {
  getWorkspaceById,
  isWorkspaceMember,
  updateWorkspaceBrandKit,
  type BrandKitConfig,
  type DrizzleDb,
} from "@sceneflow/db";
import { getRuntimeDb } from "./db-runtime";
import { isValidUuid } from "./validation";

export async function handleGetWorkspaceBrand(req: Request, deps: { db?: DrizzleDb } = {}) {
  try {
    const url = new URL(req.url);
    const workspaceId = url.searchParams.get("workspaceId");
    const userId = url.searchParams.get("userId") ?? req.headers.get("x-user-id");

    if (!workspaceId || !userId || !isValidUuid(workspaceId)) {
      return NextResponse.json({ error: "Valid workspaceId and userId are required" }, { status: 400 });
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const workspace = await getWorkspaceById(db, workspaceId);
    if (!workspace) {
      return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
    }

    return NextResponse.json(
      { brandKit: workspace.brandKitJson, c2paEnabled: workspace.c2paEnabled },
      { status: 200 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load brand kit" },
      { status: 500 },
    );
  }
}

export async function handleUpdateWorkspaceBrand(req: Request, deps: { db?: DrizzleDb } = {}) {
  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      c2paEnabled?: boolean;
      brandKit?: Partial<BrandKitConfig>;
    };

    const userId = body.userId ?? req.headers.get("x-user-id");
    if (!body.workspaceId || !userId || !body.brandKit) {
      return NextResponse.json({ error: "workspaceId, userId, and brandKit are required" }, { status: 400 });
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const normalizedBrandKit: BrandKitConfig = {
      primaryColor: body.brandKit.primaryColor ?? "#6366f1",
      accentColor: body.brandKit.accentColor ?? "#10b981",
      fontFamily: body.brandKit.fontFamily ?? "Noto Sans",
      rtlFontFamily: body.brandKit.rtlFontFamily ?? "Noto Sans Arabic",
      logoUrl: body.brandKit.logoUrl,
      brollAssetUrls: Array.isArray(body.brandKit.brollAssetUrls) ? body.brandKit.brollAssetUrls : [],
    };

    const updated = await updateWorkspaceBrandKit(db, {
      workspaceId: body.workspaceId,
      brandKitJson: normalizedBrandKit,
      c2paEnabled: body.c2paEnabled ?? true,
    });

    if (!updated) {
      return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
    }

    return NextResponse.json(
      { workspace: updated, brandKit: updated.brandKitJson, c2paEnabled: updated.c2paEnabled },
      { status: 200 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Brand kit update failed" },
      { status: 400 },
    );
  }
}
