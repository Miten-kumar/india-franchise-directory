import { connected, publicDb } from "@/lib/db";

export async function GET() {
  const response = (status: number, database: string) =>
    Response.json(
      { status: status === 200 ? "ok" : "degraded", database },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  if (!connected) return response(503, "unconfigured");
  try {
    const { error } = await publicDb()
      .from("brands")
      .select("slug")
      .eq("status", "published")
      .limit(1)
      .abortSignal(AbortSignal.timeout(4000));
    if (error) return response(503, "unavailable");
    return response(200, "reachable");
  } catch {
    return response(503, "unavailable");
  }
}
