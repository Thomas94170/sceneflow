import { NextRequest } from "next/server";
import { handleCreateReviewLink } from "@/lib/review-handlers";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return handleCreateReviewLink(req, id);
}
