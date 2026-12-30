import { NextRequest } from "next/server";
import { handleUpdateCharacterPreview } from "@/lib/library-handlers";

export async function POST(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return handleUpdateCharacterPreview(req, id);
}
