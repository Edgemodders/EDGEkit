// The webviews' page, served from the PC (design, "Remote control", question 1). Upstream serves it from Microsoft's
// CDN, where every webview gets a subdomain whose name is a hash of the workbench's origin and the webview's own: that
// is how the page knows who frames it, and what keeps one webview out of another.
//   On this PC: the same, as <hash>.<name>.localhost, with upstream's page unchanged.
//   Through a quick tunnel: it has no subdomains, so every webview shares one origin, and the page is told the one
//   workbench that may frame it. A webview still cannot reach the workbench, but it can reach another webview.
// Either way the browser is told who may frame it (frame-ancestors).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const PRE = ['out', 'vs', 'workbench', 'contrib', 'webview', 'browser', 'pre'];
const CHECK = "if (hostname === parentOriginHash || hostname.startsWith(parentOriginHash + '.')) {";

/** Upstream's three files, read once. Throws when the page is not as expected. */
export function webviewFiles(server) {
  const read = (name) => readFileSync(join(server, ...PRE, name), 'utf8');
  const files = { page: read('index.html'), worker: read('service-worker.js'), fake: read('fake.html') };
  pageFor(files, 'https://check.invalid');
  return files;
}

/** The page for one workbench origin, on an address without subdomains. */
export function pageFor(files, workbenchOrigin) {
  const html = files.page.replace(/\r\n/g, '\n');
  if (html.split(CHECK).length !== 2) throw new Error("The webview page's origin check has changed; see remote/webviews.mjs.");
  const page = html.replace(CHECK, () => `if (parentOrigin === ${JSON.stringify(workbenchOrigin)}) {`);
  // Its policy allows its one script by hash, which the change above changes.
  const script = /<script async type="module">([\s\S]*?)<\/script>/.exec(page);
  const hash = /'sha256-[A-Za-z0-9+/=]+'/;
  if (!script || !hash.test(page)) throw new Error("The webview page's script or policy has changed; see remote/webviews.mjs.");
  return page.replace(hash, () => `'sha256-${createHash('sha256').update(script[1]).digest('base64')}'`);
}

/** Answers a request on the webviews' address: the page and its two helpers, nothing else. Anyone may ask. */
export function serveWebview(files, page, workbenchOrigin, req, res) {
  const headers = { 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
  const html = { ...headers, 'content-type': 'text/html; charset=utf-8' };
  if (req.method !== 'GET' && req.method !== 'HEAD') return void res.writeHead(405).end();
  // Compared as it came, never parsed: what a stranger sends must not be able to throw.
  switch ((req.url ?? '').split('?')[0]) {
    case '/index.html': return void res.writeHead(200, { ...html, 'content-security-policy': `frame-ancestors ${workbenchOrigin}` }).end(page);
    case '/service-worker.js': return void res.writeHead(200, { ...headers, 'content-type': 'text/javascript' }).end(files.worker);
    case '/fake.html': return void res.writeHead(200, html).end(files.fake);
    default: res.writeHead(404).end();
  }
}
