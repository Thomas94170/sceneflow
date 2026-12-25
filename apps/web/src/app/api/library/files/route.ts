import { NextRequest } from "next/server";
import {
  handleCreateUserFile,
  handleDeleteUserFile,
  handleListUserFiles,
} from "@/lib/user-files-handlers";

export async function GET(req: NextRequest) {
  return handleListUserFiles(req);
}

export async function POST(req: NextRequest) {
  return handleCreateUserFile(req);
}

export async function DELETE(req: NextRequest) {
  return handleDeleteUserFile(req);
}
