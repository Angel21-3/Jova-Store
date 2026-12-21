import type { Metadata } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geist = Geist({ variable: "--font-geist", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Jova Store | Funkos originales",
  description: "Catálogo de Funkos originales con envíos a todo Ecuador. Pide fácilmente por WhatsApp.",
  icons: {
    icon: "/jova-logo.png",
    apple: "/jova-logo.png",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="es"><body className={geist.variable}>{children}</body></html>;
}
