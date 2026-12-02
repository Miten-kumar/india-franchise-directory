import { siteUrl } from "@/lib/catalog";
export default function robots() {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/compare", "/brands/*/review"],
    },
    sitemap: siteUrl + "/sitemap.xml",
  };
}
