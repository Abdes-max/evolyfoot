import Link from "next/link";
import "../auth-photo.css";
import { LoginForm } from "./login-form";

export default function ConnexionPage() {
  return (
    <main className="onboarding-shell auth-photo">
      <section className="onboarding-intro">
        <Link className="onboarding-brand" href="/">
          <span className="brand-mark">EV</span> EvolyFoot
        </Link>
        <div>
          <span className="eyebrow light">ESPACE ÉDUCATEUR</span>
          <h1>
            Prépare tes séances. <em>Fais progresser ton équipe.</em>
          </h1>
          <p>Connecte-toi pour accéder à ton plan de progression, tes séances et tes observations.</p>
        </div>
      </section>
      <section className="onboarding-panel">
        <LoginForm />
      </section>
    </main>
  );
}
