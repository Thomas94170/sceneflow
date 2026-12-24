import { NextRequest } from "next/server";
import { handleSignup } from "@/lib/route-handlers";

export async function POST(req: NextRequest) {
  return handleSignup(req);
}
