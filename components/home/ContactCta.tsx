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
  return (
    <section className="cta" aria-labelledby="cta-h">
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
