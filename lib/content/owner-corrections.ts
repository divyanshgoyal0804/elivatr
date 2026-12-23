/**
 * Owner-approved corrections to verbatim source copy. Everything else on the site is source text exactly as written.
 * owner decision 2026-12-23: corrected typo hello@livatr.com → hello@elivatr.com (the contact page's enquiry email).
 * verify:content applies the same map to the source manifest and lists it under "Owner corrections".
 */
export const OWNER_CORRECTIONS: Record<string, string> = {
  "hello@livatr.com": "hello@elivatr.com",
};

export const corrected = (text: string): string => OWNER_CORRECTIONS[text.trim()] ?? text;
