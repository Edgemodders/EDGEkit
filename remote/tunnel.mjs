// Cloudflare's cloudflared: fetched the first time Remote control is turned on, then one quick tunnel per address.
//
// The fetch and the ready check are copied from EDGEmobile's edgemobile/server/tunnel.mjs and keeper.mjs at ca17369
// (MIT). Its keeper is not: it exists because REDnode ends a mod without a last call, and here the agent owns the
// tunnels, and the tray's job object ends them with it.
//
// cloudflared is Cloudflare's (Apache-2.0). One pinned version, from Cloudflare's GitHub releases, checked against
// the SHA-256 pinned here and kept in <data>/cloudflared/<version>/. Checked again before each start.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import dns from 'node:dns/promises';
import { createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';

export const CLOUDFLARED = {
  version: '2026.10.6',
  sha256: 'd521b3bf68982165f0d06d76732f22d9a105ef057ff3ae4c0986f3a23190950f',
  size: 55390656,
  url: 'https://github.com/cloudflare/cloudflared/releases/download/2026.10.6/cloudflared-windows-amd64.exe',
};
const READY_MS = 45_000;
const URL_RE = /https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/; // not the API it asks for one

/** cloudflared.exe, if it is there and is the pinned one; else null. */
export function findCloudflared(data) {
  const exe = join(data, 'cloudflared', CLOUDFLARED.version, 'cloudflared.exe');
  return existsSync(exe) && createHash('sha256').update(readFileSync(exe)).digest('hex') === CLOUDFLARED.sha256 ? exe : null;
}

/** Downloads and checks it. onProgress gets (received, total). */
export async function fetchCloudflared(data, onProgress = () => {}) {
  const root = join(data, 'cloudflared');
  const dir = join(root, CLOUDFLARED.version);
  const part = join(root, `cloudflared-${CLOUDFLARED.version}.part`);
  mkdirSync(root, { recursive: true });
  try {
    const res = await fetch(CLOUDFLARED.url);
    if (!res.ok || !res.body) throw new Error(`GitHub answered ${res.status}`);
    const hash = createHash('sha256');
    let received = 0;
    let last = 0;
    await pipeline(res.body, async function* (chunks) {
      for await (const chunk of chunks) {
        received += chunk.length;
        if (received > CLOUDFLARED.size) throw new Error('the download is larger than the version pinned in EDGEkit, so it was not kept');
        hash.update(chunk);
        if (Date.now() - last > 250) { last = Date.now(); onProgress(received, CLOUDFLARED.size); }
        yield chunk;
      }
    }, createWriteStream(part));
    if (hash.digest('hex') !== CLOUDFLARED.sha256) throw new Error('the download did not match the checksum pinned in EDGEkit, so it was not kept');
    mkdirSync(dir, { recursive: true });
    renameSync(part, join(dir, 'cloudflared.exe'));
  } finally {
    rmSync(part, { force: true });
  }
  for (const d of readdirSync(root)) if (/^\d{4}\.\d+\.\d+$/.test(d) && d !== CLOUDFLARED.version) rmSync(join(root, d), { recursive: true, force: true });
  const exe = findCloudflared(data);
  if (!exe) throw new Error('cloudflared was not kept (an antivirus may have taken it)');
  return exe;
}

const freePort = () => new Promise((done, fail) => {
  const s = net.createServer();
  s.once('error', fail);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)); });
});

// A device that asks for the new name before it is published is told "not found", and its resolver remembers that
// for 60 s. So the name is looked up at trycloudflare.com's own name servers, which keep no cache.
async function nameServers() {
  try {
    const names = await dns.resolveNs('trycloudflare.com');
    const ips = (await Promise.all(names.map((n) => dns.resolve4(n).catch(() => [])))).flat();
    if (!ips.length) return null;
    const resolver = new dns.Resolver({ timeout: 2000, tries: 1 });
    resolver.setServers(ips);
    return resolver;
  } catch {
    return null;
  }
}

/** Opens a tunnel to a port here. Resolves with { origin, stop } when its address answers; onEnd if it stops by itself. */
export async function openTunnel(exe, port, { onEnd = () => {}, log = () => {} } = {}) {
  const metrics = await freePort();
  // Its own empty settings file: a player's cloudflared settings are for their own tunnels, never for this one.
  const config = join(dirname(dirname(exe)), 'edgekit.yml');
  writeFileSync(config, '');
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^TUNNEL_/i.test(k)));
  const child = spawn(exe, ['tunnel', '--config', config, '--no-autoupdate', '--metrics', `127.0.0.1:${metrics}`, '--url', `http://127.0.0.1:${port}`], { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  process.once('exit', () => child.kill()); // also when we are stopped while it connects
  let stopping = false;
  let ended = null;
  let seen = '';
  const stop = () => { stopping = true; child.kill(); };
  const read = (d) => { seen = (seen + d).slice(-8000); };
  child.stdout.on('data', read);
  child.stderr.on('data', read);
  child.once('error', (err) => { ended = `cloudflared did not start: ${err.message}`; });
  child.once('exit', (code) => {
    ended ??= /forbidden by its access permissions/i.test(seen)
      ? 'Windows blocked cloudflared, most likely a firewall. If yours asked about cloudflared, allow it and try again.'
      : `The tunnel stopped (code ${code}).`;
    if (!stopping) onEnd(ended);
  });
  const until = Date.now() + READY_MS;
  const servers = await nameServers();
  let connected = 0;
  while (!ended && Date.now() < until) {
    const url = URL_RE.exec(seen)?.[0];
    try {
      if (url && !connected && (await fetch(`http://127.0.0.1:${metrics}/ready`)).ok) connected = Date.now();
      if (connected && (servers ? (await servers.resolve4(new URL(url).host)).length : Date.now() - connected > 5000)) { log(`tunnel ready: ${url}`); return { origin: url, stop }; }
    } catch { /* not listening, or not published yet */ }
    await new Promise((r) => setTimeout(r, 400));
  }
  stop();
  throw new Error(ended ?? 'The tunnel did not connect to Cloudflare in time.');
}
