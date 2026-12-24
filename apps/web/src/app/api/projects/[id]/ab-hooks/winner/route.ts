import { NextRequest } from "next/server";
import { handlePromoteWinner } from "@/lib/analytics-handlers";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return handlePromoteWinner(req, id);
}
