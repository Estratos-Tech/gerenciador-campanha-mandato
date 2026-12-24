import type { Metadata } from "next";
import { Inter, Plus_Jakarta_Sans, Source_Code_Pro } from "next/font/google";
import "./globals.css";
import { MandatoProvider } from "@/components/MandatoProvider";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ScopedQueryProvider } from "@/components/ScopedQueryProvider";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

const sourceCode = Source_Code_Pro({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-source-code",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Mandato Prime — Gestão Parlamentar & Orçamento",
  description:
    "Plataforma espacial de gestão de mandato parlamentar, orçamento, emendas, atuação legislativa e inteligência política.",
  openGraph: {
    title: "Mandato Prime — Gestão Parlamentar & Orçamento",
    description:
      "Plataforma espacial de gestão de mandato parlamentar, orçamento, emendas, atuação legislativa e inteligência política.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="pt-BR"
      className={`${jakarta.variable} ${inter.variable} ${sourceCode.variable}`}
      suppressHydrationWarning
    >
      <body data-design-system="figma-spatial-ui" className="surface-texture text-light-on-background dark:text-dark-on-background font-body antialiased transition-colors duration-menu-open ease-menu-open min-h-screen">
        <ErrorBoundary>
          <MandatoProvider><ScopedQueryProvider>{children}</ScopedQueryProvider></MandatoProvider>
        </ErrorBoundary>
      </body>
    </html>
  );
}
