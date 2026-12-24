import { NextRequest } from "next/server";
import { handleRepurposeProject } from "@/lib/project-handlers";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return handleRepurposeProject(req, id);
}
