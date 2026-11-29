import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AppShell } from '@/components/app-shell';

export const metadata: Metadata = {
  title: 'IntelKit — Find • Extract • Stay Informed',
  description: 'Automated intelligence workspace to find, extract, and track high-signal opportunities across Telegram, YouTube, and the web.',
  applicationName: 'IntelKit',
  icons: { icon: '/icon.svg' },
};

export const viewport: Viewport = {
  themeColor: '#063D2E',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body><AppShell>{children}</AppShell></body></html>;
}
