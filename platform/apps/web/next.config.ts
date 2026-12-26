import type { NextConfig } from 'next';

const api = (process.env.API_ORIGIN ?? (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:4000')).replace(/\/$/, '');

const config: NextConfig = {
  poweredByHeader: false,
  images: { formats: ['image/avif', 'image/webp'] },
  transpilePackages: ['@tablebloom/shared'],
  async rewrites() {
    return {
      beforeFiles: [
        // Same-origin API calls, so the sign-in cookie is first-party.
        ...(api ? [{ source: '/v1/:path*', destination: `${api}/v1/:path*` }] : []),
      ],
      afterFiles: [],
      fallback: [],
    };
  },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
      ],
    }];
  },
};
export default config;
