import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import nimbus, { defineConfig as defineNimbusConfig } from '@cloudflare/nimbus-docs';
import { tableScroll } from '@cloudflare/nimbus-docs/markdown';

const nimbusConfig = defineNimbusConfig({
  site: process.env.PUBLIC_SITE_URL || 'http://localhost:1235',
  title: 'ZgłosTO Docs',
  description: 'Interaktywna dokumentacja techniczna i operacyjna ZgłosTO.',
  locale: 'pl',
  github: null,
  socialImageAlt: 'Podgląd dokumentacji ZgłosTO',
  // Docs live under /docs on the app's domain; the frontend owns /.well-known.
  agents: { discovery: false },
});

export default defineConfig({
  output: 'static',
  base: '/docs/',
  vite: {
    // Nimbus reads the compiler AST during prerendering. TS7 lacks the legacy API.
    resolve: { alias: [{ find: /^typescript$/, replacement: 'typescript-astro' }] },
    plugins: [tailwindcss()],
  },
  prefetch: {
    prefetchAll: true,
    defaultStrategy: 'hover',
  },
  integrations: [
    nimbus(nimbusConfig, {
      rules: {
        'nimbus/frontmatter-shape': 'error',
        'nimbus/internal-link': 'error',
      },
      markdown: {
        hastPlugins: [tableScroll()],
      },
    }),
  ],
});
