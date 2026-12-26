"use client";

import { type ReactNode, useState } from "react";
import { getBankTheme, type PaymentAccount } from "../utils/payment-accounts";

const BANK_LOGOS: Record<string, { src: string; width: number; height: number }> = {
  pichincha: { src: "/bank-pichincha.webp", width: 526, height: 117 },
  guayaquil: { src: "/bank-guayaquil.webp", width: 464, height: 122 },
};

const ICONS = {
  number: "M9 4 7 20M17 4l-2 16M4 9h16M3 15h16",
  holder: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21a8 8 0 0 1 16 0",
  document: "M3 5h18v14H3zM3 10h18M7 15h4",
  swift: "M4 12h16M13 5l7 7-7 7",
};

type BankAccountCardProps = {
  account: PaymentAccount;
  /** Buttons shown under the data, used by the admin panel. */
  actions?: ReactNode;
};

export function BankAccountCard({ account, actions }: BankAccountCardProps) {
  const [copyResult, setCopyResult] = useState<{ key: string; ok: boolean } | null>(
    null
  );
  const theme = getBankTheme(account.bank_name);
  const logo = BANK_LOGOS[theme];

  const rows: { key: keyof typeof ICONS; label: string; value: string }[] = [
    { key: "number", label: account.account_type, value: account.account_number },
    { key: "holder", label: "Nombre", value: account.holder_name },
    { key: "document", label: "Cédula", value: account.holder_document },
  ];
  if (account.swift_code) {
    rows.push({ key: "swift", label: "Código SWIFT", value: account.swift_code });
  }

  async function copyValue(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyResult({ key, ok: true });
    } catch (error) {
      console.error("No se pudo copiar.", error);
      setCopyResult({ key, ok: false });
    }
  }

  return (
    <article className={`payment-account bank-${theme}`}>
      <h4>
        {logo ? (
          <img
            src={logo.src}
            alt={account.bank_name}
            width={logo.width}
            height={logo.height}
          />
        ) : (
          account.bank_name
        )}
      </h4>
      <dl>
        {rows.map((row) => (
          <div key={row.key}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={ICONS[row.key]} />
            </svg>
            <dt>{row.label}</dt>
            <dd className={row.key === "number" ? "payment-number" : undefined}>
              {row.value}
            </dd>
            <button
              type="button"
              onClick={() => void copyValue(row.key, row.value)}
              aria-label={`Copiar ${row.label} de ${account.bank_name}`}
            >
              {copyResult?.key === row.key && copyResult.ok ? "¡Copiado!" : "Copiar"}
            </button>
          </div>
        ))}
      </dl>
      <p className="payment-copy-status" role="status">
        {copyResult &&
          (copyResult.ok
            ? "Copiado. Ya puedes pegarlo en la app de tu banco."
            : "No se pudo copiar. Mantén presionado el dato para copiarlo.")}
      </p>
      {actions}
    </article>
  );
}
