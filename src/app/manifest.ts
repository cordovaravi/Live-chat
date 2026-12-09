import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "LiveChat",
    short_name: "LiveChat",
    description: "Live gaming streams with chat, gifts and private shows.",
    start_url: "/",
    display: "standalone",
    background_color: "#0c0e16",
    theme_color: "#0c0e16",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
