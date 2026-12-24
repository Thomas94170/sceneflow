import { NextRequest } from "next/server";
import { handleGetReviewComments, handlePostReviewComment } from "@/lib/review-handlers";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  return handleGetReviewComments(req, token);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  return handlePostReviewComment(req, token);
}
