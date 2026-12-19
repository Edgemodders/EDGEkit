// Remote control's agent (design, "Remote control", "R1 as built"): owns the server, the gatekeeper, the tunnels and
// pairing. The tray program starts it when the player turns Remote control on, with the server's own node.exe, and
// talks to it in lines of JSON. When its input closes (the tray is gone), it stops everything.
//   node agent.mjs <server folder> [--data <folder>] [--settings <desktop settings.json>] [--folder <dir>] [--local]
// In:  { t: 'code' } a new QR code; { t: 'decide', id, yes }; { t: 'local' } open in this PC's browser;
//      { t: 'disconnect', id }; { t: 'forget', id }; { t: 'off' }
// Out: { t: 'state', status, text, devices: [{ id, name, lastSeen, signedIn, live }] } (this PC's own browser has the
//      id 'local'); { t: 'entered', name } each time someone signs in; { t: 'pending', id, code, name } or
//      { t: 'pending', id: null }; { t: 'code', link, rows, seconds }; { t: 'open', url }; { t: 'problem', text };
//      { t: 'log', text }
// --local: no tunnel, this PC only. --test-tunnel <workbench host>,<webviews host>: stands in for the tunnels in tests.
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import qrcode from 'qrcode-generator';
import { Devices, KEY_MS } from './devices.mjs';
import { startGate } from './gate.mjs';
import { startServer } from './server.mjs';
import { desktopSettings } from './settings.mjs';
import { fetchCloudflared, findCloudflared, openTunnel } from './tunnel.mjs';

export const LOADER = 'https://remote.edgemodders.ai';

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i < 0 ? fallback : args[i + 1]; };
const server = resolve(args[0]);
const data = resolve(opt('data', join(homedir(), '.edgekit-server')));
const localOnly = args.includes('--local');
const testTunnel = opt('test-tunnel')?.split(',').map((h) => `https://${h}`);
const loaderOrigin = opt('loader', LOADER);

const say = (msg) => process.stdout.write(`${JSON.stringify(msg)}\n`);
const log = (text) => say({ t: 'log', text });

let status = 'starting';
let text = 'Starting...';
let gate = null;
let running = null;
let tunnels = [];
let address = null;
let stopping = false;

const devices = new Devices({ dataDir: join(data, 'remote'), onChange: () => { pendingChanged(); changed(); }, onProblem: (text) => say({ t: 'problem', text }) });
function pendingChanged() {
  const p = devices.pending;
  say(p ? { t: 'pending', id: p.id, code: p.code, name: p.name } : { t: 'pending', id: null });
}
function changed() {
  const on = new Map((gate?.signedIn() ?? []).map((d) => [d.id, d]));
  const here = on.has('local') ? [{ id: 'local', name: "This PC's browser", lastSeen: new Date().toISOString() }] : [];
  say({ t: 'state', status, text, devices: [...here, ...devices.saved].map((d) => ({ id: d.id, name: d.name, lastSeen: d.lastSeen, signedIn: on.has(d.id), live: on.get(d.id)?.live === true })) });
}
const now = (s, t) => { status = s; text = t; changed(); };

function stop(why) {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(0), 200); // first: whatever fails below, it ends
  for (const step of [() => devices.close(), () => gate?.stop(), ...tunnels.map((t) => () => t.stop()), () => running?.stop(), () => now('off', why ?? 'Off')]) {
    try { step(); } catch (err) { try { log(err.message); } catch { /* the tray is gone */ } }
  }
}

async function openTunnels() {
  if (testTunnel) return testTunnel;
  let exe = findCloudflared(data);
  if (!exe) {
    now('starting', 'Getting the tunnel program from Cloudflare (53 MB, the first time only)...');
    exe = await fetchCloudflared(data, (got, all) => { text = `Getting the tunnel program from Cloudflare: ${Math.round((got / all) * 100)}%`; changed(); });
  }
  now('starting', 'Opening a private address...');
  const onEnd = (why) => stop(why); // a new address needs a new code anyway
  // One after the other: if the second fails, the first is closed by stop().
  for (const port of [gate.ports.workbench, gate.ports.webviews]) tunnels.push(await openTunnel(exe, port, { onEnd, log }));
  return tunnels.map((t) => t.origin);
}

function newCode() {
  if (!address) return;
  const label = /^https:\/\/([a-z0-9-]+)\.trycloudflare\.com$/.exec(address)?.[1];
  if (!label) return log('The tunnel address is not of the expected kind.');
  const key = devices.newKey();
  const link = `${loaderOrigin}/#${label}.${key.value}`;
  const qr = qrcode(0, 'M');
  qr.addData(link);
  qr.make();
  const n = qr.getModuleCount();
  say({ t: 'code', link, seconds: KEY_MS / 1000, rows: Array.from({ length: n }, (_, r) => Array.from({ length: n }, (__, c) => (qr.isDark(r, c) ? '1' : '0')).join('')) });
}

createInterface({ input: process.stdin }).on('line', (line) => {
  let m;
  try { m = JSON.parse(line); } catch { return; }
  if (m.t === 'off') stop();
  else if (m.t === 'decide') devices.decide(m.id, m.yes);
  else if (m.t === 'code') newCode();
  else if (m.t === 'local' && gate) say({ t: 'open', url: gate.localLink() });
  else if (m.t === 'disconnect') gate?.disconnect(m.id);
  else if (m.t === 'forget') { gate?.disconnect(m.id); devices.forget(m.id); gate?.disconnect(m.id); }
}).on('close', () => stop());

// Anything unforeseen ends it: off, never half on.
process.on('uncaughtException', (err) => { log(err.stack); stop(`It stopped by itself: ${err.message}`); });

try {
  changed();
  running = await startServer({ server, data, settings: opt('settings', desktopSettings()), folder: opt('folder'), onExit: () => stop("The editor's server stopped.") });
  gate = await startGate({ server, serverPort: running.port, serverToken: running.token, devices, loaderOrigin, onChange: changed, onEnter: (d) => say({ t: 'entered', name: d.name }), log, refusePause: Number(opt('refuse-pause', 1000)), port: Number(opt('port', 0)), webviewPort: Number(opt('webview-port', 0)) });
  if (localOnly) now('on', 'On, on this PC only');
  else {
    const [workbench, webviews] = await openTunnels();
    if (!stopping) {
      gate.setTunnel({ workbench, webviews });
      address = workbench;
      now('on', 'On');
    }
  }
} catch (err) {
  if (!stopping) stop(err.message);
}
