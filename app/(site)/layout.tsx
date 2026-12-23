import { SiteFooter } from "@/components/site/footer";
import { FooterSwitch } from "@/components/site/footer-switch";
import { SiteHeader } from "@/components/site/header";
import { Reveals } from "@/components/site/motion/reveals";
import { SmoothScroll } from "@/components/site/motion/smooth-scroll";
import { getHome } from "@/lib/content";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  const c = getHome().contactCta;
  return (
    <div className="site-root">
      <a href="#main" className="skip-link">Skip to main content</a>
      <SiteHeader />
      {children}
      <FooterSwitch
        standard={<SiteFooter />}
        home={<SiteFooter home={{ heading: c.heading.text, subheading: c.subheading.text, text: c.text.text }} />}
      />
      <SmoothScroll />
      <Reveals />
    </div>
  );
}
