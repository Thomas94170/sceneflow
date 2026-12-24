import { NextRequest } from "next/server";
import { handleCreateWorkspace } from "@/lib/route-handlers";

export async function POST(req: NextRequest) {
  return handleCreateWorkspace(req);
}
