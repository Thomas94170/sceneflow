import { NextRequest } from "next/server";
import { handleResetPassword } from "@/lib/route-handlers";

export async function POST(req: NextRequest) {
  return handleResetPassword(req);
}
