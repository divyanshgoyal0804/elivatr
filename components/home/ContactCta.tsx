"use client";

import { useRef } from "react";

export function ContactCta({
  heading,
  subheading,
  text,
  buttonLabel,
  buttonHref,
}: {
  heading: string;
  subheading: string;
  text: string;
  buttonLabel: string;
  buttonHref: string;
}) {
  const ref = useRef<HTMLElement>(null);
  /** The CTA is revealed from beneath the previous section (sticky); when focus lands on it while it is
   *  still covered, scroll the cover clear so the focused control is actually visible. */
  const onFocus = () => {
    const el = ref.current;
    const cover = el?.previousElementSibling as HTMLElement | null;
    if (!el || !cover) return;
    const coverBottom = cover.getBoundingClientRect().bottom;
    const ctaH = el.offsetHeight;
    const delta = coverBottom - (window.innerHeight - ctaH);
    if (delta > 0) window.scrollBy({ top: delta, behavior: "instant" });
  };
  return (
    <section ref={ref} onFocus={onFocus} className="cta" aria-labelledby="cta-h">
      <div className="container-site grid-site cta__in">
        <h2 id="cta-h" className="cta__h text-display-lg col-span-4 md:col-span-8">
          {heading}
        </h2>
        <div className="cta__side col-span-4 md:col-span-4">
          <p className="cta__sub text-subheading">{subheading}</p>
          <p className="text-lead">{text}</p>
          <a href={buttonHref} target="_blank" rel="noopener noreferrer" className="cta__btn">
            {buttonLabel}
          </a>
        </div>
      </div>
    </section>
  );
}
