import { publishedCities, publishedDistricts } from "@/lib/directory-page";
import { discoveryFilters } from "@/lib/discovery-filters";

export async function GET(request: Request) {
  const { state } = discoveryFilters({
    state: new URL(request.url).searchParams.get("state") || undefined,
  });
  try {
    const [cities, districts] = await Promise.all([
      publishedCities(state || ""),
      publishedDistricts(state || ""),
    ]);
    return Response.json(
      { cities, districts },
      {
        headers: {
          "Cache-Control": "public, max-age=60, stale-while-revalidate=60",
        },
      },
    );
  } catch {
    return Response.json(
      { error: "Locations temporarily unavailable" },
      { status: 503 },
    );
  }
}
