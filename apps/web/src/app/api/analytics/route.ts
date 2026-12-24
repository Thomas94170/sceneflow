import { NextRequest } from "next/server";
import { handleListRetention } from "@/lib/analytics-handlers";

export async function GET(req: NextRequest) {
  return handleListRetention(req);
}
