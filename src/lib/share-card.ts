import type { Metadata } from "next";

/**
 * The preview card chat apps show for a HowdyFace link (WhatsApp, Telegram, iMessage...).
 * One static image for every link, so it reveals nothing about a call.
 */
export const shareImage = { url: "/og/howdyface-invite.png", type: "image/png", width: 1200, height: 630, alt: "HowdyFace: Face-to-face, then gone. Join the video call." };

/** Absolute base for the card's URL; Vercel sets the production domain. */
export const siteUrl = new URL(
  process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000",
);

export function shareMetadata(title: string, description: string, path = "/"): Metadata {
  return {
    title,
    description,
    openGraph: { type: "website", siteName: "HowdyFace", url: path, title, description, images: [shareImage] },
    twitter: { card: "summary_large_image", title, description, images: [shareImage] },
  };
}
