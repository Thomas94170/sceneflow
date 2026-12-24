import { NextRequest } from "next/server";
import { handleFactCheckProject, handleListProjectClaims } from "@/lib/fact-check-handlers";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return handleListProjectClaims(req, id);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return handleFactCheckProject(req, id);
}
