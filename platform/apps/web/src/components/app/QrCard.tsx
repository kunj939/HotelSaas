import { useMemo } from 'react';
import { brandQr } from '@/lib/qr';

export function Qr({ url, className = '' }: { url: string; className?: string }) {
  const svg = useMemo(() => brandQr(url), [url]);
  return <div className={className} dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** The printed card. Its styles are in the print section of globals.css. */
export function QrCard({ name, title, url, note = 'Scan to see the menu and order' }: { name: string; title: string; url: string; note?: string }) {
  return (
    <div className="qr-card">
      <p className="qr-name">{name}</p>
      <Qr url={url} className="qr-code" />
      <p className="qr-title">{title}</p>
      <p>{note}</p>
      <p className="qr-foot">Powered by <b>TableBloom</b></p>
    </div>
  );
}
