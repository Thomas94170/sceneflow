import { handleVerifyConsent } from "@/lib/consent-handlers";

export async function POST(req: Request) {
  return handleVerifyConsent(req);
}
