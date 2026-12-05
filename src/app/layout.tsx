import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";
import { connection } from "next/server";
import "./globals.css";

// next/font downloads Manrope at build time and serves it from this origin,
// so visitors never contact Google.
const manrope = Manrope({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-manrope" });

export const metadata: Metadata = {
  title: "HowdyFace",
  description: "Private, temporary video rooms in your browser.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#10151c",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Render per request, so each page gets the fresh CSP nonce from src/proxy.ts.
  await connection();
  return (
    <html lang="en" className={manrope.variable}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
