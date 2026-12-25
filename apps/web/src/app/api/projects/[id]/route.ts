import { NextRequest } from "next/server";
import { handleDeleteProject, handleGetProject, handleUpdateProject } from "@/lib/project-handlers";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return handleGetProject(req, id);
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return handleUpdateProject(req, id);
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  return handleDeleteProject(req, id);
}
