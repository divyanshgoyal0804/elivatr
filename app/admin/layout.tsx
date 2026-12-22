import type { Metadata } from "next";
import { editorFontVars } from "@/lib/editor/fonts";

export const metadata: Metadata = {
  title: "Elivatr admin",
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return <div className={`min-h-screen bg-paper text-ink ${editorFontVars}`}>{children}</div>;
}
