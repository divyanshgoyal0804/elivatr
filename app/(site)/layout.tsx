import { SiteFooter } from "@/components/site/footer";
import { SiteHeader } from "@/components/site/header";
import { SmoothScroll } from "@/components/site/motion/smooth-scroll";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="site-root">
      <a href="#main" className="skip-link">Skip to main content</a>
      <SiteHeader />
      {children}
      <SiteFooter />
      <SmoothScroll />
    </div>
  );
}
