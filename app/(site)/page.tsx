import { ServicesStage } from "@/components/site/motion/ServicesStage";
import { getServicesSequence } from "@/lib/content";

export default function Home() {
  const services = getServicesSequence();
  return (
    <main id="main" tabIndex={-1}>
      <section id="services" className="svc" aria-labelledby="services-heading">
        <ServicesStage heading={services.heading} panels={services.panels} />
      </section>
    </main>
  );
}
