import { NextRequest } from "next/server";
import { handleImportRetention } from "@/lib/analytics-handlers";

export async function POST(req: NextRequest) {
  return handleImportRetention(req);
}
