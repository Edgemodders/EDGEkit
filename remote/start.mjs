// Starts Remote control's server on this PC only, for R0 (design, "Remote control"): nothing is reachable from
// outside, and there is no tunnel, pairing or tray yet.
//   node remote/start.mjs <server folder> [--data <folder>] [--settings <desktop settings.json>] [--port <n>] [--folder <dir>]
// Prints the address to open, with the server's one-time token in it. Ctrl+C stops all of it.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { startFront } from './front.mjs';
import { copySettings, desktopSettings } from './settings.mjs';

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i < 0 ? fallback : args[i + 1]; };
if (!args[0] || args[0].startsWith('--')) throw new Error('Which server folder? (vscode-reh-web-win32-x64)');
const server = resolve(args[0]);
// Its own folders, so it never shares an extensions folder with the running desktop EDGEkit.
const data = resolve(opt('data', join(homedir(), '.edgekit-server')));
mkdirSync(data, { recursive: true });

const copied = copySettings(opt('settings', desktopSettings()), join(data, 'data', 'Machine', 'settings.json'));
console.log(`settings from the desktop EDGEkit: ${copied.join(', ') || 'none set'}`);

// In a file, not on the command line, where any program could read it.
const token = randomBytes(32).toString('base64url');
const tokenFile = join(data, 'token');
writeFileSync(tokenFile, token, { mode: 0o600 });

const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(VSCODE_|ELECTRON_|EDGEGUIDE_)/.test(k)));
const child = spawn(join(server, 'node.exe'), [join(server, 'out', 'server-main.js'), '--host', '127.0.0.1', '--port', '0',
  '--connection-token-file', tokenFile, '--server-data-dir', data, '--accept-server-license-terms', '--telemetry-level', 'off',
  ...(opt('folder') ? ['--default-folder', resolve(opt('folder'))] : [])], { env, stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
const serverPort = await new Promise((done, fail) => {
  let out = '';
  child.stdout.on('data', (d) => {
    out += d;
    const m = /Extension host agent listening on (\d+)/.exec(out);
    if (m) done(Number(m[1]));
  });
  child.once('exit', (code) => fail(new Error(`The server stopped (${code}): ${out.slice(-800)}`)));
});
const front = await startFront({ server, serverPort, port: Number(opt('port', 0)) });
console.log(`webviews: ${front.webviewOrigin}`);
console.log(`open: ${front.workbenchOrigin}/?tkn=${token}`);

const stop = () => { front.stop(); child.kill(); rmSync(tokenFile, { force: true }); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
child.once('exit', stop);
