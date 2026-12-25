import { NextRequest } from "next/server";
import { handleListSessions } from "@/lib/sessions-handlers";

export async function GET(req: NextRequest) {
  return handleListSessions(req);
}
