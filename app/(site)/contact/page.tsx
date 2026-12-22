import { ContactPage } from "@/components/pages/ContactPage";
import { pageMetadata } from "@/lib/content/pages";

// Per-request: the form carries a signed, time-stamped token (min-time anti-bot check).
export const dynamic = "force-dynamic";
export const metadata = pageMetadata("/contact/");
export default ContactPage;
