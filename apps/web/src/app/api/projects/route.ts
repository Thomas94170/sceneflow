import { NextRequest } from "next/server";
import { handleCreateProject, handleListProjects } from "@/lib/project-handlers";

export async function GET(req: NextRequest) {
  return handleListProjects(req);
}

export async function POST(req: NextRequest) {
  return handleCreateProject(req);
}
