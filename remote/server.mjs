// Starts the editor's server (vscode-reh-web-win32-x64) on 127.0.0.1, with its own folders and a new token.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { copySettings } from './settings.mjs';

/** Resolves with { port, token, copied, stop } once it listens. onExit is called if it stops by itself. */
export async function startServer({ server, data, settings, folder, onExit = () => {} }) {
  mkdirSync(data, { recursive: true });
  const copied = copySettings(settings, join(data, 'data', 'Machine', 'settings.json'));
  // In a file, not on the command line, where any program could read it; the server reads it as it starts.
  const token = randomBytes(32).toString('base64url');
  const tokenFile = join(data, 'token');
  writeFileSync(tokenFile, token, { mode: 0o600 });
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(VSCODE_|ELECTRON_|EDGEGUIDE_)/.test(k)));
  const child = spawn(join(server, 'node.exe'), [join(server, 'out', 'server-main.js'), '--host', '127.0.0.1', '--port', '0',
    '--connection-token-file', tokenFile, '--server-data-dir', data, '--accept-server-license-terms', '--telemetry-level', 'off',
    ...(folder ? ['--default-folder', resolve(folder)] : [])], { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  process.once('exit', () => child.kill()); // also when we are stopped while it starts
  let stopping = false;
  let said = '';
  const port = await new Promise((done, fail) => {
    const read = (d) => {
      said = (said + d).slice(-4000);
      // "listening" comes first, before it has read the token file; only then is it safe to delete that.
      const m = /Extension host agent listening on (\d+)[\s\S]*Extension host agent started/.exec(said);
      if (m) done(Number(m[1]));
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    setTimeout(() => fail(new Error("The editor's server did not start in time.")), 60_000).unref();
    child.once('error', fail);
    child.once('exit', (code) => fail(new Error(`The editor's server stopped (${code}): ${said.slice(-600)}`)));
  }).finally(() => rmSync(tokenFile, { force: true }));
  child.once('exit', (code) => { if (!stopping) onExit(code); });
  return { port, token, copied, stop: () => { stopping = true; child.kill(); } };
}
