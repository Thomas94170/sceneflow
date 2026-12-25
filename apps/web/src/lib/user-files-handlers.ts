import { NextResponse } from "next/server";
import {
  createUserFileRecord,
  deleteUserFileRecord,
  isWorkspaceMember,
  listUserFilesByWorkspace,
  type DrizzleDb,
} from "@sceneflow/db";
import { getRuntimeDb } from "./db-runtime";
import { isValidHttpUrl, isValidUuid } from "./validation";

interface UserFilesDeps {
  db?: DrizzleDb;
}

function isValidMediaUrl(url: string): boolean {
  return url.startsWith("/api/uploads/") || isValidHttpUrl(url);
}

export async function handleListUserFiles(req: Request, deps: UserFilesDeps = {}) {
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

    const files = await listUserFilesByWorkspace(db, workspaceId);
    return NextResponse.json({ files }, { status: 200 });
  } catch (err) {
    console.error("[library-files] GET error:", err);
    return NextResponse.json({ error: "Failed to load uploaded files" }, { status: 500 });
  }
}

export async function handleCreateUserFile(req: Request, deps: UserFilesDeps = {}) {
  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      title?: string;
      mediaType?: "video" | "image" | "audio";
      fileUrl?: string;
      fileSizeBytes?: number;
    };

    const userId = body.userId ?? req.headers.get("x-user-id");
    if (
      !body.workspaceId ||
      !userId ||
      !isValidUuid(body.workspaceId) ||
      !body.title?.trim() ||
      !body.fileUrl?.trim() ||
      !isValidMediaUrl(body.fileUrl.trim())
    ) {
      return NextResponse.json(
        { error: "Valid workspaceId, userId, title, and fileUrl are required" },
        { status: 400 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const mediaType =
      body.mediaType === "image" || body.mediaType === "audio" ? body.mediaType : "video";

    const file = await createUserFileRecord(db, {
      workspaceId: body.workspaceId,
      title: body.title.trim(),
      mediaType,
      fileUrl: body.fileUrl.trim(),
      fileSizeBytes:
        typeof body.fileSizeBytes === "number" && body.fileSizeBytes > 0
          ? Math.floor(body.fileSizeBytes)
          : 0,
    });

    return NextResponse.json({ file }, { status: 201 });
  } catch (err) {
    console.error("[library-files] POST error:", err);
    return NextResponse.json({ error: "Failed to save uploaded file" }, { status: 500 });
  }
}

export async function handleDeleteUserFile(req: Request, deps: UserFilesDeps = {}) {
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

    const deleted = await deleteUserFileRecord(db, workspaceId, id);
    return NextResponse.json({ deleted }, { status: 200 });
  } catch (err) {
    console.error("[library-files] DELETE error:", err);
    return NextResponse.json({ error: "Failed to delete file" }, { status: 500 });
  }
}
