import { NextRequest } from "next/server";
import { handleLogin } from "@/lib/route-handlers";

export async function POST(req: NextRequest) {
  return handleLogin(req);
}
