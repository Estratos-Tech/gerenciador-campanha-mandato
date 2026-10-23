import type { Metadata } from 'next';
import { Manrope } from 'next/font/google';
import './globals.css';

const manrope = Manrope({ variable: '--font-manrope', subsets: ['latin'] });

export const metadata: Metadata = {
  metadataBase: new URL('https://campanha-ulissis-lima.web.app'),
  title: 'Gerenciador de Campanha',
  description: 'Gestão de campanha, apoiadores, território, agenda, financeiro e resultados eleitorais.',
  openGraph: {
    title: 'Gerenciador de Campanha',
    description: 'Toda a operação eleitoral em um só lugar.',
    images: [{ url: '/gc-brand.svg', width: 1200, height: 630 }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Gerenciador de Campanha',
    description: 'Toda a operação eleitoral em um só lugar.',
    images: ['/gc-brand.svg'],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR" suppressHydrationWarning><body className={`${manrope.variable} antialiased`}>{children}</body></html>;
}
