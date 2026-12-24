import { NextRequest } from "next/server";
import { handleWebhookIngest } from "@/lib/ingestion-handlers";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ workspaceId: string }> },
) {
  const { workspaceId } = await context.params;
  return handleWebhookIngest(req, workspaceId);
}
