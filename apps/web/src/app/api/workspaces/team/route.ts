import { NextRequest } from "next/server";
import { handleListTeam, handleUpsertTeamMember } from "@/lib/review-handlers";

export async function GET(req: NextRequest) {
  return handleListTeam(req);
}

export async function POST(req: NextRequest) {
  return handleUpsertTeamMember(req);
}
