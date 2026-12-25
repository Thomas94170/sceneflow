import { handleMediaSearch } from "@/lib/media-search-handlers";

export async function GET(req: Request) {
  return handleMediaSearch(req);
}
