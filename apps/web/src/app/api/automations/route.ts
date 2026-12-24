import { NextRequest } from "next/server";
import { handleListAutomations, handleTriggerAutomation } from "@/lib/ingestion-handlers";

export async function GET(req: NextRequest) {
  return handleListAutomations(req);
}

export async function POST(req: NextRequest) {
  return handleTriggerAutomation(req);
}
