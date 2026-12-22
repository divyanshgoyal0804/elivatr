/** Dates the way the live site prints them: "December 12, 2026" (WordPress site time = IST). */
export function formatPostDate(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(iso));
}
