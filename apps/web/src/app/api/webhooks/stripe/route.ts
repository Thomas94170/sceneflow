import { NextRequest } from "next/server";
import { handleStripeWebhook } from "@/lib/billing-handlers";

export async function POST(req: NextRequest) {
  return handleStripeWebhook(req);
}
