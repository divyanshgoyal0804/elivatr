import "./process.css";

export interface ProcessStep {
  number: string;
  title: string;
  text: string;
}

/** How we work: four steps as a staggered poster, numerals as lime blocks. No rules, no cards. */
export function Process({ heading, steps }: { heading: string; steps: ProcessStep[] }) {
  return (
    <section className="proc on-bone" aria-labelledby="proc-h">
      <div className="container-site">
        <h2 id="proc-h" className="display proc__h fit-h" data-reveal="chars">{heading}</h2>
        <ol className="proc__list">
          {steps.map((s, i) => (
            <li key={s.number} className="proc-step" data-flip={i % 2 === 1}>
              <span className="proc-num display">{s.number}</span>
              <div className="proc-body">
                <h3 className="display proc-body__h">{s.title}</h3>
                <p className="proc-body__p">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
