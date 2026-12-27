'use client';
import { RequestError } from './client';

export const MAX_FILE = 4 * 1024 * 1024;

/** Sends one file as it is. The server decides what it really contains. */
export async function upload<T>(path: string, file: Blob): Promise<T> {
  if (file.size > MAX_FILE) throw new Error('This file is larger than 4 MB. Split it, or save it in a smaller size.');
  let res: Response;
  try { res = await fetch(path, { method: 'POST', headers: { 'content-type': file.type || 'text/csv' }, body: file, signal: AbortSignal.timeout(120_000) }); } catch { throw new RequestError('The upload was interrupted. Check your connection and try again.', 0); }
  const data = await res.json().catch(() => null);
  if (!res.ok || data === null) throw new RequestError(data?.error ?? 'The file could not be uploaded. Please try again.', res.status, data?.fields);
  return data as T;
}

const canvasBlob = (c: HTMLCanvasElement, type: string, quality: number) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('This picture could not be prepared.'))), type, quality));
/** Makes a photo small enough to send. Drawing it again also leaves out the place and time a phone stores inside photos. */
export async function shrink(file: File, longest: number, seeThrough = false): Promise<Blob> {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error(`${file.name} could not be opened. Save it as a JPG or PNG and try again.`); });
  try {
    for (let size = longest; ; size = Math.round(size * 0.75)) {
      const k = Math.min(1, size / Math.max(image.width, image.height)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(image.width * k)); c.height = Math.max(1, Math.round(image.height * k));
      const g = c.getContext('2d')!;
      if (!seeThrough) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
      g.imageSmoothingQuality = 'high'; g.drawImage(image, 0, 0, c.width, c.height);
      const out = await canvasBlob(c, seeThrough ? 'image/png' : 'image/jpeg', 0.85);
      if (out.size <= 3_500_000 || size < 300) return out;
    }
  } finally { image.close(); }
}
export const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
export const isCsv = (f: File) => /\.csv$/i.test(f.name) || f.type === 'text/csv';
/** A menu page needs more detail than a dish photo, or small prices become unreadable. */
export const menuFile = async (f: File): Promise<Blob> => (isPdf(f) ? new Blob([f], { type: 'application/pdf' }) : isCsv(f) ? new Blob([f], { type: 'text/csv' }) : shrink(f, 2400));
