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
  const data = fs.readFileSync(target);
  const ext = path.extname(target).toLowerCase();
  const contentType =
    ext === ".webm" ? "video/webm" : ext === ".mov" ? "video/quicktime" : "video/mp4";
  return new NextResponse(data, {
    status: 200,
    headers: { "Content-Type": contentType, "Content-Length": String(data.length) },
  });
}
