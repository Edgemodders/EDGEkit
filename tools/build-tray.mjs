// Builds EDGEkit Remote's tray program with the C# compiler Windows has (.NET Framework 4.x), and puts the agent's
// files beside it. The server goes in <out>/server (build.ps1 -Server makes it).
//   node tools/build-tray.mjs <out folder> [test]   (test: takes --server and --agent-args, for tray-test.mjs only)
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = dirname(dirname(fileURLToPath(import.meta.url)));
const out = resolve(process.argv[2] ?? join(repo, 'build', 'EDGEkitRemote'));
const remote = join(repo, 'remote');
const csc = join(process.env.WINDIR ?? 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
mkdirSync(out, { recursive: true });
execFileSync(csc, ['/nologo', '/target:winexe', '/optimize+', '/warnaserror+', '/codepage:65001', `/out:${join(out, 'EDGEkitRemote.exe')}`, ...(process.argv[3] === 'test' ? ['/define:TEST'] : []),
  `/win32icon:${join(repo, 'product', 'win32', 'code.ico')}`, `/win32manifest:${join(remote, 'tray', 'app.manifest')}`,
  '/r:System.dll', '/r:System.Core.dll', '/r:System.Drawing.dll', '/r:System.Windows.Forms.dll', '/r:System.Web.Extensions.dll', join(remote, 'tray', 'Tray.cs')], { stdio: 'inherit' });
for (const f of ['agent.mjs', 'devices.mjs', 'gate.mjs', 'server.mjs', 'settings.mjs', 'tunnel.mjs', 'webviews.mjs', 'package.json']) cpSync(join(remote, f), join(out, f));
const qr = join(remote, 'node_modules', 'qrcode-generator');
if (!existsSync(qr)) throw new Error('First: npm ci in remote/');
for (const f of ['package.json', 'LICENSE', 'dist/qrcode.mjs']) if (existsSync(join(qr, f))) cpSync(join(qr, f), join(out, 'node_modules', 'qrcode-generator', f));
console.log(`EDGEkit Remote: ${out}`);
