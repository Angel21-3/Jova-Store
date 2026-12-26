import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geist = Geist({ variable: "--font-geist", subsets: ["latin"] });

const title = "Jova Store | Funkos originales";
const description =
  "Catálogo de Funkos originales con envíos a todo Ecuador. Pide fácilmente por WhatsApp.";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#4b2377",
};

export const metadata: Metadata = {
  metadataBase: new URL("https://www.jovastoreec.com"),
  title,
  description,
  openGraph: {
    type: "website",
    locale: "es_EC",
    siteName: "Jova Store",
    title,
    description,
    images: ["/jova-logo.png"],
  },
  icons: {
    icon: "/jova-logo.png",
    apple: "/jova-logo.png",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="es"><body className={geist.variable}>{children}</body></html>;
}
