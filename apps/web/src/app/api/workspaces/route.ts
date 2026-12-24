import { NextRequest } from "next/server";
import { handleCreateWorkspace, handleListWorkspaces } from "@/lib/route-handlers";

export async function GET(req: NextRequest) {
  return handleListWorkspaces(req);
}

export async function POST(req: NextRequest) {
  return handleCreateWorkspace(req);
}
