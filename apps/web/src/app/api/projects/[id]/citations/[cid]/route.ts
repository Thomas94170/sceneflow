import { NextRequest } from "next/server";
import { handleToggleCitationOverlay } from "@/lib/fact-check-handlers";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string; cid: string }> },
) {
  const { id, cid } = await context.params;
  return handleToggleCitationOverlay(req, id, cid);
}
