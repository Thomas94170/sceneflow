import { NextRequest } from "next/server";
import { handleCreateCharacter, handleListCharacters } from "@/lib/library-handlers";

export async function GET(req: NextRequest) {
  return handleListCharacters(req);
}

export async function POST(req: NextRequest) {
  return handleCreateCharacter(req);
}
