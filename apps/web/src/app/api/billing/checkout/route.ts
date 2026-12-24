import { NextRequest } from "next/server";
import { handleCreateCheckoutSession } from "@/lib/billing-handlers";

export async function POST(req: NextRequest) {
  return handleCreateCheckoutSession(req);
}
