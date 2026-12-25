import { NextRequest } from "next/server";
import { handlePlaygroundPreview } from "@/lib/playground-handlers";

export async function POST(req: NextRequest) {
  return handlePlaygroundPreview(req);
}
