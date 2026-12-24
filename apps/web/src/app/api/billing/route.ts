import { NextRequest } from "next/server";
import { handleGetBillingStatus } from "@/lib/billing-handlers";

export async function GET(req: NextRequest) {
  return handleGetBillingStatus(req);
}
