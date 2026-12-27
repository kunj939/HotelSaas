import { type CSSProperties, useMemo } from 'react';
import { brandColors, type Design } from '@tablebloom/shared';
import { brandQr } from '@/lib/qr';

export function Qr({ url, className = '' }: { url: string; className?: string }) {
  const svg = useMemo(() => brandQr(url), [url]);
  return <div className={className} dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** The printed card. Its styles are in the print section of globals.css. */
export function QrCard({ name, title, url, note = 'Scan to see the menu and order', design }: { name: string; title: string; url: string; note?: string; design?: Design | null }) {
  const c = design && brandColors(design.color);
  return (
    <div className="qr-card" style={c ? ({ '--card': c.fill, '--card-ink': c.on } as CSSProperties) : undefined}>
      <p className="qr-name">{design?.logo && <img src={`/v1/public/media/${design.logo}`} alt="" className="qr-logo" />}{name}</p>
      <Qr url={url} className="qr-code" />
      <p className="qr-title">{title}</p>
      <p>{note}</p>
      <p className="qr-foot">Powered by <b>TableBloom</b></p>
    </div>
  );
}
