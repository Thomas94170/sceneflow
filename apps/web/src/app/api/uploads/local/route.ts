import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";

function resolveUploadPath(key: string): string | null {
  const sanitized = key.replace(/^\/+/, "");
  if (!sanitized || sanitized.includes("..")) return null;
  const cwd = process.cwd();
  const base = cwd.endsWith(path.join("apps", "web")) ? path.resolve(cwd, "../..") : cwd;
  const root = path.join(base, ".sceneflow-uploads");
  const full = path.resolve(root, sanitized);
  if (!full.startsWith(root)) return null;
  return full;
}

export async function PUT(req: NextRequest) {
  const key = req.nextUrl.searchParams.get("key");
  if (!key) {
    return NextResponse.json({ error: "Missing key" }, { status: 400 });
  }
  const target = resolveUploadPath(key);
  if (!target) {
    return NextResponse.json({ error: "Invalid key" }, { status: 400 });
  }
  const buffer = Buffer.from(await req.arrayBuffer());
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, buffer);
  return NextResponse.json({ ok: true, key, size: buffer.length }, { status: 200 });
}

export async function GET(req: NextRequest) {
  const key = req.nextUrl.searchParams.get("key");
  if (!key) {
    return NextResponse.json({ error: "Missing key" }, { status: 400 });
  }
  const target = resolveUploadPath(key);
  if (!target || !fs.existsSync(target)) {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }

  const stat = fs.statSync(target);
  const fileSize = stat.size;
  const ext = path.extname(target).toLowerCase();
  const mimeMap: Record<string, string> = {
    ".webm": "video/webm",
    ".mov": "video/quicktime",
    ".mp4": "video/mp4",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".ogg": "audio/ogg",
    ".pdf": "application/pdf",
  };
  const contentType = mimeMap[ext] ?? "application/octet-stream";

  const rangeHeader = req.headers.get("range");
  if (rangeHeader) {
    const match = /bytes=(\d*)-(\d*)/.exec(rangeHeader);
    const start = match?.[1] ? Number(match[1]) : 0;
    const end = match?.[2] ? Math.min(Number(match[2]), fileSize - 1) : fileSize - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= fileSize) {
      return new NextResponse(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${fileSize}` },
      });
    }

    const chunkSize = end - start + 1;
    const fd = fs.openSync(target, "r");
    const chunk = Buffer.alloc(chunkSize);
    fs.readSync(fd, chunk, 0, chunkSize, start);
    fs.closeSync(fd);

    return new NextResponse(chunk, {
      status: 206,
      headers: {
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Accept-Ranges": "bytes",
        "Content-Length": String(chunkSize),
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=3600",
      },
    });
  }

  const data = fs.readFileSync(target);
  return new NextResponse(data, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(fileSize),
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
