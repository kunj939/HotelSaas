import type { MetadataRoute } from 'next';
import { PRODUCTS, SITE_URL, SOLUTIONS } from '@/lib/site';

export default function sitemap(): MetadataRoute.Sitemap {
  return ['', '/pricing', '/buy', '/demo', '/sandbox', '/help', '/privacy', '/terms', ...PRODUCTS.map((p) => `/products/${p.slug}`), ...SOLUTIONS.map((s) => `/solutions/${s.slug}`)]
    .map((p) => ({ url: SITE_URL + p }));
}
