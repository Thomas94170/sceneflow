import { NextRequest } from "next/server";
import { handleGetWorkspaceBrand, handleUpdateWorkspaceBrand } from "@/lib/brand-handlers";

export async function GET(req: NextRequest) {
  return handleGetWorkspaceBrand(req);
}

export async function PATCH(req: NextRequest) {
  return handleUpdateWorkspaceBrand(req);
}
