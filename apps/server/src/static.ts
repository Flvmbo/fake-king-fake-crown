// Serves the built client (apps/client/dist) from the game server, so one process and one
// origin is the whole deployment. Hashed files under /assets are cached for good; everything
// else is revalidated. Unknown paths without a file extension get index.html.

import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

/**
 * CANONICAL_HOST (such as example.com): pages asked for at www.<that host> or at the Fly
 * address (*.fly.dev) are sent there with a permanent redirect, so search engines see one site.
 * Other hosts, such as the internal address health checks use, are served as they are.
 */
function redirectTarget(req: IncomingMessage, canonical: string | undefined): string | null {
  if (!canonical) return null;
  const host = (req.headers.host ?? '').toLowerCase().replace(/:\d+$/, '');
  if (host === canonical || (host !== `www.${canonical}` && !host.endsWith('.fly.dev'))) {
    return null;
  }
  return `https://${canonical}${req.url ?? '/'}`;
}

/** Returns a request handler, which answers and returns true, or returns false to pass. */
export function staticFiles(
  dir: string,
  canonicalHost = process.env.CANONICAL_HOST?.trim().toLowerCase(),
) {
  const root = resolve(dir);

  return async (req: IncomingMessage, res: ServerResponse): Promise<boolean> => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;
    const redirect = redirectTarget(req, canonicalHost);
    if (redirect) {
      res.writeHead(301, { location: redirect, 'cache-control': 'public, max-age=3600' });
      res.end();
      return true;
    }
    let path: string;
    let url: URL;
    try {
      url = new URL(req.url ?? '/', 'http://x');
      path = decodeURIComponent(url.pathname);
    } catch {
      return false;
    }
    let file = resolve(join(root, normalize(path)));
    if (file !== root && !file.startsWith(root + sep)) return false;

    let info = await stat(file).catch(() => null);
    if (info?.isDirectory()) {
      file = join(file, 'index.html');
      info = await stat(file).catch(() => null);
    }
    if (!info?.isFile()) {
      // A client-side route (e.g. /?room=ABCDE is fine already, but /join/ABCDE would not be).
      if (extname(path)) return false;
      file = join(root, 'index.html');
      info = await stat(file).catch(() => null);
      if (!info?.isFile()) return false;
    }

    const immutable = path.startsWith('/assets/');
    const headers: Record<string, string | number> = {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'content-length': info.size,
      'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
      'x-content-type-options': 'nosniff',
    };
    // Room links (/?room=ABCDE) stay out of search results.
    if (url.searchParams.has('room')) headers['x-robots-tag'] = 'noindex';
    res.writeHead(200, headers);
    if (req.method === 'HEAD') res.end();
    else createReadStream(file).pipe(res);
    return true;
  };
}
