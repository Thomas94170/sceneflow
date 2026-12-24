import { NextRequest } from "next/server";
import { handlePresignUpload } from "@/lib/upload-handlers";

export async function POST(req: NextRequest) {
  return handlePresignUpload(req);
}
