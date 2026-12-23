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
// Display face: Archivo, variable on weight AND width (wdth 62–125). The width axis carries the expanded caps of the site.
const archivo = localFont({
  src: "./fonts/archivo-latin-wdth-normal.woff2",
  variable: "--font-archivo",
  weight: "100 900",
  display: "swap",
  adjustFontFallback: "Arial",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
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
    <html lang="en" suppressHydrationWarning className={`${bricolage.variable} ${archivo.variable} ${hanken.variable}`}>
      <head>
        {/* Sets the "js" class before first paint so pinned / scroll-driven layouts (hero, services) never shift after hydration. No JS: plain stacked layout. */}
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js');setTimeout(function(){if(!window.__rv)document.documentElement.classList.add('reveal-failsafe')},6000)" }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
