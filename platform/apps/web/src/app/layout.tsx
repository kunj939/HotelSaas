import type { Metadata, Viewport } from 'next';
import { Inter, Manrope } from 'next/font/google';
import { SITE_URL } from '@/lib/site';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const manrope = Manrope({ subsets: ['latin'], variable: '--font-manrope', display: 'swap' });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: 'TableBloom: restaurant management software', template: '%s | TableBloom' },
  description: 'Manage orders, billing, kitchen, inventory and customers with one simple restaurant management platform. From ₹999 per month per outlet.',
  openGraph: { siteName: 'TableBloom', locale: 'en_IN', type: 'website' },
};
export const viewport: Viewport = { themeColor: '#ffffff' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${inter.variable} ${manrope.variable}`}>
      <body>{children}</body>
    </html>
  );
}
