import "./contact-cta.css";

/** The contact call to action: black, the source line at full width, one lime pill. */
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
    <section className="cta on-black" aria-labelledby="cta-h">
      <div className="container-site cta__in">
        <h2 id="cta-h" className="display cta__h fit-h">{heading}</h2>
        <div className="cta__side">
          <p className="cta__sub">{subheading}</p>
          <p className="cta__text">{text}</p>
          <a href={buttonHref} target="_blank" rel="noopener noreferrer" className="cta-button cta-button--lime cta-button--lg">
            {buttonLabel}
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2.5" />
            </svg>
          </a>
        </div>
      </div>
    </section>
  );
}
