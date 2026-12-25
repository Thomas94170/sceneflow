import { NextResponse } from "next/server";
import {
  deleteSavedMediaFromWorkspace,
  getWorkspaceById,
  isWorkspaceMember,
  listSavedMediaByWorkspace,
  saveMediaToWorkspace,
  type DrizzleDb,
} from "@sceneflow/db";
import { getRuntimeDb } from "./db-runtime";
import { isValidHttpUrl, isValidUuid } from "./validation";

export type PlanTier = "starter" | "growth" | "agency";

const PLAN_SAVED_MEDIA_LIMITS: Record<PlanTier, number> = {
  starter: 10,
  growth: 50,
  agency: 500,
};

export function getSavedMediaLimitForPlan(planTier?: string | null): number {
  if (planTier === "agency") return PLAN_SAVED_MEDIA_LIMITS.agency;
  if (planTier === "growth") return PLAN_SAVED_MEDIA_LIMITS.growth;
  return PLAN_SAVED_MEDIA_LIMITS.starter;
}

interface SavedMediaDeps {
  db?: DrizzleDb;
}

export async function handleListSavedMedia(req: Request, deps: SavedMediaDeps = {}) {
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

    const workspace = await getWorkspaceById(db, workspaceId);
    const planTier = (workspace?.planTier ?? "starter") as PlanTier;
    const limit = getSavedMediaLimitForPlan(planTier);
    const items = await listSavedMediaByWorkspace(db, workspaceId);

    return NextResponse.json(
      {
        items,
        count: items.length,
        limit,
        planTier,
      },
      { status: 200 },
    );
  } catch (err) {
    console.error("[saved-media] GET error:", err);
    return NextResponse.json({ error: "Failed to load saved media" }, { status: 500 });
  }
}

export async function handleSaveMedia(req: Request, deps: SavedMediaDeps = {}) {
  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      provider?: "pixabay" | "unsplash";
      externalId?: string;
      mediaType?: "video" | "image";
      title?: string;
      previewUrl?: string;
      thumbnailUrl?: string;
      aspectRatio?: string;
    };

    const userId = body.userId ?? req.headers.get("x-user-id");
    if (
      !body.workspaceId ||
      !userId ||
      !isValidUuid(body.workspaceId) ||
      (body.provider !== "pixabay" && body.provider !== "unsplash") ||
      !body.externalId?.trim() ||
      !body.previewUrl?.trim() ||
      !isValidHttpUrl(body.previewUrl)
    ) {
      return NextResponse.json(
        { error: "Valid workspaceId, userId, provider, externalId, and previewUrl are required" },
        { status: 400 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const workspace = await getWorkspaceById(db, body.workspaceId);
    const planTier = (workspace?.planTier ?? "starter") as PlanTier;
    const limit = getSavedMediaLimitForPlan(planTier);
    const current = await listSavedMediaByWorkspace(db, body.workspaceId);

    const alreadySaved = current.find(
      (item) => item.provider === body.provider && item.externalId === body.externalId,
    );
    if (alreadySaved) {
      return NextResponse.json(
        { item: alreadySaved, count: current.length, limit, planTier, alreadySaved: true },
        { status: 200 },
      );
    }

    if (current.length >= limit) {
      return NextResponse.json(
        {
          code: "PLAN_LIMIT_REACHED",
          error: `Your ${planTier} plan allows up to ${limit} saved stock items. Upgrade to save more.`,
          limit,
          count: current.length,
          planTier,
        },
        { status: 403 },
      );
    }

    const saved = await saveMediaToWorkspace(db, {
      workspaceId: body.workspaceId,
      provider: body.provider,
      externalId: body.externalId.trim(),
      mediaType: body.mediaType === "image" ? "image" : "video",
      title: body.title?.trim() || `${body.provider} media`,
      previewUrl: body.previewUrl.trim(),
      thumbnailUrl: body.thumbnailUrl?.trim() || null,
      aspectRatio: body.aspectRatio?.trim() || "16:9",
    });

    return NextResponse.json(
      { item: saved, count: current.length + 1, limit, planTier },
      { status: 201 },
    );
  } catch (err) {
    console.error("[saved-media] POST error:", err);
    return NextResponse.json({ error: "Failed to save media" }, { status: 500 });
  }
}

export async function handleDeleteSavedMedia(req: Request, deps: SavedMediaDeps = {}) {
  try {
    const url = new URL(req.url);
    const workspaceId = url.searchParams.get("workspaceId");
    const userId = url.searchParams.get("userId") ?? req.headers.get("x-user-id");
    const id = url.searchParams.get("id");

    if (!workspaceId || !userId || !id || !isValidUuid(workspaceId)) {
      return NextResponse.json(
        { error: "Valid workspaceId, userId, and id are required" },
        { status: 400 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const deleted = await deleteSavedMediaFromWorkspace(db, workspaceId, id);
    return NextResponse.json({ deleted }, { status: 200 });
  } catch (err) {
    console.error("[saved-media] DELETE error:", err);
    return NextResponse.json({ error: "Failed to delete saved media" }, { status: 500 });
  }
}
