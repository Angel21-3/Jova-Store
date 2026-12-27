"use client";

import { type InputHTMLAttributes, type ReactNode, useState } from "react";

const BENEFITS = [
  "Mira el estado de tus pedidos",
  "Compra más rápido, con tus datos guardados",
  "Sigue tu envío con el número de guía",
];

/** Frame shared by the sign-in, sign-up and password screens. */
export function AuthCard({
  title,
  description,
  message,
  children,
}: {
  title: string;
  description: ReactNode;
  message: string;
  children: ReactNode;
}) {
  return (
    <div className="auth-card">
      <aside className="auth-brand">
        <span className="auth-mascot">
          <img src="/jova-mascot.webp" alt="" />
        </span>
        <div>
          <p className="auth-brand-title">Tu colección empieza aquí</p>
          <ul>
            {BENEFITS.map((benefit) => (
              <li key={benefit}>{benefit}</li>
            ))}
          </ul>
        </div>
      </aside>
      <div className="auth-body">
        <h1>{title}</h1>
        <p className="account-description">{description}</p>
        {message && (
          <p
            key={message}
            // On phones the button is far below the message.
            ref={(element) => element?.scrollIntoView({ block: "center" })}
            className="auth-message"
            role="status"
          >
            {message}
          </p>
        )}
        {children}
      </div>
    </div>
  );
}

export function PasswordField({
  label,
  ...input
}: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  const [visible, setVisible] = useState(false);

  return (
    <label>
      {label}
      <span className="password-field">
        <input {...input} type={visible ? "text" : "password"} />
        <button
          type="button"
          aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
          onClick={() => setVisible(!visible)}
        >
          <svg
            viewBox="0 0 24 24"
            width="22"
            height="22"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
            <circle cx="12" cy="12" r="3" />
            {visible && <path d="M4 4l16 16" />}
          </svg>
        </button>
      </span>
    </label>
  );
}
