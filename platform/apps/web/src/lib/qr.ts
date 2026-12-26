import QRCode from 'qrcode';

const QUIET = 4; // blank modules around the code, as the QR standard asks
const INK = '#171717', BRAND = '#cb3a0c';

/** A QR code in the TableBloom style, as SVG. Level H repairs up to 30% damage, which leaves room for the mark in the middle. */
export function brandQr(text: string): string {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: 'H' });
  const n = modules.size, full = n + QUIET * 2;
  let hole = Math.round(n * 0.22); if (hole % 2 === 0) hole++; // odd, like n, so it sits exactly in the centre
  const from = (n - hole) / 2, to = from + hole;
  const eye = (x: number, y: number) => (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
  const dark = (x: number, y: number) => x >= 0 && y >= 0 && x < n && y < n && !eye(x, y) && !(x >= from && x < to && y >= from && y < to) && !!modules.get(y, x);

  // Neighbouring modules join up; only corners with nothing beside them are rounded.
  let path = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!dark(x, y)) continue;
    const up = dark(x, y - 1), right = dark(x + 1, y), down = dark(x, y + 1), left = dark(x - 1, y);
    const r = (a: boolean, b: boolean) => (a || b ? 0 : 0.45);
    const tl = r(up, left), tr = r(up, right), br = r(down, right), bl = r(down, left);
    path += `M${x + tl} ${y}H${x + 1 - tr}${tr ? `a${tr} ${tr} 0 0 1 ${tr} ${tr}` : ''}V${y + 1 - br}${br ? `a${br} ${br} 0 0 1 ${-br} ${br}` : ''}H${x + bl}${bl ? `a${bl} ${bl} 0 0 1 ${-bl} ${-bl}` : ''}V${y + tl}${tl ? `a${tl} ${tl} 0 0 1 ${tl} ${-tl}` : ''}z`;
  }
  const eyes = [[0, 0], [n - 7, 0], [0, n - 7]].map(([x, y]) =>
    `<rect x="${x! + 0.5}" y="${y! + 0.5}" width="6" height="6" rx="1.6" fill="none" stroke="${BRAND}"/><rect x="${x! + 2}" y="${y! + 2}" width="3" height="3" rx=".8" fill="${BRAND}"/>`).join('');
  // The same drawing as LogoMark, scaled into the gap with a little white around it.
  const mark = `<g transform="translate(${from + 0.5} ${from + 0.5}) scale(${(hole - 1) / 32})"><rect width="32" height="32" rx="7" fill="#e94b20"/><path d="M7 10h18v4.5h-6.6V25h-4.8V14.5H7z" fill="#fff"/><path d="M18.4 25c0-4.4 2.4-7 6.6-7 0 4.4-2.4 7-6.6 7z" fill="#ffd2c2"/></g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-QUIET} ${-QUIET} ${full} ${full}"><rect x="${-QUIET}" y="${-QUIET}" width="${full}" height="${full}" fill="#fff"/><path d="${path}" fill="${INK}"/>${eyes}${mark}</svg>`;
}
