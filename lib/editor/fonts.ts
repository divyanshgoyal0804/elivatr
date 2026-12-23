import localFont from "next/font/local";

/**
 * Self-hosted (SIL OFL 1.1) editor/article fonts. Hanken Grotesk and Bricolage Grotesque come from the root layout.
 * Import this module ONLY from the admin layout and the article page so public pages don't preload these files.
 */
const sourceSerif = localFont({
  src: [
    { path: "../../app/fonts/source-serif-4-latin-wght-normal.woff2", style: "normal", weight: "200 900" },
    { path: "../../app/fonts/source-serif-4-latin-wght-italic.woff2", style: "italic", weight: "200 900" },
  ],
  variable: "--font-source-serif",
  display: "swap",
  preload: false,
});
const inter = localFont({ src: "../../app/fonts/inter-latin-wght-normal.woff2", variable: "--font-inter", weight: "100 900", display: "swap", preload: false });
const jetbrains = localFont({ src: "../../app/fonts/jetbrains-mono-latin-wght-normal.woff2", variable: "--font-jetbrains-mono", weight: "100 800", display: "swap", preload: false });
const bitter = localFont({ src: "../../app/fonts/bitter-latin-wght-normal.woff2", variable: "--font-bitter", weight: "100 900", display: "swap", preload: false });

export const editorFontVars = [sourceSerif, inter, jetbrains, bitter].map((f) => f.variable).join(" ");
