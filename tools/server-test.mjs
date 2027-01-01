// Remote control's test in a real browser: the agent (as the tray program drives it), the editor's server and a
// headless Chrome, with scratch folders. Nothing leaves this PC: a stand-in with a self-signed certificate plays
// Cloudflare's tunnels and remote.edgemodders.ai, and Chrome is told those names are here.
//   node tools/server-test.mjs <this repo> <server folder> <work folder>        pairs through the stand-in tunnel
//   node tools/server-test.mjs <this repo> <server folder> <work folder> local  opens on this PC, no tunnel
//   node tools/server-test.mjs <this repo> <server folder> <work folder> real   opens two real Cloudflare tunnels to this
//     PC for the test (and fetches cloudflared the first time): only with the owner's OK
// Needs openssl (Git has it) and Chrome. The two can run at the same time, with a work folder each.
import { execFileSync, spawn } from 'node:child_process';
import { X509Certificate, createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { createServer as createTls } from 'node:https';
import net from 'node:net';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const [repo, server, work, mode] = process.argv.slice(2);
const local = mode === 'local';
const real = mode === 'real';
const LOADER = 'remote.edgemodders.ai';
const TUNNEL = ['test-work-bench.trycloudflare.com', 'test-web-views.trycloudflare.com'];
const sleep = (ms) => new Promise((f) => setTimeout(f, ms));
const results = [];
const check = (what, ok, seen) => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${what}: ${seen}`); };
async function until(fn, ms = 20000) { const end = Date.now() + ms; let v; while (Date.now() < end) { try { v = await fn(); if (v) return v; } catch { /* not yet */ } await sleep(150); } return v; }
const freePort = () => new Promise((done) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); }); });

// It clears folders only inside a work folder of its own: one it makes now, or one with its mark (the owner's folder rule).
if (existsSync(work) && !existsSync(join(work, '.server-test'))) throw new Error(`${work} exists and is not this test's work folder: give a new one`);
mkdirSync(work, { recursive: true });
writeFileSync(join(work, '.server-test'), 'made by tools/server-test.mjs\n');
for (const d of ['project', 'library', 'game/bin/x64']) mkdirSync(join(work, d), { recursive: true });
rmSync(join(work, 'chrome'), { recursive: true, force: true });
mkdirSync(join(work, 'data'), { recursive: true });
for (const d of readdirSync(join(work, 'data'))) if (d !== 'cloudflared') rmSync(join(work, 'data', d), { recursive: true, force: true }); // the download is kept
writeFileSync(join(work, 'project', 'hello.txt'), 'hello from the PC\n');
const desktop = join(work, 'desktop-settings.json');
writeFileSync(desktop, `{ // the desktop's\n  "edgedeck.libraryPath": ${JSON.stringify(join(work, 'library'))},\n  "edgedeck.gamePath": ${JSON.stringify(join(work, 'game'))},\n  "editor.fontSize": 22,\n}`);

const ports = [await freePort(), await freePort()];
// The stand-in: HTTPS in front, plain HTTP to the gate behind, as cloudflared does it.
let front = null;
let ownCertificate = '';
if (!local) {
  const [key, cert] = ['key.pem', 'cert.pem'].map((f) => join(work, f));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-keyout', key, '-out', cert, '-days', '2', '-subj', '/CN=edgekit-test', '-addext', `subjectAltName=DNS:${LOADER},DNS:*.trycloudflare.com`], { stdio: 'ignore', env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
  ownCertificate = createHash('sha256').update(new X509Certificate(readFileSync(cert)).publicKey.export({ type: 'spki', format: 'der' })).digest('base64');
  const behind = (req) => ports[TUNNEL.indexOf(req.headers.host)];
  const added = (req) => ({ ...req.headers, 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': '203.0.113.7', 'x-forwarded-proto': 'https' });
  front = createTls({ key: readFileSync(key), cert: readFileSync(cert) }, (req, res) => {
    if (req.headers.host === LOADER) {
      const name = { '/': 'index.html', '/loader.js': 'loader.js', '/loader.css': 'loader.css' }[req.url];
      if (!name) { res.writeHead(404); return void res.end(); }
      res.writeHead(200, { 'content-type': { html: 'text/html', js: 'text/javascript', css: 'text/css' }[name.split('.')[1]] });
      return void res.end(readFileSync(join(repo, 'remote/loader', name)));
    }
    const up = request({ host: '127.0.0.1', port: behind(req), method: req.method, path: req.url, headers: added(req) }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
    res.on('close', () => up.destroy());
    req.pipe(up);
  });
  front.on('upgrade', (req, socket, head) => {
    const up = net.connect(behind(req), '127.0.0.1', () => { up.write(`GET ${req.url} HTTP/1.1\r\n${Object.entries(added(req)).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`); up.write(head); socket.pipe(up).pipe(socket); });
    for (const [a, b] of [[up, socket], [socket, up]]) { a.on('error', () => b.destroy()); a.on('close', () => b.destroy()); }
  });
  await new Promise((f) => front.listen(0, '127.0.0.1', f));
}

const started = Date.now();
const seconds = () => `${((Date.now() - started) / 1000).toFixed(1)} s`;
const agent = spawn(process.execPath, [join(repo, 'remote/agent.mjs'), server, '--data', join(work, 'data'), '--settings', desktop, '--folder', join(work, 'project'), '--port', String(ports[0]), '--webview-port', String(ports[1]), ...(local ? ['--local'] : real ? [] : ['--test-tunnel', TUNNEL.join(',')])], { stdio: ['pipe', 'pipe', 'pipe'] });
const heard = {}; // the last message of each kind
let trouble = '';
createInterface({ input: agent.stdout }).on('line', (l) => { const m = JSON.parse(l); heard[m.t] = m; if (m.t === 'log') trouble += `${m.text}\n`; });
agent.stderr.on('data', (d) => { trouble += d; });
const tell = (m) => agent.stdin.write(`${JSON.stringify(m)}\n`);
let chrome;
try {
  await until(() => ['on', 'off'].includes(heard.state?.status), real ? 110_000 : 40_000);
  if (heard.state?.status !== 'on') throw new Error(`not on: ${JSON.stringify(heard.state)} ${trouble.slice(-600)}`);
  check('the agent turns on', true, `${seconds()}; ${heard.state.text}`);
  const netstat = execFileSync('netstat', ['-ano'], { encoding: 'utf8' }).split('\n').filter((l) => /LISTENING/.test(l) && ports.some((p) => l.includes(`:${p} `)));
  if (real) {
    const names = [...trouble.matchAll(/tunnel ready: https:\/\/(\S+)/g)].map((m) => m[1]);
    TUNNEL.splice(0, 2, ...names);
    // As a stranger who knows both addresses, over the internet.
    const ask = (host, path, options = {}) => fetch(`https://${host}${path}`, { redirect: 'manual', ...options }).then(async (r) => ({ code: r.status, text: (await r.text()).slice(0, 80) }), (e) => ({ code: 0, text: e.cause?.code ?? e.message }));
    await until(async () => (await ask(names[0], '/')).code === 404, 15000);
    const strange = await Promise.all([ask(names[0], '/'), ask(names[0], '/version'), ask(names[0], '/', { headers: { cookie: '__Host-edgekit=x; vscode-tkn=x' } }), ask(names[0], '/vscode-remote-resource?path=/c:/Windows/win.ini'), ask(names[0], '/-edgekit/challenge', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body: '{}' })]);
    check('a stranger gets nothing from the real address', names.length === 2 && strange.every((r) => r.code === 404 && r.text === 'Not found.'), strange.map((r) => `${r.code} ${r.text}`).join(' | '));
    const odd = await Promise.all(['//', '//x:y/', '/..%2f..%2fproduct.json', '/index.html'].map((p) => ask(names[1], p)));
    check('nor from the webviews address, whatever they ask', odd.slice(0, 3).every((r) => r.code >= 400 || r.code === 0) && odd[3].code === 200 && (await ask(names[1], '/index.html')).code === 200, odd.map((r) => r.code).join(', '));
  }
  check('only this PC can reach it directly', netstat.length >= 2 && netstat.every((l) => /(127\.0\.0\.1|\[::1\]):/.test(l)), netstat.map((l) => l.trim().split(/\s+/)[1]).join(', '));
  let origin = `https://${TUNNEL[0]}`;

  const debug = await freePort();
  chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${debug}`, `--user-data-dir=${join(work, 'chrome')}`, '--no-first-run', '--disable-background-networking', '--window-size=1500,1250',
    ...(front ? [`--host-resolver-rules=MAP ${LOADER}:443 127.0.0.1:${front.address().port}${real ? '' : `,MAP *.trycloudflare.com:443 127.0.0.1:${front.address().port}`}`, real ? `--ignore-certificate-errors-spki-list=${ownCertificate}` : '--ignore-certificate-errors'] : []), 'about:blank'], { stdio: 'ignore' });
  const page = await until(async () => (await (await fetch(`http://127.0.0.1:${debug}/json`)).json()).find((t) => t.type === 'page'));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((f) => { ws.onopen = f; });
  let id = 0; const waiting = new Map(); const sessions = new Set(); const hosts = new Map(); const errors = [];
  const send = (method, params = {}, sessionId) => new Promise((f, r) => { const n = ++id; waiting.set(n, (m) => (m.error ? r(new Error(m.error.message)) : f(m.result))); ws.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const watch = async (s) => { await send('Network.enable', {}, s).catch(() => {}); await send('Runtime.enable', {}, s).catch(() => {}); await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, s).catch(() => {}); };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); return; }
    if (m.method === 'Target.attachedToTarget') { sessions.add(m.params.sessionId); void watch(m.params.sessionId); }
    if (m.method === 'Target.detachedFromTarget') sessions.delete(m.params.sessionId);
    // What really left for a server: a service worker answers some addresses itself.
    if (m.method === 'Network.responseReceived' && !m.params.response.fromServiceWorker) { const u = new URL(m.params.response.url); if (/^http/.test(u.protocol)) hosts.set(u.host, u.pathname.slice(0, 60)); }
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((x) => x.value ?? x.description ?? '').join(' ').slice(0, 200));
  };
  await watch();
  await send('Page.enable');
  await send('Emulation.setFocusEmulationEnabled', { enabled: true }); // EDGEkit asks about trust once its window has the focus
  const run = async (expression, s) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, s)).result.value;
  const shot = async (name) => writeFileSync(join(work, name), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const go = async (url) => { await send('Page.navigate', { url: 'about:blank' }); await send('Page.navigate', { url }); };
  const said = () => run("document.getElementById('say')?.textContent + ' ' + document.getElementById('code')?.textContent");
  const click = async (js) => { const p = JSON.parse(await run(`(() => { const e = ${js}; if (!e) return 'null'; const r = e.getBoundingClientRect(); return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2 }); })()`)); if (!p) return false; for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 }); return true; };
  // The connecting page waits for a real click.
  const connect = async (link, look) => { await go(link); await until(() => run("document.getElementById('go')?.hidden === false && !document.getElementById('go').disabled"), 5000); if (look) { await sleep(700); check('the connecting page does nothing until it is clicked', !heard.pending?.id && /Connect this device/.test(await said()), await said()); await shot('r1-connect.png'); } await click("document.getElementById('go')"); };
  const workbench = () => run("!!document.querySelector('.monaco-workbench .activitybar .action-label')");

  if (local) {
    tell({ t: 'local' });
    const { url } = await until(() => heard.open);
    origin = new URL(url).origin;
    await go(url);
  } else {
    // As a player would: a code on the PC, the link in the browser, the same six digits on both, Deny, then Allow.
    const code = async () => { delete heard.code; tell({ t: 'code' }); return (await until(() => heard.code, 5000)); };
    const qr = await code();
    check('the QR code', qr.rows.length >= 33 && qr.rows.every((r) => r.length === qr.rows.length) && qr.link.startsWith(`https://${LOADER}/#${TUNNEL[0].split('.')[0]}.`), `${qr.rows.length} squares wide, good for ${qr.seconds} s`);
    await connect(qr.link, true);
    await until(() => heard.pending?.id, 8000);
    const digits = heard.pending?.code;
    const shown = await until(async () => (await said()).includes(digits) && said(), 5000);
    check('the PC and the browser show the same six digits', !!shown, `${heard.pending?.name}: ${shown}`);
    check('the one-time key is gone from the address bar', await run('location.href') === `https://${LOADER}/`, await run('location.href'));
    await shot('r1-code.png');
    tell({ t: 'decide', id: heard.pending.id, yes: false });
    check('Deny', /Not connected/.test(await until(async () => /Not connected/.test(await said()) && said(), 6000)), await said());
    await connect(qr.link);
    check('the same code again', /Not connected/.test(await until(async () => /Not connected/.test(await said()) && said(), 6000)), await said());
    await connect((await code()).link);
    await until(() => heard.pending?.id, 8000);
    tell({ t: 'decide', id: heard.pending.id, yes: true });
  }
  const ready = await until(workbench, 45000);
  check('the workbench opens in the browser', ready, `after ${seconds()}, at ${await run('location.href')}`);
  if (!local) {
    const cookies = (await send('Network.getAllCookies')).cookies.find((c) => c.name === '__Host-edgekit');
    check('the session is out of reach of any page', cookies?.httpOnly && cookies.secure && cookies.sameSite === 'Strict' && !/__Host/.test(await run('document.cookie')), JSON.stringify({ httpOnly: cookies?.httpOnly, secure: cookies?.secure, sameSite: cookies?.sameSite }));
    check('the PC lists the device', heard.state.devices.length === 1 && heard.state.devices[0].live && heard.entered?.name === heard.state.devices[0].name, JSON.stringify(heard.state.devices.map((d) => [d.name, d.live])));
  }
  await until(() => run("!!document.querySelector('.monaco-dialog-box')"), 6000); // EDGEkit asks the first time a folder opens
  const dialog = await run("document.querySelector('.monaco-dialog-box')?.innerText");
  check('a new folder: it asks whether to trust it', /trust the authors/i.test(dialog ?? ''), (dialog ?? 'no question').replace(/\s+/g, ' ').slice(0, 130));
  await shot('r1-trust.png');
  if (dialog) await click("[...document.querySelectorAll('.monaco-dialog-box .monaco-button')].find((x) => /^Yes|Trust/.test(x.textContent.trim()))");
  else {
    await click("[...document.querySelectorAll('.statusbar-item a')].find((x) => /Restricted Mode/.test(x.textContent))");
    await until(() => run("!!document.querySelector('.workspace-trust-editor')"), 5000);
    await sleep(500);
    await click("[...document.querySelectorAll('.workspace-trust-editor .monaco-button')].find((x) => /^Trust/.test(x.textContent.trim()))");
  }
  const trusted = await until(() => run("![...document.querySelectorAll('.statusbar-item')].some((x) => /Restricted/.test(x.textContent))"), 8000);
  check('the folder can be trusted', trusted, String(trusted));
  await until(() => run("[...document.querySelectorAll('.activitybar .action-label')].some((x) => /EDGEwave/.test(x.getAttribute('aria-label') ?? ''))"), 15000);
  await sleep(3000);
  const text = JSON.parse(await run(`JSON.stringify({ title: document.title, background: getComputedStyle(document.querySelector('.monaco-workbench')).backgroundColor, bar: [...document.querySelectorAll('.activitybar .action-label')].map((x) => x.getAttribute('aria-label')).filter(Boolean), status: [...document.querySelectorAll('.statusbar-item')].map((x) => x.textContent.trim()).filter(Boolean), explorer: document.querySelector('.explorer-folders-view')?.innerText })`));
  check("EDGEkit's name and theme", /EDGEkit/.test(text.title) && text.background === 'rgb(8, 9, 13)', `title "${text.title}", background ${text.background} (the HUD theme's is rgb(8, 9, 13))`);
  check('the PC\'s folder', /hello\.txt/.test(text.explorer ?? ''), JSON.stringify(text.explorer));
  check('the EDGE tools are there', ['REDcode', 'EDGEdeck', 'EDGEmat', 'EDGEwave'].every((n) => text.bar.some((x) => x.includes(n))), text.bar.join(' | '));
  check('no Copilot or chat', !text.bar.concat(text.status).some((x) => /copilot|chat/i.test(x)), text.status.join(' | '));
  await shot('r0-1.png');

  const key = async (k, code, modifiers = 0) => { for (const type of ['rawKeyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: code, modifiers }); };
  await key('F1', 112);
  await until(() => run(`document.querySelector('.quick-input-widget')?.style.display !== 'none' && !!document.querySelector('.quick-input-widget input')`), 5000);
  await send('Input.insertText', { text: 'EDGEdeck: Open' });
  await sleep(1500);
  const rows = JSON.parse(await run(`JSON.stringify([...document.querySelectorAll('.quick-input-list .monaco-list-row')].map((x) => x.getAttribute('aria-label')))`));
  await key('Enter', 13);
  const webview = await until(async () => {
    for (const s of sessions) {
      const v = await run(`(() => { const d = document.getElementById('active-frame')?.contentDocument; return d?.body?.innerText?.trim() ? JSON.stringify({ origin: location.origin, cookies: document.cookie.length + d.cookie.length, text: d.body.innerText.replace(/\\s+/g, ' ').slice(0, 200) }) : null; })()`, s).catch(() => null);
      if (v && /EDGEDECK|loadout/i.test(v)) return JSON.parse(v);
    }
    return null;
  }, 25000);
  check("EDGEdeck's page, from the PC's second address", local ? /^http:\/\/[a-z0-9]{52}\.e[0-9a-f]{24}\.localhost:/.test(webview?.origin ?? '') : webview?.origin === `https://${TUNNEL[1]}`, webview ? JSON.stringify(webview) : `not shown; the palette had ${rows.slice(0, 4).join(' ; ')}`);
  check("an extension's page cannot read the editor's key", webview?.cookies === 0, `${webview?.cookies ?? '?'} characters of cookies in the page`);
  await sleep(1000); await shot('r0-2.png');
  const outside = [...hosts].filter(([h]) => ![...TUNNEL, LOADER].includes(h) && !/\.localhost:\d+$/.test(h));
  check("no request to Microsoft's servers", !outside.some(([h]) => /vscode-cdn|microsoft|visualstudio|msecnd|azure/i.test(h)), `other places asked: ${outside.map(([h, p]) => h + p).join(', ') || 'none'}`);
  const broken = errors.filter((x) => /Activating extension .* failed/.test(x));
  check('every extension starts', !broken.length, broken.join('; ') || 'no failure in the console');
  console.log(`console errors (${errors.length}): ${[...new Set(errors)].slice(0, 8).join('\n  ')}`);

  if (!local) {
    const known = heard.state.devices[0].id;
    tell({ t: 'disconnect', id: known });
    check('Disconnect: the PC drops it at once', await until(() => !heard.state.devices[0].live && !heard.state.devices[0].signedIn, 4000), JSON.stringify(heard.state.devices.map((d) => [d.name, d.live])));
    await sleep(500);
    await go(`${origin}/`);
    check('and the page is gone for it', /^Not found\.$/.test(await until(() => run('document.body?.innerText'), 5000)), await run('document.body?.innerText'));
    delete heard.code; delete heard.pending; tell({ t: 'code' });
    await connect((await until(() => heard.code, 5000)).link);
    check('a known device comes back without Allow', await until(workbench, 45000) && !heard.pending?.id, `pending: ${JSON.stringify(heard.pending ?? null)}`);
    tell({ t: 'forget', id: known });
    await until(() => !heard.state.devices.length, 4000);
    delete heard.pending; delete heard.code; tell({ t: 'code' });
    await connect((await until(() => heard.code, 5000)).link);
    check('a removed device has to be allowed again', await until(() => heard.pending?.id, 8000), `pending: ${heard.pending?.name}`);
  }
  // Every process below the agent, by id and start time, then which of them are still there.
  const processes = () => JSON.parse(execFileSync('powershell', ['-NoProfile', '-Command', 'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,@{n="Start";e={$_.CreationDate.Ticks}} | ConvertTo-Json -Compress'], { encoding: 'utf8', maxBuffer: 1 << 26 }));
  const all = processes();
  const below = new Set([agent.pid]);
  for (let size = 0; size !== below.size;) { size = below.size; for (const p of all) if (below.has(p.ParentProcessId)) below.add(p.ProcessId); }
  const mine = all.filter((p) => below.has(p.ProcessId));
  tell({ t: 'off' });
  await until(() => agent.exitCode !== null, 5000);
  await sleep(3000);
  const left = processes().filter((p) => mine.some((m) => m.ProcessId === p.ProcessId && m.Start === p.Start));
  const open = execFileSync('netstat', ['-ano'], { encoding: 'utf8' }).split('\n').filter((l) => /LISTENING/.test(l) && ports.some((p) => l.includes(`:${p} `)));
  if (real) { const gone = await until(() => fetch(`https://${TUNNEL[0]}/`).then((r) => r.status >= 500 && `answers ${r.status} from Cloudflare`, (e) => e.cause?.code ?? 'no answer'), 10000); check('the public address is dead', !!gone, gone); }
  check('Off: nothing is left running or listening', agent.exitCode === 0 && mine.length > 2 && !left.length && !open.length, `${mine.length} processes before (${[...new Set(mine.map((p) => p.Name))].join(', ')}), ${left.length} after${left.length ? `: ${left.map((p) => p.Name).join(', ')}` : ''}; ${open.length} ports open`);
} catch (e) { check('the run', false, `${e.stack}\n${trouble.slice(-800)}`); } finally {
  chrome?.kill();
  if (agent.exitCode === null) try { execFileSync('taskkill', ['/PID', String(agent.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* it ended meanwhile */ }
  console.log(`${results.filter(Boolean).length} of ${results.length} passed in ${seconds()}`);
  process.exit(results.every(Boolean) ? 0 : 1);
}
