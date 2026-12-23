"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** The home page closes with one composition (its contact call to action and the site closer merged); every other page gets the standard closer. */
export function FooterSwitch({ home, standard }: { home: ReactNode; standard: ReactNode }) {
  return usePathname() === "/" ? home : standard;
}
