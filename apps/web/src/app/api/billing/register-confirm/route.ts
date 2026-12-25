import { handleRegisterConfirm } from "@/lib/billing-handlers";

export async function POST(req: Request) {
  return handleRegisterConfirm(req);
}
