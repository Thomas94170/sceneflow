import { NextRequest } from "next/server";
import { handleCreateAbHooks } from "@/lib/project-handlers";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return handleCreateAbHooks(req, id);
}
