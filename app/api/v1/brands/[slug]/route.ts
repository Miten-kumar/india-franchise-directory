import { getBrand, getBrandOutlets } from "@/lib/db";

export async function GET(
  _: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const missing = () =>
    Response.json({ error: "Brand not found" }, { status: 404 });
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 100)
    return missing();
  try {
    const brand = await getBrand(slug);
    if (!brand) return missing();
    const {
      name,
      category,
      description,
      website,
      models,
      locations,
      territories,
      sources,
      updated,
      origin,
      outletSummary,
      application,
      trainingSupport,
    } = brand;
    const addresses = await getBrandOutlets(slug);
    return Response.json(
      {
        slug,
        name,
        category,
        description,
        website,
        models,
        locations,
        territories,
        sources,
        updated,
        origin,
        outletSummary,
        application,
        trainingSupport,
        documentedOutlets: addresses?.count ?? null,
      },
      {
        headers: {
          "Cache-Control": "public, max-age=60, stale-while-revalidate=120",
        },
      },
    );
  } catch {
    return Response.json(
      { error: "Catalogue temporarily unavailable" },
      { status: 503 },
    );
  }
}
