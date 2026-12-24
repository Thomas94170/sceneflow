import { NextRequest } from "next/server";
import { handleDeleteCharacter } from "@/lib/library-handlers";

export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return handleDeleteCharacter(req, id);
}
