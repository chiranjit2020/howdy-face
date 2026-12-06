import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Manrope, Playfair_Display } from "next/font/google";
import { connection } from "next/server";
import { shareMetadata, siteUrl } from "@/lib/share-card";
import "./globals.css";

// next/font downloads Manrope at build time and serves it from this origin,
// so visitors never contact Google.
const manrope = Manrope({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-manrope" });
// Howdy's own pairing: Bricolage Grotesque for headings, Playfair italic for one accent phrase.
const bricolage = Bricolage_Grotesque({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-bricolage" });
const playfair = Playfair_Display({ subsets: ["latin"], weight: ["500"], style: ["italic"], variable: "--font-playfair" });

export const metadata: Metadata = {
  metadataBase: siteUrl,
  ...shareMetadata("HowdyFace", "Private video calls in your browser. No account, no app. Face-to-face, then gone."),
  robots: { index: false, follow: false },
  // iPhone: "Add to Home Screen" opens full screen, with the status bar over Howdy's blue.
  appleWebApp: { capable: true, title: "HowdyFace", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0187df",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Render per request, so each page gets the fresh CSP nonce from src/proxy.ts.
  await connection();
  return (
    <html lang="en" className={`${manrope.variable} ${bricolage.variable} ${playfair.variable}`}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
