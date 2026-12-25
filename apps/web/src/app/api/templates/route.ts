import { NextRequest } from "next/server";
import { handleListTemplates } from "@/lib/templates-handlers";

export async function GET(req: NextRequest) {
  return handleListTemplates(req);
}
