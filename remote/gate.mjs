// The gatekeeper (design, "Remote control", "R1 as built"): the only thing a browser or a tunnel talks to. A paired
// device controls the whole PC (a terminal, every file), so nothing reaches the server without a session.
//
// Two addresses, both listening on 127.0.0.1 only: the workbench's, and the webviews' (webviews.mjs; a page with no
// secret in it, served to anyone). Their names differ, 127.0.0.1 and localhost here and two host names through the
// tunnels: a browser shares cookies between the ports of one name, and the server's token is in a cookie a page can read.
//
// How a session starts:
//   1. The loader (remote/loader, on an origin of its own that keeps the device's key) asks for a challenge, signs it
//      and sends it: devices.mjs says who it is, or waits for Allow at the PC.
//   2. It gets a ticket: one use, 30 s, for this address only. It opens /-edgekit/enter#<ticket> here.
//   3. That page trades the ticket for a cookie no page can read (HttpOnly, SameSite=Strict, this host only), for 12 hours.
// On the PC itself the tray hands the browser a ticket directly.
import { createHash, randomBytes } from 'node:crypto';
import { createServer, request } from 'node:http';
import { connect } from 'node:net';
import { serveWebview } from './webviews.mjs';

const OWN = '/-edgekit/';
export const SESSION_MS = 12 * 60 * 60_000;
const TICKET_MS = 30_000;
const CHALLENGE_MS = 60_000;
const POLL_MS = 20_000;
const MAX_CHALLENGES = 200;
const MAX_BODY = 4096;
// Headers only the gate may set: the server trusts them.
const OURS = /^(x-(edgekit|forwarded|original)-.*|forwarded)$/i;

const ENTER_SCRIPT = `const t = location.hash.slice(1);
history.replaceState(null, '', location.pathname);
fetch(location.pathname, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ticket: t }) })
  .then((r) => { if (!r.ok) throw 0; location.replace('/'); })
  .catch(() => { document.body.textContent = 'This link has been used or has run out. Open Remote control again.'; });`;
const ENTER_PAGE = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>EDGEkit</title><meta name="viewport" content="width=device-width"><style>body{background:#08090d;color:#e8eaf0;font:16px system-ui;padding:2rem}</style></head><body>Opening EDGEkit...<script>${ENTER_SCRIPT}</script></body></html>`;
const ENTER_CSP = `default-src 'none'; connect-src 'self'; style-src 'unsafe-inline'; script-src 'sha256-${createHash('sha256').update(ENTER_SCRIPT).digest('base64')}'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`;

const sha = (s) => createHash('sha256').update(s).digest('hex');
const random = () => randomBytes(32).toString('base64url');
const sleep = (ms) => new Promise((f) => setTimeout(f, ms));
const listen = (handler, port) => new Promise((done, fail) => {
  const s = createServer(handler);
  s.once('error', fail);
  s.listen(port, '127.0.0.1', () => done(s));
});
const cookies = (req) => (req.headers.cookie ?? '').split(/;\s*/).filter(Boolean);

/**
 * Starts the gate. server: the server's folder; serverPort, serverToken: the running one; devices: devices.mjs;
 * loaderOrigin: the only site that may ask for a challenge; refusePause: for tests.
 */
export async function startGate({ server, serverPort, serverToken, devices, loaderOrigin, onChange = () => {}, log = () => {}, port = 0, webviewPort = 0, refusePause = 1000 }) {
  let tunnel = null; // { workbench, webviews }: https origins
  let local = null;
  const challenges = new Map(); // value -> expires
  const tickets = new Map(); // sha -> { origin, device, expires }
  const sessions = new Map(); // sha -> { origin, device, expires, sockets }
  const waits = new Map(); // id -> a pairing whose device asks what the player decided

  // Which of our two addresses a request names, or null: another name (DNS rebinding) gets nothing.
  const placeOf = (req, which) => {
    const host = (req.headers.host ?? '').toLowerCase();
    if (local && `http://${host}` === local[which]) return local;
    if (tunnel && `https://${host}` === tunnel[which]) return tunnel;
    return null;
  };
  const cookieName = (place) => (place === local ? 'edgekit' : '__Host-edgekit');
  const sessionOf = (req, place) => {
    const name = `${cookieName(place)}=`;
    for (const c of cookies(req)) {
      const s = c.startsWith(name) && sessions.get(sha(c.slice(name.length)));
      if (s && s.origin === place.workbench && Date.now() < s.expires) return s;
    }
    return null;
  };
  const sweep = () => {
    const now = Date.now();
    for (const [k, t] of challenges) if (now > t) challenges.delete(k);
    for (const [k, t] of tickets) if (now > t.expires) tickets.delete(k);
    for (const [k, s] of sessions) if (now > s.expires) end(k);
  };
  const end = (k) => {
    const s = sessions.get(k);
    sessions.delete(k);
    for (const sock of s?.sockets ?? []) sock.destroy();
  };
  const timer = setInterval(sweep, 30_000);
  timer.unref();

  const ticketFor = (origin, device) => {
    const ticket = random();
    tickets.set(sha(ticket), { origin, device, expires: Date.now() + TICKET_MS });
    return ticket;
  };

  const plain = (res, code, text, headers = {}) => { res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...headers }); res.end(text); };
  const nothing = (res) => plain(res, 404, 'Not found.');
  async function bodyOf(req) {
    if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) return null;
    let size = 0;
    const parts = [];
    for await (const c of req) { size += c.length; if (size > MAX_BODY) return null; parts.push(c); }
    try { const v = JSON.parse(Buffer.concat(parts).toString('utf8')); return v && typeof v === 'object' ? v : null; } catch { return null; }
  }

  // What the loader may ask, from its origin only, through the tunnel only.
  async function loaderCall(req, res, path) {
    const cors = { 'access-control-allow-origin': loaderOrigin, vary: 'Origin' };
    if (req.method === 'OPTIONS') { res.writeHead(204, { ...cors, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '600' }); return void res.end(); }
    const answer = (v) => { res.writeHead(200, { ...cors, 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(v)); };
    const refuse = async () => { await sleep(refusePause); answer({ t: 'refused' }); };
    if (req.method !== 'POST') return nothing(res);
    const msg = await bodyOf(req);
    if (!msg) return refuse();
    if (path === 'challenge') {
      sweep();
      if (challenges.size >= MAX_CHALLENGES) return refuse();
      const challenge = random();
      challenges.set(challenge, Date.now() + CHALLENGE_MS);
      return answer({ t: 'challenge', challenge });
    }
    if (path === 'hello') {
      const good = typeof msg.challenge === 'string' && Date.now() < (challenges.get(msg.challenge) ?? 0);
      challenges.delete(msg.challenge); // used once, whatever comes of it
      const origin = tunnel?.workbench;
      const who = good && origin ? devices.hello(msg, { origin, challenge: msg.challenge, ua: req.headers['user-agent'] }) : null;
      if (who?.device) return answer({ t: 'in', ticket: ticketFor(origin, who.device) });
      if (who?.pending) {
        const { id, code, decided } = who.pending;
        waits.set(id, who.pending);
        // Decided while nobody asked: the answer is kept a minute, not for ever.
        void decided.then(() => setTimeout(() => waits.delete(id), 60_000).unref());
        return answer({ t: 'code', code, wait: id });
      }
      return refuse();
    }
    // The device that waits for Allow asks again and again; only it knows its id.
    const waiting = typeof msg.wait === 'string' ? waits.get(msg.wait) : null;
    if (!waiting) return refuse();
    const device = await Promise.race([waiting.decided, sleep(POLL_MS).then(() => 'waiting')]);
    if (device === 'waiting') return answer({ t: 'waiting' });
    waits.delete(waiting.id);
    // Still paired: the player may have allowed it and then removed it before it asked again.
    return device && tunnel && devices.saved.includes(device) ? answer({ t: 'in', ticket: ticketFor(tunnel.workbench, device) }) : refuse();
  }

  async function enter(req, res, place) {
    if (req.method === 'GET') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': ENTER_CSP, 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' }); return void res.end(ENTER_PAGE); }
    if (req.method !== 'POST' || req.headers.origin !== place.workbench) return nothing(res);
    const msg = await bodyOf(req);
    const k = typeof msg?.ticket === 'string' ? sha(msg.ticket) : '';
    const ticket = tickets.get(k);
    tickets.delete(k);
    if (!ticket || Date.now() > ticket.expires || ticket.origin !== place.workbench) { await sleep(refusePause); return nothing(res); }
    const value = random();
    sessions.set(sha(value), { origin: place.workbench, device: ticket.device, expires: Date.now() + SESSION_MS, since: Date.now(), sockets: new Set() });
    log(`${ticket.device.name} connected`);
    onChange();
    plain(res, 200, 'ok', { 'set-cookie': `${cookieName(place)}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_MS / 1000}${place === local ? '' : '; Secure'}` });
  }

  // The server's own token goes in here, whatever the browser sent; our session and our headers never go on.
  const headersFor = (req, place) => {
    const own = [`${cookieName(local)}=`, `${cookieName(tunnel)}=`, 'vscode-tkn='];
    const kept = cookies(req).filter((c) => !own.some((o) => c.startsWith(o)));
    return {
      ...Object.fromEntries(Object.entries(req.headers).filter(([h]) => !OURS.test(h) && !h.startsWith('cf-') && h !== 'cookie')),
      cookie: [...kept, `vscode-tkn=${serverToken}`].join('; '),
      'x-edgekit-webview-origin': place.webviews,
    };
  };

  const front = await listen(async (req, res) => {
    try {
      const place = placeOf(req, 'workbench');
      if (!place) return plain(res, 403, '');
      const path = (req.url ?? '/').split('?')[0];
      if (path === `${OWN}enter`) return await enter(req, res, place);
      if (path.startsWith(OWN)) {
        const call = path.slice(OWN.length);
        return place === tunnel && req.headers.origin === loaderOrigin && ['challenge', 'hello', 'wait'].includes(call) ? await loaderCall(req, res, call) : nothing(res);
      }
      const session = sessionOf(req, place);
      if (!session) return nothing(res);
      // Another site cannot send the cookie (SameSite=Strict); one more lock on what changes something.
      if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers.origin !== place.workbench) return nothing(res);
      const up = request({ host: '127.0.0.1', port: serverPort, method: req.method, path: req.url, headers: headersFor(req, place) }, (r) => {
        const headers = { ...r.headers, 'x-frame-options': 'SAMEORIGIN', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
        if (headers['set-cookie'] && place !== local) headers['set-cookie'] = headers['set-cookie'].map((c) => `${c}; Secure`);
        // Kept by the browser alone, never by a cache on the way.
        if (/\bpublic\b/.test(headers['cache-control'] ?? '')) headers['cache-control'] = headers['cache-control'].replace(/\bpublic\b/, 'private');
        res.writeHead(r.statusCode ?? 502, headers);
        r.pipe(res);
      });
      up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
      res.on('close', () => up.destroy());
      req.pipe(up);
    } catch (err) {
      log(`Gate: ${err.message}`);
      if (!res.headersSent) nothing(res); else res.end();
    }
  }, port);

  front.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const place = placeOf(req, 'workbench');
    const session = place && req.headers.origin === place.workbench ? sessionOf(req, place) : null;
    if (!session) return void socket.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
    session.sockets.add(socket);
    const up = connect(serverPort, '127.0.0.1', () => {
      const lines = Object.entries(headersFor(req, place)).flatMap(([k, v]) => [].concat(v).map((x) => `${k}: ${x}`));
      up.write(`${req.method} ${req.url} HTTP/1.1\r\n${lines.join('\r\n')}\r\n\r\n`);
      up.write(head);
      socket.pipe(up).pipe(socket);
    });
    up.on('error', () => socket.destroy());
    up.on('close', () => socket.destroy());
    socket.on('close', () => { up.destroy(); session.sockets.delete(socket); onChange(); });
    onChange();
  });

  const webviews = await listen((req, res) => {
    const place = placeOf(req, 'webviews');
    if (!place) return plain(res, 403, '');
    serveWebview(server, place.workbench, req, res);
  }, webviewPort);
  local = { workbench: `http://127.0.0.1:${front.address().port}`, webviews: `http://localhost:${webviews.address().port}` };

  const endWhere = (test) => { for (const [k, s] of sessions) if (test(s)) end(k); for (const [k, t] of tickets) if (test(t)) tickets.delete(k); onChange(); };
  return {
    local,
    ports: { workbench: front.address().port, webviews: webviews.address().port },
    /** The tunnels' addresses, or null. Sessions of an address that has gone end with it. */
    setTunnel(next) { const old = tunnel?.workbench; tunnel = next; if (old && old !== next?.workbench) endWhere((s) => s.origin === old); },
    /** A link for this PC's own browser: one use, 30 s. */
    localLink() { return `${local.workbench}${OWN}enter#${ticketFor(local.workbench, { id: 'local', name: 'This PC' })}`; },
    /** Ends a device's sessions and closes its connections now. */
    disconnect(id) { endWhere((s) => s.device.id === id); },
    /** Who is connected: the devices with a live connection. */
    connected() { return [...new Map([...sessions.values()].filter((s) => s.sockets.size).map((s) => [s.device.id, { id: s.device.id, name: s.device.name, since: s.since }])).values()]; },
    stop() { clearInterval(timer); endWhere(() => true); for (const s of [front, webviews]) { s.close(); s.closeAllConnections(); } },
  };
}
