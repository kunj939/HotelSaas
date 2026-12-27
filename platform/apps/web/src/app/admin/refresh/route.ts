import { revalidateTag } from 'next/cache';
import { apiOrigin, PRICES_TAG } from '@/lib/prices';

/** Tells the website that prices changed. The API decides whether the caller is on TableBloom's team. */
export async function POST(req: Request) {
  const me = await fetch(`${apiOrigin()}/v1/me`, { headers: { cookie: req.headers.get('cookie') ?? '' }, cache: 'no-store', signal: AbortSignal.timeout(20_000) })
    .then((r) => (r.ok ? r.json() : null), () => null) as { user: { isPlatformAdmin: boolean } } | null;
  if (!me?.user.isPlatformAdmin) return Response.json({ error: 'Not found' }, { status: 404 });
  // Visitors keep the old page until the new one is ready, so nobody sees an error.
  revalidateTag(PRICES_TAG, 'max');
  return Response.json({ ok: true });
}
