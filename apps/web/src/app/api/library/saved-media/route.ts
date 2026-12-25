import { NextRequest } from "next/server";
import {
  handleDeleteSavedMedia,
  handleListSavedMedia,
  handleSaveMedia,
} from "@/lib/saved-media-handlers";

export async function GET(req: NextRequest) {
  return handleListSavedMedia(req);
}

export async function POST(req: NextRequest) {
  return handleSaveMedia(req);
}

export async function DELETE(req: NextRequest) {
  return handleDeleteSavedMedia(req);
}
