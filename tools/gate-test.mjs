// The gatekeeper's own test (design, "Remote control", "R1 as built"): who gets in, and everyone who must not.
// No editor, no browser, no internet: a stand-in server behind the gate, and requests as a tunnel would pass them on.
//   node tools/gate-test.mjs <work folder>
import { createHash, randomBytes, webcrypto } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { join } from 'node:path';
import { Devices } from '../remote/devices.mjs';
import { startGate } from '../remote/gate.mjs';

const work = process.argv[2];
// It clears only its own gate folder: one it makes now, or one with its mark (the owner's folder rule).
if (existsSync(join(work, 'gate')) && !existsSync(join(work, 'gate', '.gate-test'))) throw new Error(`${join(work, 'gate')} exists and is not this test's: give another work folder`);
rmSync(join(work, 'gate'), { recursive: true, force: true });
const PRE = join(work, 'gate', 'server', 'out', 'vs', 'workbench', 'contrib', 'webview', 'browser', 'pre');
mkdirSync(PRE, { recursive: true });
writeFileSync(join(work, 'gate', '.gate-test'), 'made by tools/gate-test.mjs\n');
// As much of upstream's webview page as webviews.mjs looks at.
writeFileSync(join(PRE, 'index.html'), "<meta content=\"script-src 'sha256-AAAA='\"><script async type=\"module\">if (hostname === parentOriginHash || hostname.startsWith(parentOriginHash + '.')) {}</script>");
for (const f of ['service-worker.js', 'fake.html']) writeFileSync(join(PRE, f), f);
const results = [];
const check = (what, ok, seen = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${seen === '' ? '' : `: ${seen}`}`); };
const sleep = (ms) => new Promise((f) => setTimeout(f, ms));

const LOADER = 'https://remote.edgemodders.ai';
const TUNNEL = { workbench: 'https://one-two-three.trycloudflare.com', webviews: 'https://four-five-six.trycloudflare.com' };
const TOKEN = 'the-servers-own-token';

// The stand-in for the editor's server: keeps what reached it.
const reached = [];
const server = createServer((req, res) => { reached.push(req); if (req.url === '/cut') { res.writeHead(200, { 'content-length': '100' }); res.write('part'); return void setTimeout(() => res.destroy(), 50); } if (req.url === '/slow') { res.writeHead(200); return void res.write('part'); } res.writeHead(200, { 'cache-control': 'public, max-age=9', 'set-cookie': 'vscode-tkn=x; Path=/' }); res.end('the editor'); });
server.on('upgrade', (req, socket) => { reached.push(req); socket.on('error', () => {}); socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n'); });
await new Promise((f) => server.listen(0, '127.0.0.1', f));

const entered = [];
const problems = [];
const devices = new Devices({ dataDir: join(work, 'gate'), onProblem: (t) => problems.push(t) });
const gate = await startGate({ server: join(work, 'gate', 'server'), serverPort: server.address().port, serverToken: TOKEN, devices, loaderOrigin: LOADER, refusePause: 20, onEnter: (d) => entered.push(d.name) });
gate.setTunnel(TUNNEL);

const ask = (path, { method = 'GET', host = new URL(TUNNEL.workbench).host, origin, cookie, body, headers = {}, port = gate.ports.workbench } = {}) => new Promise((done, fail) => {
  const req = request({ host: '127.0.0.1', port, method, path, headers: { host, ...(origin ? { origin } : {}), ...(cookie ? { cookie } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers } }, async (res) => {
    let text = '';
    try { for await (const c of res) text += c; } catch (err) { return fail(err); } // cut short
    done({ code: res.statusCode, headers: res.headers, text, json: (() => { try { return JSON.parse(text); } catch { return null; } })() });
  });
  req.on('upgrade', (res, socket) => { socket.on('error', () => {}); const r = { code: 101, socket, closed: false }; socket.on('close', () => { r.closed = true; }); done(r); });
  req.on('error', fail);
  req.end(body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body));
});
const call = async (what, body, more = {}) => (await ask(`/-edgekit/${what}`, { method: 'POST', origin: LOADER, body, ...more }));
const newDevice = () => webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
async function hello(pair, { key, origin = TUNNEL.workbench, challenge, sig, pub } = {}) {
  challenge ??= (await call('challenge', {})).json.challenge;
  sig ??= Buffer.from(await webcrypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, new TextEncoder().encode(`edgekit-remote-auth\n${origin}\n${challenge}`))).toString('base64url');
  pub ??= await webcrypto.subtle.exportKey('jwk', pair.publicKey);
  return { challenge, sig, ...(await call('hello', { challenge, sig, pub, key })).json };
}
const enter = (ticket, more = {}) => ask('/-edgekit/enter', { method: 'POST', origin: TUNNEL.workbench, body: { ticket }, ...more });
const cookieOf = (r) => r.headers['set-cookie']?.[0].split(';')[0];
const ws = (cookie, origin = TUNNEL.workbench, more = {}) => ask('/?reconnectionToken=x', { cookie, origin, headers: { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'eA==' }, ...more });

// 1. A stranger who knows the address.
const doors = await Promise.all(['/', '/version', '/index.html', '/-edgekit/', '/-edgekit/challenge', '/%2e%2e/', '/static/x', '//-edgekit/enter', '/vscode-remote-resource?path=/c:/x', `/?tkn=${TOKEN}`].map((p) => ask(p)));
check('without a session every page is "not found"', doors.every((d) => d.code === 404 && d.text === 'Not found.'), doors.map((d) => d.code).join(' '));
check("the server's own token opens nothing", (await ask('/', { cookie: `vscode-tkn=${TOKEN}` })).code === 404);
check('no WebSocket without a session', (await ws()).code === 403);
check('made-up sessions open nothing', (await Promise.all([`__Host-edgekit=${randomBytes(32).toString('base64url')}`, '__Host-edgekit=', 'edgekit=x'].map((c) => ask('/', { cookie: c })))).every((r) => r.code === 404));
check('another host name gets nothing, at both addresses', (await ask('/', { host: 'evil.example' })).code === 403 && (await ask('/index.html', { host: 'evil.example', port: gate.ports.webviews })).code === 403 && (await ask('/', { host: new URL(TUNNEL.webviews).host })).code === 403);
check('nothing at all reached the editor', reached.length === 0, reached.length);

// 2. Who may ask for a challenge.
const foreign = await Promise.all([['evil', { origin: 'https://evil.example' }], ['none', { origin: undefined }], ['itself', { origin: TUNNEL.workbench }]].map(async ([, o]) => (await call('challenge', {}, o)).code));
check('only the connecting page may ask, not another site', foreign.every((c) => c === 404), foreign.join(' '));
check('and only through the tunnel', (await call('challenge', {}, { host: new URL(gate.local.workbench).host })).code === 404);
const allow = (await call('challenge', {})).headers['access-control-allow-origin'];
check('the browser is told of that one page only', allow === LOADER, allow);
check('a body that is too long, or not JSON, is refused', (await call('challenge', 'x'.repeat(9000))).json.t === 'refused' && (await call('challenge', '[')).json.t === 'refused' && (await call('challenge', 'null')).json.t === 'refused');

// 3. Pairing.
const phone = await newDevice();
const t = (r) => r.t;
check('a new device without the code is refused', t(await hello(phone)) === 'refused');
const first = devices.newKey().value;
check('with a wrong code too', t(await hello(phone, { key: randomBytes(16).toString('base64url') })) === 'refused');
check('with a signature for another address', t(await hello(phone, { key: first, origin: 'https://evil.trycloudflare.com' })) === 'refused');
const other = await newDevice();
check("with another device's key", t(await hello(phone, { key: first, pub: await webcrypto.subtle.exportKey('jwk', other.publicKey) })) === 'refused');
check('with a challenge we never gave', t(await hello(phone, { key: first, challenge: randomBytes(32).toString('base64url') })) === 'refused');
check('with a key that is not on the curve', t(await hello(phone, { key: first, pub: { kty: 'EC', crv: 'P-256', x: 'A'.repeat(43), y: 'A'.repeat(43) } })) === 'refused');
const asked = await hello(phone, { key: first });
check('with the code: it waits for the PC, with six digits', asked.t === 'code' && /^\d{6}$/.test(asked.code) && asked.code === devices.pending.code && !asked.ticket, asked.t);
check('the code worked once', t(await hello(other, { key: first })) === 'refused');
const second = devices.newKey().value;
check('only one device waits at a time', t(await hello(other, { key: second })) === 'refused' && devices.pending.id === asked.wait);
check('waiting under a made-up id gets nothing', (await call('wait', { wait: randomBytes(16).toString('base64url') })).json.t === 'refused');
devices.decide('someone-else', true);
check('Allow counts only for the device shown', devices.pending?.id === asked.wait);
const denied = call('wait', { wait: asked.wait });
await sleep(50);
devices.decide(asked.wait, false);
check('Deny: refused, and not remembered', (await denied).json.t === 'refused' && devices.saved.length === 0);

async function pair(device) {
  const r = await hello(device, { key: devices.newKey().value });
  const answer = call('wait', { wait: r.wait });
  await sleep(50);
  devices.decide(r.wait, true);
  return { ...(await answer).json, wait: r.wait, hello: r };
}
const joined = await pair(phone);
check('Allow: a ticket', joined.t === 'in' && joined.ticket?.length === 43);
check('the answer is given once', (await call('wait', { wait: joined.wait })).json.t === 'refused');
check('an old signed answer cannot be sent again', (await call('hello', { challenge: joined.hello.challenge, sig: joined.hello.sig, pub: await webcrypto.subtle.exportKey('jwk', phone.publicKey) })).json.t === 'refused');
const kept = readFileSync(join(work, 'gate', 'devices.json'), 'utf8');
check('only the public key is kept', !/"d"/.test(kept) && JSON.parse(kept).length === 1, Object.keys(JSON.parse(kept)[0].jwk).join(','));

// 4. The ticket and the session.
check('a ticket from another site is refused', (await enter(joined.ticket, { origin: 'https://evil.example' })).code === 404);
const came = await enter(joined.ticket);
const set = came.headers['set-cookie'][0];
check('the session cookie: no script, this host, HTTPS only', /^__Host-edgekit=/.test(set) && ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/'].every((x) => set.includes(x)) && !/Domain/i.test(set), set.replace(/=[^;]{20,}/, '=...'));
check('a ticket works once', (await enter(joined.ticket)).code === 404);
const cookie = cookieOf(came);
check('a sign-in is announced, and listed before any live connection', entered.length === 1 && gate.signedIn().length === 1 && !gate.signedIn()[0].live, JSON.stringify(gate.signedIn()));
check('a ticket for this PC is no good through the tunnel', (await enter(gate.localLink().split('#')[1])).code === 404);
const tunnelTicket = (await hello(phone)).ticket;
check('a paired device comes back without Allow', tunnelTicket?.length === 43);
check('and its ticket is no good on the PC', (await enter(tunnelTicket, { host: new URL(gate.local.workbench).host, origin: gate.local.workbench })).code === 404);
reached.length = 0;
const page = await ask('/', { cookie: `a=1; ${cookie}; vscode-tkn=mine`, headers: { 'x-edgekit-webview-origin': 'https://evil.example', 'x-forwarded-host': 'evil.example', 'x-original-host': 'evil.example', forwarded: 'host=evil', 'cf-connecting-ip': '1.2.3.4' } });
const got = reached[0].headers;
check('with a session: the editor', page.code === 200 && page.text === 'the editor');
check("the editor gets its own token and our headers, never the session or the visitor's", got.cookie === `a=1; vscode-tkn=${TOKEN}` && got['x-edgekit-webview-origin'] === TUNNEL.webviews && !Object.keys(got).some((h) => /^(cf-|x-forwarded|x-original|forwarded)/.test(h)), JSON.stringify(got));
check('the page cannot be framed or held by the site that opened it, and is not kept on the way', page.headers['x-frame-options'] === 'SAMEORIGIN' && page.headers['cross-origin-opener-policy'] === 'same-origin' && /private/.test(page.headers['cache-control']) && /Secure/.test(page.headers['set-cookie'][0]));
check('a session does not work at the PC address', (await ask('/', { cookie, host: new URL(gate.local.workbench).host })).code === 404);
check('a change asked for by another site is refused', (await ask('/', { method: 'POST', cookie, origin: 'https://evil.example', body: {} })).code === 404);
check('a WebSocket from another site, or from none, is refused', (await ws(cookie, 'https://evil.example')).code === 403 && (await ws(cookie, undefined, { origin: undefined })).code === 403 && (await ws(cookie, TUNNEL.webviews)).code === 403);
const live = await ws(cookie);
check('a WebSocket with the session works', live.code === 101 && gate.signedIn()[0].live, JSON.stringify(gate.signedIn()));

// 5. Ending it.
gate.disconnect(devices.saved[0].id);
await sleep(80);
check('Disconnect drops the live connection and the session', live.closed && (await ask('/', { cookie })).code === 404 && gate.signedIn().length === 0);
const again = cookieOf(await enter((await hello(phone)).ticket));
devices.forget(devices.saved[0].id);
check('a removed device is a stranger again', t(await hello(phone)) === 'refused');
gate.disconnect([...JSON.parse(kept)][0].id);
check('and its session ends', (await ask('/', { cookie: again })).code === 404);
const late = await hello(phone, { key: devices.newKey().value });
devices.decide(late.wait, true);
check('allowed before it asked: it still hears', (await call('wait', { wait: late.wait })).json.t === 'in');
const gone = await hello(other, { key: devices.newKey().value });
devices.decide(gone.wait, true);
devices.forget(devices.saved.at(-1).id);
check('allowed, then removed before it heard: refused', (await call('wait', { wait: gone.wait })).json.t === 'refused');
const tab = await ws(cookieOf(await enter((await hello(phone)).ticket)));
gate.setTunnel({ workbench: 'https://seven-eight.trycloudflare.com', webviews: TUNNEL.webviews });
await sleep(80);
check('a new address ends every session of the old one', tab.closed && (await ask('/')).code === 403);

// 6. Time, without waiting for it: the clock is moved.
gate.setTunnel(TUNNEL);
const clock = Date.now;
const at = async (ms, fn) => { Date.now = () => clock() + ms; try { return await fn(); } finally { Date.now = clock; } };
const oldTicket = (await hello(phone)).ticket;
check('a ticket runs out after 30 seconds', (await at(31_000, () => enter(oldTicket))).code === 404);
const fresh = await newDevice();
const oldKey = devices.newKey().value;
check('the QR code runs out after a minute', (await at(61_000, () => hello(fresh, { key: oldKey }))).t === 'refused');
const oldChallenge = (await call('challenge', {})).json.challenge;
check('a challenge runs out after a minute', (await at(61_000, () => hello(phone, { challenge: oldChallenge }))).t === 'refused');
const day = cookieOf(await enter((await hello(phone)).ticket));
check('a session runs out after 12 hours', (await ask('/', { cookie: day })).code === 200 && (await at(12 * 3600_000 + 1000, () => ask('/', { cookie: day }))).code === 404);

// 7. The page that trades the ticket runs only its own script.
const enterPage = await ask('/-edgekit/enter');
const script = /<script>([\s\S]*)<\/script>/.exec(enterPage.text)[1];
check("the entry page allows its own script only", enterPage.headers['content-security-policy'].includes(createHash('sha256').update(script).digest('base64')) && /default-src 'none'/.test(enterPage.headers['content-security-policy']));
check('nor can its window be held by another site', enterPage.headers['cross-origin-opener-policy'] === 'same-origin');

// 8. What the security review of 2026-12-19 found.
const web = (path, more = {}) => ask(path, { host: new URL(TUNNEL.webviews).host, port: gate.ports.webviews, ...more });
const odd = await Promise.all(['//', '//x:y/', '/%', 'http://[', '*', '/..%5c..%5cx', '/index.html/../../x', '\\\\x'].flatMap((p) => [web(p).catch(() => ({ code: 'cut' })), ask(p).catch(() => ({ code: 'cut' }))]));
check('odd addresses do not throw', odd.every((r) => [404, 400, 'cut'].includes(r.code)) && (await web('/index.html')).code === 200, odd.map((r) => r.code).join(' '));
const floods = [];
for (let i = 0; i < 12; i++) floods.push(...await Promise.all(Array.from({ length: 50 }, () => call('challenge', {}))));
check('a stranger who asks for challenges without end stops nobody', floods.every((f) => f.json.t === 'challenge') && t(await hello(phone)) === 'in');
check('a changed challenge is refused', t(await hello(phone, { challenge: floods[0].json.challenge.replace(/\.(\d{13})\./, (_, n) => `.${Number(n) + 9}.`) })) === 'refused');
devices.newKey();
const began = performance.now();
check('a code of odd letters is refused like any other', (await hello(fresh, { key: 'é'.repeat(22) })).t === 'refused' && performance.now() - began >= 20);
const ours = cookieOf(await enter((await hello(phone)).ticket));
check('a path on a network share is refused', (await Promise.all(['/\\host\\share\\x', '//host/share/x', '%2F%5Chost%5Cshare', '%2F%2Fhost%2Fshare'].map((p) => ask(`/vscode-remote-resource?path=${p}`, { cookie: ours })))).every((r) => r.code === 404) && (await ask('/vscode-remote-resource?path=/c:/x', { cookie: ours })).code === 200);
const links = ['folder=/%5Clocalhost%5Cc$', 'folder=//host/share', 'workspace=/%5Chost%5Cs%5Cx.code-workspace', `payload=${encodeURIComponent(JSON.stringify([['openFile', 'vscode-remote://pc//host/share/x']]))}`, `payload=${encodeURIComponent(JSON.stringify([['openFile', 'vscode-remote://pc/%2Fhost/share/x']]))}`, `payload=${encodeURIComponent(JSON.stringify([['openFile', 'vscode-remote://pc/%5Chost%5Cshare']]))}`];
check('nor in a link that opens a folder, a workspace or a file', (await Promise.all(links.map((l) => ask(`/?${l}`, { cookie: ours })))).every((r) => r.code === 404) && (await ask(`/?folder=/e:/My%20Mods/100%25&payload=${encodeURIComponent(JSON.stringify([['openFile', 'vscode-remote://pc/e:/a%20b/x.txt']]))}`, { cookie: ours })).code === 200);
const heldAt = performance.now();
const held = await new Promise((f) => { const r = request({ host: '127.0.0.1', port: gate.ports.workbench, method: 'POST', path: '/-edgekit/challenge', headers: { host: new URL(TUNNEL.workbench).host, origin: LOADER, 'content-type': 'application/json', 'content-length': '50' } }, () => f('answered')); r.on('error', () => f('cut')); r.write('{'); });
check('a stranger cannot hold a request open', performance.now() - heldAt < 7000, `${held} after ${((performance.now() - heldAt) / 1000).toFixed(1)} s`);
check('an answer cut short ends', await Promise.race([ask('/cut', { cookie: ours }).then(() => 'whole', () => 'cut'), sleep(2000).then(() => 'hangs')]) === 'cut');
const download = ask('/slow', { cookie: ours }).then(() => 'whole', () => 'cut');
await sleep(80);
gate.disconnect(devices.saved[0].id);
check('Disconnect ends a download under way', await Promise.race([download, sleep(2000).then(() => 'goes on')]) === 'cut');
const here = new URL(gate.local.workbench);
const thereToo = new URL(gate.local.webviews.replace('{{uuid}}', 'abc'));
check('on this PC: two random names, one for each webview', /^e[0-9a-f]{24}\.localhost$/.test(here.hostname) && here.hostname !== thereToo.hostname.split('.').slice(1).join('.') && (await web('/index.html', { host: thereToo.host })).code === 200 && (await web('/index.html', { host: thereToo.host.replace('abc.', '') })).code === 403 && (await ask('/-edgekit/enter', { host: `127.0.0.1:${gate.ports.workbench}` })).code === 403, `${here.host}, ${thereToo.host}`);
const taken = await new Promise((f) => { const s = createServer().listen({ host: '::1', port: gate.ports.workbench }, () => { s.close(); f(false); }); s.on('error', () => f(true)); });
check('both loopback addresses are ours', taken);
const blocker = createServer();
await new Promise((f) => blocker.listen({ host: '::1', port: 0 }, f));
const second2 = await startGate({ server: join(work, 'gate', 'server'), serverPort: 1, serverToken: 'x', devices, loaderOrigin: LOADER, port: blocker.address().port }).then((g) => { g.stop(); return 'started'; }, (e) => e.message);
blocker.close();
check('it does not start beside a program that has one of them', /Another program/.test(second2), second2);
check('a long device name is cut', (await import('../remote/devices.mjs')).deviceName(`Android ${'9'.repeat(9000)} Chrome/${'1'.repeat(9000)}`).length < 60);
rmSync(join(work, 'gate', 'devices.json'));
mkdirSync(join(work, 'gate', 'devices.json')); // it cannot be written any more
const gone2 = devices.saved[0].id;
gate.disconnect(gone2);
devices.forget(gone2);
check('a device list that cannot be saved is said, and the device is out', problems.length === 1 && !devices.saved.some((d) => d.id === gone2), problems[0]);
rmSync(join(work, 'gate', 'devices.json'), { recursive: true });
await sleep(3300);
check('and it is saved as soon as it can be', !JSON.parse(readFileSync(join(work, 'gate', 'devices.json'), 'utf8')).some((d) => d.id === gone2));

writeFileSync(join(work, 'gate', 'result.txt'), `${results.filter(Boolean).length} of ${results.length}`);
gate.stop();
server.close();
console.log(`${results.filter(Boolean).length} of ${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
