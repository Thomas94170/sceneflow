import { handleRegisterCheckout } from "@/lib/billing-handlers";

export async function POST(req: Request) {
  return handleRegisterCheckout(req);
}
