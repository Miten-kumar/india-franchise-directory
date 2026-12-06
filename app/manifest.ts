import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "FranchiseDekho",
    short_name: "FranchiseDekho",
    description: "Research and compare franchises in India.",
    start_url: "/",
    scope: "/",
    lang: "en-IN",
    display: "standalone",
    background_color: "#f7faf8",
    theme_color: "#164f3e",
    icons: [
      { src: "/app-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/app-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
