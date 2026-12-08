import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Notebook & Reminder",
    short_name: "Notebook",
    description: "Notes in English, Sinhala and Tamil, hourly reminders, water and exercise tracking.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f6f4ef",
    theme_color: "#2f5bea",
    categories: ["productivity", "health", "education"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "New note", url: "/notes", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Log water", url: "/water", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Start walk", url: "/exercise", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
