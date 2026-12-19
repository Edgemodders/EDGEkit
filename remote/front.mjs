// What a browser talks to: the workbench's address, passed on to the server, and the webviews' own address
// (webviews.mjs). Both listen on 127.0.0.1 only, and have different names, 127.0.0.1 and localhost: a browser shares
// cookies between the ports of one name, and the server's key is in a cookie a page can read, so under one name an
// extension's page could have taken it (found in R0's test, 2026-12-19). Two tunnel addresses have two names too.
// The gatekeeper and the tunnel (R1) come in front of this.
import { createServer, request } from 'node:http';
import { connect } from 'node:net';
import { serveWebview } from './webviews.mjs';

const listen = (handler, port) => new Promise((done, fail) => {
  const s = createServer(handler);
  s.once('error', fail);
  s.listen(port, '127.0.0.1', () => done(s));
});

// Headers only this front may set: the server trusts them.
const OURS = /^x-(edgekit|forwarded|original)-/i;

/** Starts both. server: the server's folder; serverPort: where it listens; the ports: 0 for any. */
export async function startFront({ server, serverPort, port = 0, webviewPort = 0 }) {
  let workbenchOrigin = '';
  let webviewOrigin = '';
  const named = (req, origin) => `http://${req.headers.host}` === origin; // a page of another name (DNS rebinding) gets nothing
  const headersFor = (req) => ({
    ...Object.fromEntries(Object.entries(req.headers).filter(([k]) => !OURS.test(k))),
    'x-edgekit-webview-origin': webviewOrigin,
  });

  const front = await listen((req, res) => {
    if (!named(req, workbenchOrigin)) return void res.writeHead(403).end();
    const up = request({ host: '127.0.0.1', port: serverPort, method: req.method, path: req.url, headers: headersFor(req) }, (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers);
      r.pipe(res);
    });
    up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
    res.on('close', () => up.destroy());
    req.pipe(up);
  }, port);
  front.on('upgrade', (req, socket, head) => {
    // A browser names the page that opens a WebSocket: only the workbench may.
    if (!named(req, workbenchOrigin) || req.headers.origin !== workbenchOrigin) return void socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    const up = connect(serverPort, '127.0.0.1', () => {
      const lines = Object.entries(headersFor(req)).flatMap(([k, v]) => [].concat(v).map((x) => `${k}: ${x}`));
      up.write(`${req.method} ${req.url} HTTP/1.1\r\n${lines.join('\r\n')}\r\n\r\n`);
      up.write(head);
      socket.pipe(up).pipe(socket);
    });
    for (const [a, b] of [[socket, up], [up, socket]]) { a.on('error', () => b.destroy()); a.on('close', () => b.destroy()); }
  });
  workbenchOrigin = `http://127.0.0.1:${front.address().port}`;

  const webviews = await listen((req, res) => {
    if (!named(req, webviewOrigin)) return void res.writeHead(403).end();
    serveWebview(server, workbenchOrigin, req, res);
  }, webviewPort);
  webviewOrigin = `http://localhost:${webviews.address().port}`;

  return { workbenchOrigin, webviewOrigin, stop: () => { for (const s of [front, webviews]) { s.close(); s.closeAllConnections(); } } };
}
