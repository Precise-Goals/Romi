import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Romi — Every station is a doorway to Pune",
    short_name: "Romi",
    description:
      "Every station is a doorway to Pune. Station-first urban mobility, transit-hub discovery, personal safety, and Saathi voice companion for Pune & PCMC.",
    start_url: "/home",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0A0914",
    theme_color: "#FF7A00",
    categories: ["travel", "navigation", "lifestyle"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Explore Pune",
        short_name: "Explore",
        description: "Discover stations, walking isochrones, and nearby hubs",
        url: "/explore",
        icons: [
          {
            src: "/icons/icon-192.png",
            sizes: "192x192",
            type: "image/png",
          },
        ],
      },
      {
        name: "Ask Saathi",
        short_name: "Saathi",
        description: "Talk to Saathi voice and transit assistant",
        url: "/saathi",
        icons: [
          {
            src: "/icons/icon-192.png",
            sizes: "192x192",
            type: "image/png",
          },
        ],
      },
      {
        name: "Safety & SOS",
        short_name: "Safety",
        description: "Open SOS emergency tools and live location sharing",
        url: "/safety",
        icons: [
          {
            src: "/icons/icon-192.png",
            sizes: "192x192",
            type: "image/png",
          },
        ],
      },
    ],
  };
}
