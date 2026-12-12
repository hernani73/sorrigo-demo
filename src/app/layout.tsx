import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { ProtetorAcesso } from '../components/auth/ProtetorAcesso';
import { AppShell } from '../components/layout/AppShell';
import { FaixaDemo } from '../components/layout/FaixaDemo';
import { CentralAvisos } from '../components/ui/CentralAvisos';

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'SorriGo - Gestão Odontológica',
  description: 'Sistema de gestão clínica e odontograma digital',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'SorriGo',
  },
};

export const viewport: Viewport = {
  themeColor: '#4048d8',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR">
      <body className={`${inter.className} bg-background text-slate-700`}>
        <FaixaDemo />
        <ProtetorAcesso>
          <AppShell>{children}</AppShell>
        </ProtetorAcesso>
        <CentralAvisos />
      </body>
    </html>
  );
}
