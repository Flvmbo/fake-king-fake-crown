import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import type { HtmlTagDescriptor, Plugin } from 'vite';
import { PAGES } from './src/pages';

/** The print-and-play PDFs live in assets/ too, but the built site doesn't need them. */
function dropSourcePdfs(): Plugin {
  let outDir = '';
  return {
    name: 'drop-source-pdfs',
    apply: 'build',
    configResolved: (c) => void (outDir = resolve(c.root, c.build.outDir)),
    closeBundle: () => rmSync(resolve(outDir, 'source'), { recursive: true, force: true }),
  };
}

/**
 * What search engines and link previews read. Always writes robots.txt, and rules/index.html
 * (the /rules page, with its own title and description). With SITE_URL set (the public
 * address, such as https://example.com), also adds a canonical link, og:url, og:image,
 * structured data and sitemap.xml, which all need absolute URLs.
 */
function seo(siteUrl: string | undefined): Plugin {
  let outDir = '';
  const abs = (path: string) => `${siteUrl}${path}`;
  const image = '/site/og-image.png';
  const { main, rules } = PAGES;

  return {
    name: 'seo',
    configResolved: (c) => void (outDir = resolve(c.root, c.build.outDir)),

    transformIndexHtml(): HtmlTagDescriptor[] {
      if (!siteUrl) return [];
      const data = {
        '@context': 'https://schema.org',
        '@type': 'WebApplication',
        name: 'Fake King Fake Crown',
        url: abs(main.path),
        description: main.description,
        image: abs(image),
        applicationCategory: 'GameApplication',
        operatingSystem: 'Any (runs in a web browser)',
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        isBasedOn: {
          '@type': 'Game',
          name: 'One King One Crown',
          url: 'https://www.onecrown.store',
        },
        license: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
      };
      return [
        { tag: 'link', attrs: { rel: 'canonical', href: abs(main.path) }, injectTo: 'head' },
        { tag: 'meta', attrs: { property: 'og:url', content: abs(main.path) }, injectTo: 'head' },
        { tag: 'meta', attrs: { property: 'og:image', content: abs(image) }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'twitter:image', content: abs(image) }, injectTo: 'head' },
        {
          tag: 'script',
          attrs: { type: 'application/ld+json' },
          children: JSON.stringify(data).replaceAll('<', '\\u003c'),
          injectTo: 'head',
        },
      ];
    },

    closeBundle() {
      if (!outDir) return;
      const home = readFileSync(resolve(outDir, 'index.html'), 'utf8');
      for (const text of [main.title, main.description]) {
        if (!home.includes(text)) {
          throw new Error(`index.html is out of step with src/pages.ts: missing "${text}"`);
        }
      }

      let page = home
        .replaceAll(main.title, rules.title)
        .replaceAll(main.description, rules.description);
      if (siteUrl) {
        page = page
          .replace(
            `rel="canonical" href="${abs(main.path)}"`,
            `rel="canonical" href="${abs(rules.path)}"`,
          )
          .replace(
            `property="og:url" content="${abs(main.path)}"`,
            `property="og:url" content="${abs(rules.path)}"`,
          );
      }
      mkdirSync(resolve(outDir, 'rules'), { recursive: true });
      writeFileSync(resolve(outDir, 'rules/index.html'), page);

      // Rooms are reached by ?room= links; their pages say noindex (src/main.tsx).
      let robots = 'User-agent: *\nAllow: /\n';
      if (siteUrl) {
        robots += `\nSitemap: ${abs('/sitemap.xml')}\n`;
        const urls = [main, rules].map((p) => `  <url><loc>${abs(p.path)}</loc></url>`).join('\n');
        writeFileSync(
          resolve(outDir, 'sitemap.xml'),
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
        );
      } else {
        console.warn(
          '\nSITE_URL is not set: built without canonical links, link-preview image or sitemap.\n' +
            'Set it to the public address, e.g. SITE_URL=https://example.com pnpm build\n',
        );
      }
      writeFileSync(resolve(outDir, 'robots.txt'), robots);
    },
  };
}

/** SITE_URL from the environment or a .env file, without a trailing slash. */
function siteUrlFrom(env: Record<string, string>): string | undefined {
  const raw = env.SITE_URL?.trim();
  if (!raw) return undefined;
  const url = new URL(raw);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error(`SITE_URL: ${raw}`);
  return url.origin + url.pathname.replace(/\/+$/, '');
}

// Card art and fonts are served straight from the repo's assets/ folder (CC BY-NC-SA 4.0).
export default defineConfig(({ mode }) => ({
  plugins: [react(), dropSourcePdfs(), seo(siteUrlFrom(loadEnv(mode, process.cwd(), '')))],
  publicDir: resolve(__dirname, '../../assets'),
}));
