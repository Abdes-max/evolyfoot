import Link from "next/link";
import "../auth-photo.css";
import { RegisterForm } from "./register-form";

export default function InscriptionPage() {
  return (
    <main className="onboarding-shell auth-photo">
      <section className="onboarding-intro">
        <Link className="onboarding-brand" href="/">
          <span className="brand-mark">EV</span> EvolyFoot
        </Link>
        <div className="onboarding-hook">
          <span className="eyebrow light">ESPACE ÉDUCATEUR</span>
          <h1>Ta première séance prête en moins de 10 minutes.</h1>
          <p>Un diagnostic guidé, un plan de progression sur quatre semaines, des séances déjà reliées à tes priorités.</p>
          <ol className="onboarding-loop" aria-label="La boucle EvolyFoot">
            <li>Planifier</li>
            <li>Entraîner</li>
            <li>Observer</li>
            <li>Ajuster</li>
          </ol>
        </div>
      </section>
      <section className="onboarding-panel">
        <RegisterForm />
      </section>
    </main>
  );
}
