"use client";

import { useState, type InputHTMLAttributes } from "react";

// Champ mot de passe avec un bouton pour afficher ou masquer la saisie (styles : auth-photo.css).
export function PasswordInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [visible, setVisible] = useState(false);
  return (
    <span className="password-field">
      <input {...props} type={visible ? "text" : "password"} />
      <button aria-label="Afficher" aria-pressed={visible} className="password-toggle" onClick={() => setVisible((current) => !current)} type="button">
        <svg aria-hidden="true" fill="none" height="20" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" viewBox="0 0 24 24" width="20">
          <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
          {visible ? null : <path d="M4 20 20 4" />}
        </svg>
      </button>
    </span>
  );
}
