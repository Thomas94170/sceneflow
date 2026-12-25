import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { isWorkspaceMember, type DrizzleDb } from "@sceneflow/db";
import { getRuntimeDb } from "./db-runtime";
import { createR2PresignedUrl, isR2Configured } from "./storage";
import { isValidUuid } from "./validation";

export const MAX_VIDEO_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB
export const MAX_VIDEO_DURATION_SEC = 180; // 3 minutes
export const MAX_AVATAR_CALIBRATION_BYTES = 150 * 1024 * 1024; // 150 MB
export const MIN_AVATAR_CALIBRATION_DURATION_SEC = 20;
export const MAX_AVATAR_CALIBRATION_DURATION_SEC = 90;
const ALLOWED_EXTENSIONS_BY_PURPOSE: Record<
  "video" | "photo" | "audio" | "consent" | "avatar_calibration",
  Set<string>
> = {
  video: new Set(["mp4", "mov", "webm"]),
  photo: new Set(["png", "jpg", "jpeg", "webp"]),
  audio: new Set(["mp3", "wav", "m4a", "ogg"]),
  consent: new Set(["mp4", "mov", "webm", "pdf", "png", "jpg", "jpeg"]),
  avatar_calibration: new Set(["mp4", "mov", "webm"]),
};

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
      purpose?: "video" | "photo" | "audio" | "consent" | "avatar_calibration";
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

    const purpose = body.purpose ?? "video";
    const allowedSet = ALLOWED_EXTENSIONS_BY_PURPOSE[purpose] ?? ALLOWED_EXTENSIONS_BY_PURPOSE.video;
    const ext = body.fileName.trim().split(".").pop()?.toLowerCase() ?? "";
    if (!allowedSet.has(ext)) {
      return NextResponse.json(
        { error: `Unsupported ${purpose} format. Allowed: ${Array.from(allowedSet).map((e) => `.${e}`).join(", ")}` },
        { status: 400 },
      );
    }

    const maxBytes =
      purpose === "avatar_calibration" ? MAX_AVATAR_CALIBRATION_BYTES : MAX_VIDEO_UPLOAD_BYTES;
    const maxMbLabel = purpose === "avatar_calibration" ? "150 MB" : "100 MB";
    if (
      typeof body.fileSizeBytes !== "number" ||
      body.fileSizeBytes <= 0 ||
      body.fileSizeBytes > maxBytes
    ) {
      return NextResponse.json(
        { error: `Video file size must be between 1 byte and ${maxMbLabel}` },
        { status: 400 },
      );
    }

    if (purpose === "avatar_calibration") {
      if (
        typeof body.durationSec === "number" &&
        (body.durationSec < MIN_AVATAR_CALIBRATION_DURATION_SEC ||
          body.durationSec > MAX_AVATAR_CALIBRATION_DURATION_SEC)
      ) {
        return NextResponse.json(
          { error: "Avatar calibration video must be between 20s and 90s" },
          { status: 400 },
        );
      }
    } else if (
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

    const prefix = purpose === "consent" ? "consent" : "uploads";
    const objectKey = `${prefix}/${body.workspaceId}/${randomUUID()}.${ext}`;
    const contentType = body.contentType ?? `video/${ext === "mov" ? "quicktime" : ext}`;

    if (deps.createPresignedPutUrl) {
      const signed = await deps.createPresignedPutUrl(objectKey, contentType);
      return NextResponse.json(
        { key: objectKey, uploadUrl: signed.uploadUrl, publicUrl: signed.publicUrl },
        { status: 201 },
      );
    }

    if (isR2Configured()) {
      const uploadUrl = createR2PresignedUrl({
        method: "PUT",
        key: objectKey,
        expiresInSec: 900,
      });
      const r2PublicBase = process.env.R2_PUBLIC_URL?.replace(/\/$/, "");
      const publicUrl =
        purpose === "consent" || !r2PublicBase
          ? createR2PresignedUrl({ method: "GET", key: objectKey, expiresInSec: 3600 })
          : `${r2PublicBase}/${objectKey}`;
      return NextResponse.json({ key: objectKey, uploadUrl, publicUrl }, { status: 201 });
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
