'use client';
import { brandColors, type Design } from '@tablebloom/shared';
import { brandQr } from './qr';

const load = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('The card could not be made. Try again.')); i.src = src; });

/** One table card as a picture for a print shop: A6 at 300 dots per inch. */
export async function downloadCard({ name, title, url, design }: { name: string; title: string; url: string; design: Design | null }) {
  const W = 1240, H = 1748, c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = W; c.height = H;
  const { fill, on } = brandColors(design?.color ?? '#cb3a0c'), family = getComputedStyle(document.querySelector('h1') ?? document.body).fontFamily;
  await document.fonts.ready;
  const qr = await load('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(brandQr(url).replace('<svg ', '<svg width="1000" height="1000" ')));
  const logo = design?.logo ? await load(`/v1/public/media/${design.logo}`) : null;
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = fill; g.fillRect(0, 0, W, 380); g.textAlign = 'center'; g.textBaseline = 'middle';
  // Long names get smaller instead of running off the card.
  const write = (text: string, y: number, size: number, color: string, weight = 800) => { do g.font = `${weight} ${size}px ${family}`; while (g.measureText(text).width > W - 140 && --size > 24); g.fillStyle = color; g.fillText(text, W / 2, y); };
  if (logo) {
    const k = Math.min(190 / logo.height, 620 / logo.width), w = logo.width * k, h = logo.height * k;
    g.fillStyle = '#fff'; g.beginPath(); g.roundRect((W - w) / 2 - 24, 36, w + 48, h + 28, 24); g.fill(); g.drawImage(logo, (W - w) / 2, 50, w, h);
    write(name, 320, 76, on);
  } else write(name, 190, 118, on);
  g.drawImage(qr, 120, 400, 1000, 1000);
  write(title, 1470, 124, '#171717'); write('Scan to see the menu and order', 1585, 50, '#171717', 500); write('Powered by TableBloom', 1685, 34, '#616161', 500);
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'));
  if (!blob) throw new Error('The card could not be made. Try again.');
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${name} ${title}.png`.replace(/[\\/:*?"<>|]/g, '-'); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
