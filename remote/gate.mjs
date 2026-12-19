// The gatekeeper (design, "Remote control", "R1 as built"): the only thing a browser or a tunnel talks to. A paired
// device controls the whole PC (a terminal, every file), so nothing reaches the server without a session, and nothing
// a stranger sends may throw, fill a list or be parsed more than it must.
//
// Two addresses: the workbench's, and the webviews' (webviews.mjs; a page with no secret in it, served to anyone).
// Through the tunnels they are two host names. On this PC they are two random names under .localhost, new at each
// start: a browser shares cookies between the ports of one name, so on 127.0.0.1 any other program with a port there
// could be sent the session. Both loopback addresses are taken, as a browser may use either for .localhost, and
// another program on the one we left free would be us.
//
// How a session starts:
//   1. The loader (remote/loader, on an origin of its own that keeps the device's key) asks for a challenge, signs it
//      and sends it: devices.mjs says who it is, or waits for Allow at the PC.
//   2. It gets a ticket: one use, 30 s, for this address only. It opens /-edgekit/enter#<ticket> here.
//   3. That page trades the ticket for a cookie no page can read (HttpOnly, SameSite=Strict, this host only), for 12 hours.
// On the PC itself the tray hands the browser a ticket directly.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, request } from 'node:http';
import { connect } from 'node:net';
import { pipeline } from 'node:stream';
import { pageFor, serveWebview, webviewFiles } from './webviews.mjs';

const OWN = '/-edgekit/';
export const SESSION_MS = 12 * 60 * 60_000;
const TICKET_MS = 30_000;
const CHALLENGE_MS = 60_000;
const POLL_MS = 20_000;
const MAX_BODY = 4096;
const BODY_MS = 5000;
// A stranger cannot hold a request open for long: a tunnel carries a limited number at once.
const TIMES = { headersTimeout: 5000, requestTimeout: 30_000, connectionsCheckingInterval: 2000 };
// Headers only the gate may set, as the server trusts them, and those that are between two neighbours only.
const OURS = /^(x-(edgekit|forwarded|original)-.*|forwarded|cf-.*|cookie)$/i;
const HOP = /^(connection|keep-alive|proxy-.*|te|trailer|upgrade)$/i;

const ENTER_SCRIPT = `const t = location.hash.slice(1);
history.replaceState(null, '', location.pathname);
fetch(location.pathname, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ticket: t }) })
  .then((r) => { if (!r.ok) throw 0; location.replace('/'); })
  .catch(() => { document.body.textContent = 'This link has been used or has run out. Open Remote control again.'; });`;
const ENTER_PAGE = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>EDGEkit</title><meta name="viewport" content="width=device-width"><style>body{background:#08090d;color:#e8eaf0;font:16px system-ui;padding:2rem}</style></head><body>Opening EDGEkit...<script>${ENTER_SCRIPT}</script></body></html>`;
const ENTER_CSP = `default-src 'none'; connect-src 'self'; style-src 'unsafe-inline'; script-src 'sha256-${createHash('sha256').update(ENTER_SCRIPT).digest('base64')}'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`;
// On every page: not framed by another site, and no window handle for the site that opened it, which could send
// messages into the extensions' pages.
const GUARD = { 'x-frame-options': 'SAMEORIGIN', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cross-origin-opener-policy': 'same-origin' };

const sha = (s) => createHash('sha256').update(s).digest('hex');
const random = () => randomBytes(32).toString('base64url');
const sleep = (ms) => new Promise((f) => setTimeout(f, ms));
const cookies = (req) => (req.headers.cookie ?? '').split(/;\s*/).filter(Boolean);
const localName = () => `e${randomBytes(12).toString('hex')}.localhost`;
// A path on a network share makes Windows sign in to that server, so no link may carry one: not as a file (path), a
// folder, a workspace, or inside the payload, where the editor decodes the addresses once more. A folder on a share can
// still be opened from inside the editor.
const isShare = (v) => /\\|^\/\/|:\/\/[^/"]*\/\//.test(v);
const toShare = (url) => [...new URLSearchParams(url.split('?').slice(1).join('?')).values()].some((v) => {
  for (let i = 0; i < 4; i++) {
    if (isShare(v)) return true;
    let next;
    try { next = decodeURIComponent(v); } catch { return false; }
    if (next === v) return false;
    v = next;
  }
  return true; // encoded again and again: nothing of ours
});

/** Listens on 127.0.0.1 and ::1, the same port. Fails when another program has either. */
async function listen(handler, upgrade, port) {
  const open = (host, p) => new Promise((done, fail) => {
    const s = createServer(TIMES, handler);
    if (upgrade) s.on('upgrade', upgrade);
    s.once('error', fail);
    s.listen({ host, port: p, ipv6Only: host === '::1' }, () => done(s));
  });
  for (let left = port ? 1 : 10; ; left--) {
    const four = await open('127.0.0.1', port);
    const { port: got } = four.address();
    try {
      return { port: got, servers: [four, await open('::1', got)] };
    } catch (err) {
      if (err.code === 'EADDRNOTAVAIL' || err.code === 'EAFNOSUPPORT') return { port: got, servers: [four] }; // no IPv6 here
      four.close();
      if (left <= 1) throw new Error(`Another program uses the address Remote control needs (${err.code}).`);
    }
  }
}

/**
 * Starts the gate. server: the server's folder; serverPort, serverToken: the running one; devices: devices.mjs;
 * loaderOrigin: the only site that may ask for a challenge; onEnter: a device has signed in; refusePause: for tests.
 */
export async function startGate({ server, serverPort, serverToken, devices, loaderOrigin, onChange = () => {}, onEnter = () => {}, log = () => {}, port = 0, webviewPort = 0, refusePause = 1000 }) {
  const files = webviewFiles(server);
  let tunnel = null; // { workbench, webviews, page }: https origins, and the webviews' page for them
  let local = null;
  const secret = randomBytes(32);
  const used = new Map(); // a challenge that let someone in or made them wait -> when it runs out
  const tickets = new Map(); // sha -> { origin, device, expires }
  const sessions = new Map(); // sha -> { origin, device, expires, since, sockets, answers }
  const waits = new Map(); // id -> a pairing whose device asks what the player decided

  // Which of our two addresses a request names, or null: another name (DNS rebinding) gets nothing.
  const placeOf = (req, which) => {
    const host = (req.headers.host ?? '').toLowerCase();
    if (tunnel && `https://${host}` === tunnel[which]) return tunnel;
    const [before, after] = local[which].split('{{uuid}}'); // each webview on this PC has a name of its own
    if (after === undefined ? `http://${host}` === before : host.endsWith(after)) return local;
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
  const end = (k) => {
    const s = sessions.get(k);
    sessions.delete(k);
    for (const open of [...(s?.sockets ?? []), ...(s?.answers ?? [])]) open.destroy();
  };
  const sweep = () => {
    const now = Date.now();
    for (const [k, t] of used) if (now > t) used.delete(k);
    for (const [k, t] of tickets) if (now > t.expires) tickets.delete(k);
    let ended = false;
    for (const [k, s] of sessions) if (now > s.expires) { end(k); ended = true; }
    if (ended) onChange();
  };
  const timer = setInterval(sweep, 30_000);
  timer.unref();

  // A challenge carries its own proof that we made it, so strangers who ask for thousands fill nothing.
  const mac = (s) => createHmac('sha256', secret).update(s).digest();
  const newChallenge = () => { const body = `${random()}.${Date.now() + CHALLENGE_MS}`; return `${body}.${mac(body).toString('base64url')}`; };
  const challengeOk = (c) => {
    const m = /^([A-Za-z0-9_-]{43}\.(\d{13}))\.([A-Za-z0-9_-]{43})$/.exec(typeof c === 'string' ? c : '');
    return !!m && timingSafeEqual(Buffer.from(m[3], 'base64url'), mac(m[1])) && Date.now() < Number(m[2]) && !used.has(m[1]);
  };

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
    const late = setTimeout(() => req.destroy(), BODY_MS);
    try { for await (const c of req) { size += c.length; if (size > MAX_BODY) return null; parts.push(c); } } catch { return null; } finally { clearTimeout(late); }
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
    if (path === 'challenge') return answer({ t: 'challenge', challenge: newChallenge() });
    if (path === 'hello') {
      const origin = tunnel?.workbench;
      const who = origin && challengeOk(msg.challenge) ? devices.hello(msg, { origin, challenge: msg.challenge, ua: req.headers['user-agent'] }) : null;
      if (!who) return refuse();
      used.set(msg.challenge.slice(0, msg.challenge.lastIndexOf('.')), Date.now() + CHALLENGE_MS); // it worked once
      if (who.device) return answer({ t: 'in', ticket: ticketFor(origin, who.device) });
      const { id, code, decided } = who.pending;
      waits.set(id, who.pending);
      // Decided while nobody asked: the answer is kept a minute, not for ever.
      void decided.then(() => setTimeout(() => waits.delete(id), 60_000).unref());
      return answer({ t: 'code', code, wait: id });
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
    if (req.method === 'GET') { res.writeHead(200, { ...GUARD, 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': ENTER_CSP }); return void res.end(ENTER_PAGE); }
    if (req.method !== 'POST' || req.headers.origin !== place.workbench) return nothing(res);
    const msg = await bodyOf(req);
    const k = typeof msg?.ticket === 'string' ? sha(msg.ticket) : '';
    const ticket = tickets.get(k);
    tickets.delete(k);
    if (!ticket || Date.now() > ticket.expires || ticket.origin !== place.workbench) { await sleep(refusePause); return nothing(res); }
    const value = random();
    sessions.set(sha(value), { origin: place.workbench, device: ticket.device, expires: Date.now() + SESSION_MS, since: Date.now(), sockets: new Set(), answers: new Set() });
    onEnter(ticket.device);
    onChange();
    plain(res, 200, 'ok', { 'set-cookie': `${cookieName(place)}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_MS / 1000}${place === local ? '' : '; Secure'}` });
  }

  // The server's own token goes in here, whatever the browser sent; our session and our headers never go on.
  const headersFor = (req, place, upgrade) => {
    const own = ['edgekit=', '__Host-edgekit=', 'vscode-tkn='];
    const kept = cookies(req).filter((c) => !own.some((o) => c.startsWith(o)));
    return {
      ...Object.fromEntries(Object.entries(req.headers).filter(([h]) => !OURS.test(h) && (upgrade || !HOP.test(h)))),
      cookie: [...kept, `vscode-tkn=${serverToken}`].join('; '),
      'x-edgekit-webview-origin': place.webviews,
    };
  };

  async function onRequest(req, res) {
    try {
      res.on('error', () => {});
      const place = placeOf(req, 'workbench');
      if (!place) return plain(res, 403, '');
      const path = (req.url ?? '/').split('?')[0];
      if (path === `${OWN}enter`) return await enter(req, res, place);
      if (path.startsWith(OWN)) {
        const call = path.slice(OWN.length);
        return place === tunnel && req.headers.origin === loaderOrigin && ['challenge', 'hello', 'wait'].includes(call) ? await loaderCall(req, res, call) : nothing(res);
      }
      const session = sessionOf(req, place);
      if (!session || toShare(req.url)) return nothing(res);
      // Another site cannot send the cookie (SameSite=Strict); one more lock on what changes something.
      if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers.origin !== place.workbench) return nothing(res);
      session.answers.add(res); // so that Disconnect ends a download under way too
      const up = request({ host: '127.0.0.1', port: serverPort, method: req.method, path: req.url, headers: headersFor(req, place, false) }, (r) => {
        const headers = { ...Object.fromEntries(Object.entries(r.headers).filter(([h]) => !HOP.test(h))), ...GUARD };
        if (headers['set-cookie'] && place !== local) headers['set-cookie'] = headers['set-cookie'].map((c) => `${c}; Secure`);
        // Kept by the browser alone, never by a cache on the way.
        if (/\bpublic\b/.test(headers['cache-control'] ?? '')) headers['cache-control'] = headers['cache-control'].replace(/\bpublic\b/, 'private');
        res.writeHead(r.statusCode ?? 502, headers);
        pipeline(r, res, () => {}); // cut short on one side, it ends on the other
      });
      up.on('error', () => { if (res.headersSent) res.destroy(); else plain(res, 502, ''); });
      res.on('close', () => { session.answers.delete(res); up.destroy(); });
      pipeline(req, up, () => {});
    } catch (err) {
      log(`Gate: ${err.message}`);
      if (!res.headersSent) nothing(res); else res.destroy();
    }
  }

  function onUpgrade(req, socket, head) {
    socket.on('error', () => socket.destroy());
    try { upgrade(req, socket, head); } catch (err) { log(`Gate: ${err.message}`); socket.destroy(); }
  }
  function upgrade(req, socket, head) {
    const place = placeOf(req, 'workbench');
    const session = place && req.headers.origin === place.workbench ? sessionOf(req, place) : null;
    if (!session) return void socket.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
    session.sockets.add(socket);
    const up = connect(serverPort, '127.0.0.1', () => {
      const lines = Object.entries(headersFor(req, place, true)).flatMap(([k, v]) => [].concat(v).map((x) => `${k}: ${x}`));
      up.write(`${req.method} ${req.url} HTTP/1.1\r\n${lines.join('\r\n')}\r\n\r\n`);
      up.write(head);
      socket.pipe(up).pipe(socket);
    });
    up.on('error', () => socket.destroy());
    up.on('close', () => socket.destroy());
    socket.on('close', () => { up.destroy(); session.sockets.delete(socket); onChange(); });
    onChange();
  }

  function onWebview(req, res) {
    try {
      res.on('error', () => {});
      const place = placeOf(req, 'webviews');
      if (!place) return plain(res, 403, '');
      serveWebview(files, place.page, place.workbench, req, res);
    } catch (err) {
      log(`Webviews: ${err.message}`);
      if (!res.headersSent) nothing(res); else res.destroy();
    }
  }

  const front = await listen(onRequest, onUpgrade, port);
  const webviews = await listen(onWebview, null, webviewPort).catch((err) => { for (const s of front.servers) s.close(); throw err; });
  local = { workbench: `http://${localName()}:${front.port}`, webviews: `http://{{uuid}}.${localName()}:${webviews.port}`, page: files.page };

  const endWhere = (test) => { for (const [k, t] of tickets) if (test(t)) tickets.delete(k); for (const [k, s] of sessions) if (test(s)) end(k); onChange(); };
  return {
    local,
    ports: { workbench: front.port, webviews: webviews.port },
    /** The tunnels' addresses, or null. Sessions of an address that has gone end with it. */
    setTunnel(next) {
      const old = tunnel?.workbench;
      tunnel = next && { workbench: next.workbench, webviews: next.webviews, page: pageFor(files, next.workbench) };
      if (old && old !== next?.workbench) endWhere((s) => s.origin === old);
    },
    /** A link for this PC's own browser: one use, 30 s. */
    localLink() { return `${local.workbench}${OWN}enter#${ticketFor(local.workbench, { id: 'local', name: 'This PC' })}`; },
    /** Ends a device's sessions and closes its connections now. */
    disconnect(id) { endWhere((s) => s.device.id === id); },
    /** Who is signed in: every device with a session, and whether it has a live connection. */
    signedIn() {
      const all = new Map();
      for (const s of sessions.values()) all.set(s.device.id, { id: s.device.id, name: s.device.name, live: s.sockets.size > 0 || all.get(s.device.id)?.live === true });
      return [...all.values()];
    },
    stop() { clearInterval(timer); endWhere(() => true); for (const s of [...front.servers, ...webviews.servers]) { s.close(); s.closeAllConnections(); } },
  };
}
