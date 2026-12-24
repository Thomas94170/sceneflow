import { NextRequest } from "next/server";
import { handlePublishProject } from "@/lib/review-handlers";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return handlePublishProject(req, id);
}
