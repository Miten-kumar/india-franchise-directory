/**
 * Asking a renderer for a page this site's own rules already allow.
 *
 * Some brands serve their franchise page only to a browser. The fetch comes back
 * 403 from a content delivery network, while the site's robots.txt allows the
 * path and the site's terms permit collection — both read, and both satisfied,
 * before the request was ever made. The page is then asked for again through
 * Firecrawl, which runs a real browser and returns what it rendered.
 *
 * What this is not: a way past a refusal. A page disallowed by robots.txt, a site
 * whose terms exclude automated collection, a page carrying `noindex` — none of
 * them reach this module, and the checks that follow a direct fetch are applied
 * to a rendered page exactly as they are to any other. Firecrawl's `enhanced`
 * proxy, which exists to get past "advanced anti-bot solutions", is deliberately
 * not the default here: the default renders JavaScript and nothing more. Setting
 * FIRECRAWL_PROXY is a decision to make knowingly.
 *
 * Nothing happens at all unless FIRECRAWL_API_KEY is set, so a collector without
 * one behaves exactly as it did before.
 */
const endpoint = "https://api.firecrawl.dev/v2/scrape";

const log = (event: string, details: object = {}) =>
  console.log(JSON.stringify({ event, ...details }));

let used = 0;
let halted = "";
/** How many pages this process has rendered, for the run's own accounting. */
export const renderedPages = () => used;
export const renderingConfigured = () => Boolean(process.env.FIRECRAWL_API_KEY);

export type RenderOptions = {
  /** The most pages one process will render. Each one is billed. */
  budget: number;
  timeoutMs: number;
  maxBytes: number;
};

export async function render(
  url: string,
  { budget, timeoutMs, maxBytes }: RenderOptions,
): Promise<string | undefined> {
  const key = process.env.FIRECRAWL_API_KEY;
  if (!key || halted) return undefined;
  if (used >= budget) {
    halt("budget of " + budget + " rendered pages reached");
    return undefined;
  }
  used++;
  const control = new AbortController();
  const timer = setTimeout(() => control.abort(), timeoutMs + 5000);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      signal: control.signal,
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        url,
        formats: ["rawHtml"],
        timeout: timeoutMs,
        // Renders the page. It does not try to get past bot protection; see above.
        proxy: process.env.FIRECRAWL_PROXY ?? "basic",
        location: { country: "IN" },
      }),
    });
    // Out of credits or over the rate limit: every further call this process
    // makes would fail the same way, so it stops asking rather than burning the
    // rest of the run on refusals.
    if (response.status === 402 || response.status === 429) {
      halt("renderer refused with HTTP " + response.status);
      return undefined;
    }
    if (!response.ok) {
      log("render_failed", { url, status: response.status });
      return undefined;
    }
    const body: unknown = await response.json();
    const data = (body as { success?: boolean; data?: { rawHtml?: unknown } })?.data;
    const html = data?.rawHtml;
    if (typeof html !== "string" || !html) {
      log("render_empty", { url });
      return undefined;
    }
    if (html.length > maxBytes) {
      log("render_oversized", { url, bytes: html.length });
      return undefined;
    }
    log("rendered", { url, bytes: html.length, used });
    return html;
  } catch (error) {
    log("render_failed", {
      url,
      error: error instanceof Error ? error.message : String(error),
    });
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

function halt(reason: string) {
  halted = reason;
  log("rendering_stopped", { reason, used });
}
