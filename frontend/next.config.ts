import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const isDevelopment = process.env.NODE_ENV === 'development';
const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

const contentSecurityPolicy = [
  "default-src 'self'",
  // Next.js starts the page with inline scripts. Development also needs eval for fast refresh.
  `script-src 'self' 'unsafe-inline'${isDevelopment ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${api} ${api.replace(/^http/, 'ws')}`,
  // Moderators view uploaded PDF files from memory.
  'frame-src blob:',
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const config: NextConfig = {
  // The browser tests build into their own folder, so they never touch a running development server.
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  poweredByHeader: false,
  // Keeps "next dev" from writing extra files into the project.
  agentRules: false,
  experimental: { agentUpgrade: false },
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'Content-Security-Policy', value: contentSecurityPolicy },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        // Links from e-mails carry a token, so the address is never sent to another page.
        { key: 'Referrer-Policy', value: 'no-referrer' },
      ],
    },
  ],
};

/** Texts are prepared during the build, so the browser does not load a parser for them (NFR-09). */
const withTexts = createNextIntlPlugin({
  requestConfig: './src/i18n/request.ts',
  experimental: {
    messages: {
      path: './src/i18n/messages',
      locales: ['en', 'bn'],
      format: 'json',
      precompile: true,
    },
  },
});

export default withTexts(config);
