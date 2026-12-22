import { LegalPage } from "@/components/pages/LegalPage";
import { pageMetadata } from "@/lib/content/pages";

export const metadata = pageMetadata("/terms-of-service/");
export default function Page() {
  return <LegalPage path="/terms-of-service/" />;
}
