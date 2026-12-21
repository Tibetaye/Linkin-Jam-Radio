import type { MetadataRoute } from "next";

// Lets staff and partners add the app to their phone's home screen.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Linkin’ Jam Radio Program",
    short_name: "Linkin’ Jam",
    description: "Weekly programs, ad studio and partner office for the Linkin’ Jam Radio Program.",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#f28c00",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
