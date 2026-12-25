import { handleDirectorChat } from "@/lib/studio-v3-handlers";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return handleDirectorChat(req, id);
}
