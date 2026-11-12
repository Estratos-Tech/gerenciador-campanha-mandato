import type { Metadata } from 'next';
import { Manrope } from 'next/font/google';
import './globals.css';

const manrope = Manrope({ variable: '--font-manrope', subsets: ['latin'] });

export const metadata: Metadata = {
  metadataBase: new URL('https://campanha-ulissis-lima.web.app'),
  title: 'Mandato Prime',
  description: 'Gestão de gabinete e mandato parlamentar, emendas, agenda e automação da assessoria.',
  icons: { icon: '/mandato-prime/simbolo-v2.png' },
  openGraph: {
    title: 'Mandato Prime',
    description: 'Dados, processos e automação do gabinete em um só lugar.',
    images: [{ url: '/mandato-prime/compartilhar-v1.png', width: 1200, height: 630 }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Mandato Prime',
    description: 'Dados, processos e automação do gabinete em um só lugar.',
    images: ['/mandato-prime/compartilhar-v1.png'],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pt-BR" suppressHydrationWarning><body className={`${manrope.variable} antialiased`}>{children}</body></html>;
}
