import { analyticsDimensions, analyticsEvent } from "@/lib/analytics";
import { acceptsPublicWrites, clientBucket, writeDb } from "@/lib/write-db";

export async function POST(request: Request) {
  if (
    !acceptsPublicWrites ||
    request.headers.get("dnt") === "1" ||
    request.headers.get("sec-gpc") === "1"
  ) {
    return new Response(null, { status: 204 });
  }
  if (request.headers.get("sec-fetch-site") !== "same-origin")
    return new Response(null, { status: 403 });
  const reader = request.body?.getReader();
  if (!reader) return new Response(null, { status: 400 });
  try {
    const decoder = new TextDecoder();
    let input = "";
    let total = 0;
    for (
      let chunk = await reader.read();
      !chunk.done;
      chunk = await reader.read()
    ) {
      total += chunk.value.byteLength;
      if (total > 2000) {
        await reader.cancel();
        return new Response(null, { status: 413 });
      }
      input += decoder.decode(chunk.value, { stream: true });
    }
    const parsed = analyticsEvent.safeParse(
      JSON.parse(input + decoder.decode()),
    );
    if (!parsed.success) return new Response(null, { status: 400 });
    const { data, error } = await writeDb().rpc("record_catalogue_event", {
      p_kind: parsed.data.kind,
      p_dimensions: analyticsDimensions(parsed.data),
      p_client: await clientBucket(),
    });
    if (error) {
      console.error("analytics_write_failed", { code: error.code });
      return new Response(null, { status: 503 });
    }
    return new Response(null, { status: data ? 204 : 429 });
  } catch {
    return new Response(null, { status: 400 });
  }
}
