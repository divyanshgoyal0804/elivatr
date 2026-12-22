/** Simple monoline social glyphs. Accessible name comes from the link's aria-label. */
export function SocialIcon({ platform }: { platform: string }) {
  const common = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, "aria-hidden": true } as const;
  switch (platform) {
    case "instagram":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.3" cy="6.7" r="0.6" fill="currentColor" />
        </svg>
      );
    case "linkedin":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <path d="M8 10.500V16M8 7.700V8M12 16v-5.500M12 12.500c0-1.500 1-2 2-2s2 .8 2 2.200V16" />
        </svg>
      );
    case "facebook":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <path d="M14.500 21v-7h2l.4-2.500h-2.400V10c0-.8.300-1.200 1.200-1.200h1.300V6.700C16.800 6.600 16.200 6.500 15.500 6.500 13.700 6.500 12.500 7.500 12.500 9.500v2h-2V14h2v7" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <path d="M2 5h6a3 3 0 0 1 0 6H2zM2 11h7a3.500 3.500 0 0 1 0 7H2zM13.500 7h7M14 14.500c0-2 1.300-3 3-3s3 1 3 3H14c0 2 1.300 3 3 3 1 0 1.800-.4 2.300-1" />
        </svg>
      );
  }
}

export const PLATFORM_NAMES: Record<string, string> = {
  instagram: "Instagram",
  linkedin: "LinkedIn",
  facebook: "Facebook",
  behance: "Behance",
};
