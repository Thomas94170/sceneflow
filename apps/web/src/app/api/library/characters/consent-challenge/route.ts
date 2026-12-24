import { handleCreateConsentChallenge } from "@/lib/consent-handlers";

export async function POST(req: Request) {
  return handleCreateConsentChallenge(req);
}
