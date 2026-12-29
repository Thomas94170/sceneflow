import { NextRequest } from "next/server";
import { handleApproveProject } from "@/lib/review-handlers";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return handleApproveProject(req, id);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return handleApproveProject(req, id);
}
