import type { Viewport } from 'next';
import { Header } from '@/components/Header';
import { Footer } from '@/components/ui';

export const viewport: Viewport = { themeColor: '#0b0604' };

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="night">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:z-[60] focus:bg-white focus:p-4">Skip to content</a>
      <Header />
      <main id="main">{children}</main>
      <Footer />
    </div>
  );
}
