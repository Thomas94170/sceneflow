import { NextRequest } from "next/server";
import { handleListCalendarProjects, handleSchedulePublish } from "@/lib/social-handlers";

export async function GET(req: NextRequest) {
  return handleListCalendarProjects(req);
}

export async function POST(req: NextRequest) {
  return handleSchedulePublish(req);
}
