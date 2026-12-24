import { NextRequest } from "next/server";
import { handleListDirectorRules, handlePatchDirectorRule } from "@/lib/analytics-handlers";

export async function GET(req: NextRequest) {
  return handleListDirectorRules(req);
}

export async function PATCH(req: NextRequest) {
  return handlePatchDirectorRule(req);
}
