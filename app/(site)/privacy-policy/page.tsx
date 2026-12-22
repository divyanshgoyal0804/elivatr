import { LegalPage } from "@/components/pages/LegalPage";
import { pageMetadata } from "@/lib/content/pages";

export const metadata = pageMetadata("/privacy-policy/");
// The live page has no visible title; the document heading comes from its source meta ("Privacy Policy - Elivatr").
export default function Page() {
  return <LegalPage path="/privacy-policy/" hiddenTitle="Privacy Policy" />;
}
