import type { Metadata } from "next";
import localFont from "next/font/local";
import { getSiteUrl } from "@/lib/env";
import "./globals.css";

// Self-hosted, SIL OFL 1.1 variable fonts (copied from @fontsource-variable packages; no CDN).
const bricolage = localFont({
  src: "./fonts/bricolage-grotesque-latin-wght-normal.woff2",
  variable: "--font-bricolage",
  weight: "200 800",
  display: "swap",
});
const hanken = localFont({
  src: "./fonts/hanken-grotesk-latin-wght-normal.woff2",
  variable: "--font-hanken",
  weight: "100 900",
  display: "swap",
});

// metadataBase makes every relative canonical / og:image absolute against SITE_URL (otherwise Next falls back to localhost).
export function generateMetadata(): Metadata {
  return { title: "Elivatr", metadataBase: getSiteUrl() };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${bricolage.variable} ${hanken.variable}`}>
      <body>{children}</body>
    </html>
  );
}
