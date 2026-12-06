import type { MetadataRoute } from "next";

/**
 * Makes HowdyFace installable ("Add to home screen"), so a guest who joined once from a
 * link can find it again. There is no service worker: nothing is cached on the device,
 * so call links, invite codes and call pages never outlive the call.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "HowdyFace",
    short_name: "HowdyFace",
    description: "Private video calls in your browser. No account, no app. Face-to-face, then gone.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#0187df",
    theme_color: "#0187df",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
