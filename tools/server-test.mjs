// Remote control R0's test: the server in a headless Chrome on this PC, with scratch folders.
//   node tools/server-test.mjs <this repo> <server folder> <work folder>
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';

const [repo, server, work] = process.argv.slice(2);
const sleep = (ms) => new Promise((f) => setTimeout(f, ms));
const results = [];
const check = (what, ok, seen) => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${what}: ${seen}`); };
async function until(fn, ms = 20000) { const end = Date.now() + ms; let v; while (Date.now() < end) { try { v = await fn(); if (v) return v; } catch { /* not yet */ } await sleep(200); } return v; }

for (const d of ['project', 'library', 'game/bin/x64']) mkdirSync(join(work, d), { recursive: true });
for (const d of ['data', 'chrome']) rmSync(join(work, d), { recursive: true, force: true });
writeFileSync(join(work, 'project', 'hello.txt'), 'hello from the PC\n');
const desktop = join(work, 'desktop-settings.json');
writeFileSync(desktop, `{ // the desktop's\n  "edgedeck.libraryPath": ${JSON.stringify(join(work, 'library'))},\n  "edgedeck.gamePath": ${JSON.stringify(join(work, 'game'))},\n  "editor.fontSize": 22,\n}`);

const started = Date.now();
const host = spawn(process.execPath, [join(repo, 'remote/start.mjs'), server, '--data', join(work, 'data'), '--settings', desktop, '--folder', join(work, 'project')], { stdio: ['ignore', 'pipe', 'pipe'] });
let out = '';
host.stdout.on('data', (d) => { out += d; }); host.stderr.on('data', (d) => { out += d; });
let chrome;
try {
  const url = await until(() => /open: (\S+)/.exec(out)?.[1], 30000);
  if (!url) throw new Error(`not started: ${out.slice(-600)}`);
  const origin = new URL(url).origin;
  const webviews = /webviews: (\S+)/.exec(out)[1];
  check('the server starts', true, `${((Date.now() - started) / 1000).toFixed(1)} s; ${/settings from.*/.exec(out)[0]}`);

  const raw = (o, path, headers = {}) => new Promise((done) => { const u = new URL(o); request({ host: '127.0.0.1', port: u.port, path, headers }, (r) => { r.resume(); done(r.statusCode); }).on('error', () => done('refused')).end(); });
  const codes = [await raw(origin, '/'), await raw(origin, '/', { host: 'evil.example' }), await raw(webviews, '/index.html', { host: 'evil.example' }), await raw(webviews, '/../product.json', { host: new URL(webviews).host })];
  check('no token, or another name, gets nothing', codes[0] === 403 && codes[1] === 403 && codes[2] === 403 && codes[3] === 404, codes.join(', '));
  const listening = execFileSync('netstat', ['-ano'], { encoding: 'utf8' }).split('\n').filter((l) => /LISTENING/.test(l) && [new URL(origin).port, new URL(webviews).port].some((p) => l.includes(`:${p} `)));
  check('only this PC can reach it', listening.length === 2 && listening.every((l) => l.includes('127.0.0.1:')), listening.map((l) => l.trim().split(/\s+/)[1]).join(', '));

  const debug = 9351;
  chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${debug}`, `--user-data-dir=${join(work, 'chrome')}`, '--no-first-run', '--disable-background-networking', '--window-size=1500,950', 'about:blank'], { stdio: 'ignore' });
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
  const run = async (expression, s) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, s)).result.value;
  const shot = async (name) => writeFileSync(join(work, name), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  await send('Page.navigate', { url });
  const ready = await until(() => run(`!!document.querySelector('.monaco-workbench .activitybar .action-label')`), 45000);
  check('the workbench opens in the browser', ready, `after ${((Date.now() - started) / 1000).toFixed(0)} s, at ${await run('location.href')}`);
  await sleep(2000); // upstream never asks about trust by itself (its default): Restricted Mode, with a button in the status bar
  const click = async (js) => { const p = JSON.parse(await run(`(() => { const e = ${js}; if (!e) return 'null'; const r = e.getBoundingClientRect(); return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2 }); })()`)); if (!p) return false; for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 }); return true; };
  const dialog = await run("document.querySelector('.monaco-dialog-box')?.innerText");
  console.log(`at the start: ${dialog ? 'asked: ' + dialog.replace(/\\s+/g, ' ').slice(0, 160) : 'no trust question'}`);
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
      const v = await run(`(() => { const d = document.getElementById('active-frame')?.contentDocument; return d?.body?.innerText?.trim() ? JSON.stringify({ origin: location.origin, cookies: document.cookie.length + d.cookie.length, text: d.body.innerText.replace(/\\s+/g, ' ').slice(0, 260) }) : null; })()`, s).catch(() => null);
      if (v && /EDGEDECK|loadout/i.test(v)) return JSON.parse(v);
    }
    return null;
  }, 25000);
  check("EDGEdeck's page, from the PC's second address", webview?.origin === webviews, webview ? JSON.stringify(webview) : `not shown; the palette had ${rows.slice(0, 4).join(' ; ')}`);
  check("an extension's page cannot read the editor's key", webview?.cookies === 0 && /vscode-tkn/.test(await run('document.cookie')), `${webview?.cookies ?? '?'} characters of cookies in the page; the editor has its own`);
  await sleep(1000); await shot('r0-2.png');
  const outside = [...hosts].filter(([h]) => !h.startsWith('127.0.0.1'));
  check("no request to Microsoft's servers", !outside.some(([h]) => /vscode-cdn|microsoft|visualstudio|msecnd|azure/i.test(h)), `outside this PC: ${outside.map(([h, p]) => h + p).join(', ') || 'nothing'}`);
  const broken = errors.filter((x) => /Activating extension .* failed/.test(x));
  check('every extension starts', !broken.length, broken.join('; ') || 'no failure in the console');
  console.log(`console errors (${errors.length}): ${[...new Set(errors)].slice(0, 8).join('\n  ')}`);
} catch (e) { check('the run', false, e.stack); } finally {
  chrome?.kill();
  execFileSync('taskkill', ['/PID', String(host.pid), '/T', '/F'], { stdio: 'ignore' });
  console.log(`${results.filter(Boolean).length} of ${results.length} passed`);
  process.exit(0);
}
