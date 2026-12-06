import { discoveryFilters } from "@/lib/discovery-filters";
import { directoryPage } from "@/lib/directory-page";
import { searchOptions } from "@/lib/search-options";
import { suggest } from "@/lib/search";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const q = params.get("q")?.trim().slice(0, 120);
  if (!q) return Response.json([]);
  const filters = discoveryFilters(Object.fromEntries(params));
  delete filters.sort;
  delete filters.group;
  delete filters.page;
  try {
    const result = await directoryPage({ ...filters, q, suggest: "1" });
    return Response.json(suggest(searchOptions(result.suggestions), q), {
      headers: { "Cache-Control": "private, max-age=60" },
    });
  } catch (error) {
    console.error(
      "directory_suggestions_failed",
      error instanceof Error ? error.message : "Unknown error",
    );
    return Response.json([], { status: 503 });
  }
}
