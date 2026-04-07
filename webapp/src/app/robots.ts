import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/api/',
        '/auth/',
        '/reader/',
        '/library/',
        '/settings/',
        '/vocabulary/',
        '/reset-password/',
      ],
    },
    sitemap: 'https://www.readlinea.com/sitemap.xml',
    host: 'https://www.readlinea.com',
  };
}
