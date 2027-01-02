// EDGEkit Remote's tray program, tested by pressing its real buttons on a hidden desktop (tray-test-desk.ps1), with the
// real agent and server, and a device played by this script through the gate. No internet: --test-tunnel.
//   node tools/tray-test.mjs <tray folder> <server folder> <work folder> [--here-only]
import { execFileSync, spawn } from 'node:child_process';
import { webcrypto } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [tray, server, work] = process.argv.slice(2);
// --here-only: a build without TUNNELS (build-tray.mjs test-here), the first release's this-PC-only window.
const hereOnly = process.argv.includes('--here-only');
const OFF = hereOnly ? "Open in this PC's browser" : 'Turn on';
const LOADER = 'https://remote.edgemodders.ai';
const HOSTS = ['tray-test-one.trycloudflare.com', 'tray-test-two.trycloudflare.com'];
const sleep = (ms) => new Promise((f) => setTimeout(f, ms));
const results = [];
const check = (what, ok, seen = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${seen === '' ? '' : `: ${seen}`}`); };
const freePort = () => new Promise((done) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); }); });

// It clears only a work folder of its own: one it makes now, or one that carries its mark (the owner's folder rule).
if (existsSync(work) && !existsSync(join(work, '.tray-test'))) throw new Error(`${work} exists and is not this test's work folder: give a new one`);
rmSync(work, { recursive: true, force: true });
mkdirSync(work, { recursive: true });
writeFileSync(join(work, '.tray-test'), 'made by tools/tray-test.mjs\n');
const ports = [await freePort(), await freePort()];
const more = `--data "${join(work, 'data')}" --settings "${join(work, 'none.json')}" --test-tunnel ${HOSTS.join(',')} --port ${ports[0]} --webview-port ${ports[1]}`;
writeFileSync(join(work, 'args.txt'), `--server "${server}" --agent-args "${more.replaceAll('"', '\\"')}"`);
// A test build writes the address it would open here, instead of opening the PC's real browser (Open my EDGEkit, R3).
const opened = join(work, 'opened.txt');
process.env.EDGEKIT_REMOTE_TEST_OPENED = opened;
const desk = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(dirname(fileURLToPath(import.meta.url)), 'tray-test-desk.ps1'), '-Work', work, '-Exe', join(tray, 'EDGEkitRemote.exe'), '-ArgsFile', join(work, 'args.txt')], { stdio: 'inherit', windowsHide: true });

let n = 0;
async function act(what, more2 = {}) {
  n++;
  writeFileSync(join(work, 'do.tmp'), JSON.stringify({ do: what, ...more2 }));
  renameSync(join(work, 'do.tmp'), join(work, `do-${n}.json`));
  const file = join(work, `did-${n}.json`);
  for (const end = Date.now() + 25000; !existsSync(file);) { if (Date.now() > end) throw new Error(`no answer to ${what}`); await sleep(30); }
  const r = JSON.parse(readFileSync(file, 'utf8'));
  if (!r.ok) throw new Error(`${what}: ${r.error}`);
  return r;
}
const MAIN = 'EDGEkit Remote';
const ASK = 'EDGEkit Remote: a new device';
const win = (s, title) => s.windows.find((w) => w.title === title);
const names = (w) => (w?.buttons ?? []).map((b) => b.name);
async function seen(test, ms = 12000) { let s; for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) { s = await act('see'); if (test(s)) return s; } return s; }
const listening = () => execFileSync('netstat', ['-ano'], { encoding: 'utf8' }).split('\n').filter((l) => /LISTENING/.test(l) && ports.some((p) => l.includes(`:${p} `))).length;
const nodes = () => Number(execFileSync('powershell', ['-NoProfile', '-Command', `@(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.ExecutablePath -eq '${join(server, 'node.exe')}' }).Count`], { encoding: 'utf8' }).trim());

// The link, read out of the picture of the window: version 5, error correction M, one byte segment.
function readQr(picture) {
  const px = picture.trim().split('\n');
  const first = px.findIndex((r) => r.includes('1'));
  const left = Math.min(...px.filter((r) => r.includes('1')).map((r) => r.indexOf('1')));
  const right = Math.max(...px.map((r) => r.lastIndexOf('1')));
  const size = 37;
  const unit = (right - left + 1) / size;
  const at = (r, c) => Number(px[Math.floor(first + (r + 0.5) * unit)][Math.floor(left + (c + 0.5) * unit)]);
  const format = [0, 1, 2, 3, 4].map((c) => at(8, c)).reduce((v, b) => v * 2 + b, 0) ^ 0b10101; // level (2 bits), mask (3 bits)
  if (format >> 3 !== 0) throw new Error(`level ${format >> 3}, not M`);
  const mask = [(r, c) => (r + c) % 2, (r) => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2, (r, c) => ((r * c) % 2) + ((r * c) % 3), (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2][format & 7];
  const taken = (r, c) => (r < 9 && c < 9) || (r < 9 && c >= size - 8) || (r >= size - 8 && c < 9) || r === 6 || c === 6 || (Math.abs(r - 30) <= 2 && Math.abs(c - 30) <= 2);
  const bits = [];
  for (let c = size - 1, up = true; c > 0; c -= 2, up = !up) {
    if (c === 6) c--;
    for (let i = 0; i < size; i++) for (const cc of [c, c - 1]) { const r = up ? size - 1 - i : i; if (!taken(r, cc)) bits.push(at(r, cc) ^ (mask(r, cc) === 0 ? 1 : 0)); }
  }
  const words = Array.from({ length: 86 }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8).join(''), 2)); // two blocks of 43, one word from each in turn
  const data = [...words.filter((_, i) => i % 2 === 0), ...words.filter((_, i) => i % 2 === 1)].map((w) => w.toString(2).padStart(8, '0')).join('');
  if (data.slice(0, 4) !== '0100') throw new Error('not bytes');
  const length = parseInt(data.slice(4, 12), 2);
  return Array.from({ length }, (_, i) => String.fromCharCode(parseInt(data.slice(12 + i * 8, 20 + i * 8), 2))).join('');
}

// The device.
const pair = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const ask = (path, { method = 'POST', origin = LOADER, body, headers = {} } = {}) => new Promise((done, fail) => {
  const req = request({ host: '127.0.0.1', port: ports[0], method, path, headers: { host: HOSTS[0], origin, 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0.0.0 Safari/537.36', ...headers } }, async (res) => { let t = ''; for await (const c of res) t += c; done({ code: res.statusCode, cookie: res.headers['set-cookie']?.[0].split(';')[0], text: t, json: t.startsWith('{') ? JSON.parse(t) : null }); });
  req.on('upgrade', (_, socket) => { socket.on('error', () => {}); done({ code: 101, socket }); });
  req.on('error', fail);
  req.end(body && JSON.stringify(body));
});
async function hello(key) {
  const { challenge } = (await ask('/-edgekit/challenge', { body: {} })).json;
  const sig = Buffer.from(await webcrypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, new TextEncoder().encode(`edgekit-remote-auth\nhttps://${HOSTS[0]}\n${challenge}`))).toString('base64url');
  return (await ask('/-edgekit/hello', { body: { challenge, sig, key, pub: await webcrypto.subtle.exportKey('jwk', pair.publicKey) } })).json;
}

const started = Date.now();
try {
  await act('start');
  let s = await seen((x) => win(x, MAIN), 15000);
  check('it opens turned off', names(win(s, MAIN)).includes(OFF) && !names(win(s, MAIN)).includes('Connect a device') && (hereOnly ? !names(win(s, MAIN)).includes('Turn on') && !win(s, MAIN).texts.some((t) => /Cloudflare|Preview:/.test(t)) : true), win(s, MAIN)?.texts.slice(1, 2).join(''));
  check('off means nothing runs', listening() === 0 && nodes() === 0, `${listening()} ports, ${nodes()} server programs`);
  await act('shot', { window: MAIN, file: 'tray-off.png' });
  const again = await act('again', { with: 'edgekit-remote://turn-on?allow=all' });
  s = await act('see');
  check('a link or a second start opens the window and does no more', again.ended && s.windows.length === 1 && names(win(s, MAIN)).includes(OFF) && listening() === 0);

  // R3, Open my EDGEkit: edgekit-remote://open asks at the PC; only Allow starts it, on this PC only, and opens the browser.
  const OPEN = 'EDGEkit Remote: open EDGEkit?';
  await act('again', { with: 'edgekit-remote://open' });
  s = await seen((x) => win(x, OPEN), 5000);
  const o = win(s, OPEN);
  check('Open my EDGEkit asks at the PC first, Deny focused, Allow waiting', o && o.buttons.find((b) => b.name === 'Allow')?.on === false && o.buttons.find((b) => b.name === 'Deny')?.focus === true && listening() === 0 && nodes() === 0, o?.texts.slice(0, 2).join(' | '));
  await act('shot', { window: OPEN, file: 'tray-open-ask.png' });
  await act('press', { window: OPEN, button: 'Deny' });
  await sleep(700);
  s = await act('see');
  check('Deny: nothing starts and nothing opens', !win(s, OPEN) && listening() === 0 && nodes() === 0 && !existsSync(opened));
  await act('again', { with: 'edgekit-remote://open' });
  await seen((x) => win(x, OPEN)?.buttons.find((b) => b.name === 'Allow')?.on, 6000);
  await act('press', { window: OPEN, button: 'Allow' });
  for (const end = Date.now() + 30000; !existsSync(opened) && Date.now() < end;) await sleep(200);
  s = await seen((x) => names(win(x, MAIN)).includes('Turn off'), 5000);
  const url = existsSync(opened) ? readFileSync(opened, 'utf8') : '';
  check('Allow: on this PC only, no device code, and the browser gets the one-time address', /^http:\/\/[a-z0-9]+\.localhost:\d+\/-edgekit\/enter#[\w-]+$/.test(url) && !names(win(s, MAIN)).includes('Connect a device') && /this PC only/.test(win(s, MAIN)?.texts[1] ?? ''), `"${win(s, MAIN)?.texts[1]}"; ${url.replace(/#.*/, '#<key>')}`);
  const entered = url ? await new Promise((done) => {
    const u = new URL(url);
    request({ host: '127.0.0.1', port: Number(u.port), method: 'GET', path: u.pathname, headers: { host: u.host } }, (res) => { res.resume(); done({ code: res.statusCode }); }).on('error', () => done(null)).end();
  }) : null;
  check('the one-time address answers on this PC', entered && entered.code < 500, `HTTP ${entered?.code}`);
  await act('press', { window: MAIN, button: 'Turn off' });
  s = await seen((x) => names(win(x, MAIN)).includes(OFF), 6000);
  await sleep(500);
  rmSync(opened, { force: true });
  check('Turn off after it: nothing is left', listening() === 0 && nodes() === 0, `${listening()} ports, ${nodes()} server programs`);

  if (hereOnly) {
    // The first release: this PC only. Its own button is the PC deciding, so it asks nothing and opens the browser.
    await act('press', { window: MAIN, button: OFF });
    for (const end = Date.now() + 30000; !existsSync(opened) && Date.now() < end;) await sleep(200);
    s = await seen((x) => names(win(x, MAIN)).includes('Turn off'), 5000);
    check("here only: its own button opens this PC's browser at once, with no device code", /\.localhost:\d+\/-edgekit\/enter#/.test(existsSync(opened) ? readFileSync(opened, 'utf8') : '') && !win(s, OPEN) && !names(win(s, MAIN)).includes('Connect a device') && !names(win(s, MAIN)).includes('Turn on'), `${names(win(s, MAIN)).join(' | ')}; "${win(s, MAIN)?.texts[1]}"`);
    await act('shot', { window: MAIN, file: 'tray-here-on.png' });
    await act('press', { window: MAIN, button: 'Turn off' });
    await seen((x) => names(win(x, MAIN)).includes(OFF), 6000);
    await sleep(500);
    check('here only: Turn off leaves nothing', listening() === 0 && nodes() === 0, `${listening()} ports, ${nodes()} server programs`);
  } else {
  await act('press', { window: MAIN, button: 'Turn on' });
  s = await seen((x) => names(win(x, MAIN)).includes('Connect a device'), 30000);
  check('Turn on', names(win(s, MAIN)).includes('Turn off') && listening() >= 2, `${names(win(s, MAIN)).join(' | ')}; "${win(s, MAIN).texts[1]}"`);
  await act('press', { window: MAIN, button: 'Connect a device' });
  s = await seen((x) => win(x, MAIN).texts.some((t) => /Scan this/.test(t)), 5000);
  await sleep(300);
  const picture = await act('shot', { window: MAIN, file: 'tray-code.png' });
  const link = readQr(picture.qr);
  check('the QR code drawn is the link', /^https:\/\/remote\.edgemodders\.ai\/#tray-test-one\.[\w-]{22}$/.test(link), link.replace(/\..{22}$/, '.<key>'));

  const key = link.split('.').at(-1);
  let asked = await hello(key);
  s = await seen((x) => win(x, ASK), 5000);
  const a = win(s, ASK);
  check('the question: the same number and the device', a?.texts.includes(asked.code) && a.texts.some((t) => /Chrome 143 on Windows/.test(t)), a?.texts.slice(0, 3).join(' | '));
  check('Allow cannot be pressed at once, and Deny has the focus', a.buttons.find((b) => b.name === 'Allow').on === false && a.buttons.find((b) => b.name === 'Deny').focus === true, JSON.stringify(a.buttons.filter((b) => /Allow|Deny/.test(b.name))));
  check('the code has gone from the window', !win(s, MAIN).texts.some((t) => /Scan this/.test(t)));
  await act('shot', { window: ASK, file: 'tray-ask.png' });
  await act('close', { window: ASK });
  check('closing the question denies', (await ask('/-edgekit/wait', { body: { wait: asked.wait } })).json.t === 'refused');

  await act('press', { window: MAIN, button: 'Connect a device' });
  await seen((x) => win(x, MAIN).texts.some((t) => /Scan this/.test(t)), 5000);
  await sleep(300);
  asked = await hello(readQr((await act('shot', { window: MAIN, file: 'tray-code2.png' })).qr).split('.').at(-1));
  await seen((x) => win(x, ASK)?.buttons.find((b) => b.name === 'Allow')?.on, 6000);
  await act('press', { window: ASK, button: 'Allow' });
  const answer = (await ask('/-edgekit/wait', { body: { wait: asked.wait } })).json;
  check('Allow lets it in', answer.t === 'in');
  const { cookie } = await ask('/-edgekit/enter', { origin: `https://${HOSTS[0]}`, body: { ticket: answer.ticket } });
  const live = await ask('/?reconnectionToken=tray-test&reconnection=false&skipWebSocketFrames=false', { method: 'GET', origin: `https://${HOSTS[0]}`, headers: { cookie, connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'dHJheS10ZXN0LXRlc3QhIQ==' } });
  s = await seen((x) => win(x, MAIN).texts.some((t) => /connected now/.test(t)), 5000);
  check('the window lists it as connected', live.code === 101 && names(win(s, MAIN)).includes('Disconnect'), win(s, MAIN).texts.filter((t) => /Chrome/.test(t)).join());
  await act('shot', { window: MAIN, file: 'tray-on.png' });
  await act('press', { window: MAIN, button: 'Disconnect' });
  s = await seen((x) => win(x, MAIN).texts.some((t) => /last here/.test(t)), 5000);
  check('Disconnect', live.socket?.destroyed !== false && (await ask('/', { method: 'GET', headers: { cookie } })).code === 404, win(s, MAIN).texts.filter((t) => /Chrome/.test(t)).join());
  await act('press', { window: MAIN, button: 'Remove' });
  s = await seen((x) => !win(x, MAIN).texts.some((t) => /Chrome/.test(t)), 5000);
  check('Remove', (await hello('x'.repeat(22))).t === 'refused');

  await act('close', { window: MAIN });
  await sleep(700);
  s = await act('see');
  check('closing the window while on keeps it on, in the tray', s.running && !win(s, MAIN) && listening() >= 2);
  await act('again', { with: 'x' });
  s = await seen((x) => win(x, MAIN), 5000);
  await act('press', { window: MAIN, button: 'Turn off' });
  s = await seen((x) => names(win(x, MAIN)).includes('Turn on'), 6000);
  await sleep(500);
  check('Turn off: nothing is left', listening() === 0 && nodes() === 0, `${listening()} ports, ${nodes()} server programs`);

  await act('press', { window: MAIN, button: 'Turn on' });
  await seen((x) => names(win(x, MAIN)).includes('Connect a device'), 30000);
  const before = nodes();
  await act('kill');
  await sleep(800);
  check('if the tray program is ended, everything ends with it', before > 1 && nodes() === 0 && listening() === 0, `${before} server programs before, ${nodes()} after`);
  await act('start');
  }
  await seen((x) => win(x, MAIN), 10000);
  await act('close', { window: MAIN });
  s = await seen((x) => !x.running, 4000);
  check('closing the window while off ends the program', !s.running);

  // Started by Open my EDGEkit's link: only the question, with no main window behind it (the owner, 2027-01-02).
  const plainArgs = readFileSync(join(work, 'args.txt'), 'utf8');
  writeFileSync(join(work, 'args.txt'), `${plainArgs} edgekit-remote://open`);
  await act('start');
  s = await seen((x) => win(x, OPEN), 8000);
  check('a first start by the link shows only the question', win(s, OPEN) && !win(s, MAIN) && nodes() === 0, s.windows.map((w) => w.title).join(' | '));
  await act('shot', { window: OPEN, file: 'tray-link-only.png' });
  await act('press', { window: OPEN, button: 'Deny' });
  s = await seen((x) => !x.running, 5000);
  check('Deny with nothing running ends the program: nothing is left', !s.running && listening() === 0 && nodes() === 0);
  await act('start');
  await seen((x) => win(x, OPEN)?.buttons.find((b) => b.name === 'Allow')?.on, 8000);
  await act('press', { window: OPEN, button: 'Allow' });
  for (const end = Date.now() + 30000; !existsSync(opened) && Date.now() < end;) await sleep(200);
  s = await act('see');
  const parts = { opened: existsSync(opened), running: s.running, main: !!win(s, MAIN), question: !!win(s, OPEN), ports: listening() };
  check('Allow: the browser gets the address, and still no main window', parts.opened && parts.running && !parts.main && !parts.question && parts.ports >= 2, JSON.stringify(parts));
  writeFileSync(join(work, 'args.txt'), plainArgs);
  rmSync(opened, { force: true });
  await act('again', { with: 'x' }); // the Start menu's way back to the window
  s = await seen((x) => names(win(x, MAIN)).includes('Turn off'), 6000);
  await act('press', { window: MAIN, button: 'Turn off' });
  await seen((x) => names(win(x, MAIN)).includes(OFF), 6000);
  await sleep(500);
  await act('close', { window: MAIN });
  s = await seen((x) => !x.running, 4000);
  check('from the Start menu: its window, Turn off, and closing it ends everything', !s.running && listening() === 0 && nodes() === 0);
} catch (e) { check('the run', false, e.stack); } finally {
  await act('end').catch(() => {});
  console.log(`${results.filter(Boolean).length} of ${results.length} passed in ${((Date.now() - started) / 1000).toFixed(0)} s`);
  setTimeout(() => desk.kill(), 1500).unref();
  process.exitCode = results.every(Boolean) ? 0 : 1;
}
