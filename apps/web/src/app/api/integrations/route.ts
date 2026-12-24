import { NextRequest } from "next/server";
import {
  handleDeleteIntegration,
  handleListIntegrations,
  handleUpsertIntegration,
} from "@/lib/social-handlers";

export async function GET(req: NextRequest) {
  return handleListIntegrations(req);
}

export async function POST(req: NextRequest) {
  return handleUpsertIntegration(req);
}

export async function DELETE(req: NextRequest) {
  return handleDeleteIntegration(req);
}
