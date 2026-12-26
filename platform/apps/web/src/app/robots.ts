import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

export default function robots(): MetadataRoute.Robots {
  // Vercel preview deployments must not compete with the real site in search results.
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') return { rules: { userAgent: '*', disallow: '/' } };
  return { rules: { userAgent: '*', allow: '/', disallow: ['/v1/', '/login', '/app', '/admin', '/t/', '/f/', '/order/'] }, sitemap: `${SITE_URL}/sitemap.xml` };
}
