import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Términos y condiciones | Jova Store",
  description:
    "Cómo funcionan los pedidos, pagos, envíos y cambios en Jova Store.",
};

export default function TermsLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children;
}
