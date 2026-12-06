import { siteUrl } from "@/lib/catalog";

export function GET() {
  return new Response(
    [
      "# FranchiseDekho",
      "",
      "> An independent franchise research directory for India. Published profiles link to their supporting sources and check dates.",
      "",
      "- [Directory](" + siteUrl + "/directory)",
      "- [Editorial approach](" + siteUrl + "/about)",
      "- [Published profile URLs](" + siteUrl + "/sitemap.xml)",
      "",
      "Franchise outlet addresses and open development territories describe separate claims. Commercial figures apply to the cited operating model.",
      "",
    ].join("\n"),
    { headers: { "Content-Type": "text/plain; charset=utf-8" } },
  );
}
