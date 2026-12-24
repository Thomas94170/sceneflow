import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { isWorkspaceMember, type DrizzleDb } from "@sceneflow/db";
import { getRuntimeDb } from "./db-runtime";
import { isValidUuid } from "./validation";

export const MAX_VIDEO_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB
export const MAX_VIDEO_DURATION_SEC = 180; // 3 minutes
const ALLOWED_EXTENSIONS = new Set(["mp4", "mov", "webm"]);

export interface PresignDeps {
  db?: DrizzleDb;
  createPresignedPutUrl?: (key: string, contentType: string) => Promise<{
    uploadUrl: string;
    publicUrl: string;
  }>;
}

export async function handlePresignUpload(req: Request, deps: PresignDeps = {}) {
  try {
    const body = (await req.json()) as {
      workspaceId?: string;
      userId?: string;
      fileName?: string;
      contentType?: string;
      fileSizeBytes?: number;
      durationSec?: number;
    };

    const userId = body.userId ?? req.headers.get("x-user-id");
    if (!body.workspaceId || !userId || !isValidUuid(body.workspaceId) || !body.fileName?.trim()) {
      return NextResponse.json(
        { error: "Valid workspaceId, userId, and fileName are required" },
        { status: 400 },
      );
    }

    const ext = body.fileName.trim().split(".").pop()?.toLowerCase() ?? "";
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return NextResponse.json(
        { error: "Unsupported video format. Allowed: .mp4, .mov, .webm" },
        { status: 400 },
      );
    }

    if (
      typeof body.fileSizeBytes !== "number" ||
      body.fileSizeBytes <= 0 ||
      body.fileSizeBytes > MAX_VIDEO_UPLOAD_BYTES
    ) {
      return NextResponse.json(
        { error: "Video file size must be between 1 byte and 100 MB" },
        { status: 400 },
      );
    }

    if (
      typeof body.durationSec === "number" &&
      (body.durationSec < 0 || body.durationSec > MAX_VIDEO_DURATION_SEC)
    ) {
      return NextResponse.json(
        { error: "Video duration must not exceed 3 minutes (180s)" },
        { status: 400 },
      );
    }

    const db = deps.db ?? (await getRuntimeDb());
    const allowed = await isWorkspaceMember(db, body.workspaceId, userId);
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const objectKey = `uploads/${body.workspaceId}/${randomUUID()}.${ext}`;
    const contentType = body.contentType ?? `video/${ext === "mov" ? "quicktime" : ext}`;

    if (deps.createPresignedPutUrl) {
      const signed = await deps.createPresignedPutUrl(objectKey, contentType);
      return NextResponse.json(
        { key: objectKey, uploadUrl: signed.uploadUrl, publicUrl: signed.publicUrl },
        { status: 201 },
      );
    }

    const origin = new URL(req.url).origin;
    const localEndpoint = `${origin}/api/uploads/local?key=${encodeURIComponent(objectKey)}`;
    const r2PublicBase = process.env.R2_PUBLIC_URL?.replace(/\/$/, "");
    const publicUrl = r2PublicBase ? `${r2PublicBase}/${objectKey}` : localEndpoint;

    return NextResponse.json(
      { key: objectKey, uploadUrl: localEndpoint, publicUrl },
      { status: 201 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to presign upload" },
      { status: 400 },
    );
  }
}
