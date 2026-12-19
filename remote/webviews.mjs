// The webviews' page, served from the PC (design, "Remote control", question 1). Upstream serves it from Microsoft's
// CDN, where every webview gets a subdomain whose name is a hash of the workbench's origin: that is how the page
// knows who frames it. A tunnel address has no subdomains, so here the page is told the one origin that may frame it,
// and the browser is told the same (frame-ancestors). On an origin of its own, a webview cannot reach the workbench.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const PRE = ['out', 'vs', 'workbench', 'contrib', 'webview', 'browser', 'pre'];
const CHECK = "if (hostname === parentOriginHash || hostname.startsWith(parentOriginHash + '.')) {";

/** The page for a workbench at this origin. Throws when upstream's page is not as expected. */
export function webviewPage(server, workbenchOrigin) {
  const html = readFileSync(join(server, ...PRE, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
  if (html.split(CHECK).length !== 2) throw new Error("The webview page's origin check has changed; see remote/webviews.mjs.");
  const page = html.replace(CHECK, () => `if (parentOrigin === ${JSON.stringify(workbenchOrigin)}) {`);
  // Its policy allows its one script by hash, which the change above changes.
  const script = /<script async type="module">([\s\S]*?)<\/script>/.exec(page);
  const hash = /'sha256-[A-Za-z0-9+/=]+'/;
  if (!script || !hash.test(page)) throw new Error("The webview page's script or policy has changed; see remote/webviews.mjs.");
  return page.replace(hash, () => `'sha256-${createHash('sha256').update(script[1]).digest('base64')}'`);
}

/** Answers a request on the webviews' origin: the page and its two helpers, nothing else. */
export function serveWebview(server, workbenchOrigin, req, res) {
  const { pathname } = new URL(req.url ?? '/', 'http://localhost');
  const headers = { 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
  if (req.method !== 'GET' && req.method !== 'HEAD') return void res.writeHead(405).end();
  if (pathname === '/index.html') {
    res.writeHead(200, { ...headers, 'content-type': 'text/html; charset=utf-8', 'content-security-policy': `frame-ancestors ${workbenchOrigin}` });
    return void res.end(webviewPage(server, workbenchOrigin));
  }
  if (pathname === '/service-worker.js' || pathname === '/fake.html') {
    res.writeHead(200, { ...headers, 'content-type': pathname.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' });
    return void res.end(readFileSync(join(server, ...PRE, pathname.slice(1))));
  }
  res.writeHead(404).end();
}
