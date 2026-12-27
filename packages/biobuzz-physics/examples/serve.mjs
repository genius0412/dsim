/**
 * Serve this example on localhost under a strict CSP: `node examples/serve.mjs [port]`, then open
 * the address it prints. Ctrl+C stops it.
 */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self'; connect-src 'self'";
const root = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

/** @param {{ port?: number, csp?: string, onRequest?: (path: string) => void }} o */
export function serve({ port = 0, csp = CSP, onRequest } = {}) {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = normalize(join(root, path === '/' ? 'examples/index.html' : path));
    onRequest?.(path);
    try {
      if (!file.startsWith(root.endsWith(sep) ? root : root + sep) || !TYPES[extname(file)]) throw new Error('not served');
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)], 'content-security-policy': csp }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise((done) => server.listen(port, '127.0.0.1', () => done({ server, url: `http://127.0.0.1:${server.address().port}/examples/index.html` })));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { url } = await serve({ port: Number(process.argv[2]) || 8123 });
  console.log(url);
}
