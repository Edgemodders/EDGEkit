// Builds EDGEkit Remote's tray program with the C# compiler Windows has (.NET Framework 4.x), and puts the agent's
// files beside it. The server goes in <out>/server (build.ps1 -Server makes it).
//   node tools/build-tray.mjs <out folder> [tunnels | test | test-here]   (the test kinds take --server and --agent-args,
//   for tray-test.mjs only)
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = dirname(dirname(fileURLToPath(import.meta.url)));
const out = resolve(process.argv[2] ?? join(repo, 'build', 'EDGEkitRemote'));
const remote = join(repo, 'remote');
const csc = join(process.env.WINDIR ?? 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
mkdirSync(out, { recursive: true });
// The kind: (none) the released one, this PC only (the owner, 2027-01-01: no tunnels until R1's test from another device
// has passed); tunnels: released, with other devices; test: tunnels and the test options (tray-test.mjs); test-here: this
// PC only with the test options (tray-test.mjs --here-only).
const kind = process.argv[3] ?? '';
const defines = { '': [], tunnels: ['TUNNELS'], test: ['TEST', 'TUNNELS'], 'test-here': ['TEST'] }[kind];
if (!defines) throw new Error(`Unknown kind ${kind}: tunnels, test or test-here`);
execFileSync(csc, ['/nologo', '/target:winexe', '/optimize+', '/warnaserror+', '/codepage:65001', `/out:${join(out, 'EDGEkitRemote.exe')}`, ...(defines.length ? [`/define:${defines.join(';')}`] : []),
  `/win32icon:${join(repo, 'product', 'win32', 'code.ico')}`, `/win32manifest:${join(remote, 'tray', 'app.manifest')}`,
  '/r:System.dll', '/r:System.Core.dll', '/r:System.Drawing.dll', '/r:System.Windows.Forms.dll', '/r:System.Web.Extensions.dll', join(remote, 'tray', 'Tray.cs')], { stdio: 'inherit' });
for (const f of ['agent.mjs', 'devices.mjs', 'gate.mjs', 'server.mjs', 'settings.mjs', 'tunnel.mjs', 'webviews.mjs', 'package.json']) cpSync(join(remote, f), join(out, f));
const qr = join(remote, 'node_modules', 'qrcode-generator');
if (!existsSync(qr)) throw new Error('First: npm ci in remote/');
for (const f of ['package.json', 'dist/qrcode.mjs']) cpSync(join(qr, f), join(out, 'node_modules', 'qrcode-generator', f));
// Its package brings no license file: the notice is from the top of its own source.
writeFileSync(join(out, 'ThirdPartyNotices.txt'), `EDGEkit Remote uses:

qrcode-generator 2.0.4, https://github.com/kazuhikoarase/qrcode-generator
Copyright (c) 2009 Kazuhiko Arase. MIT License:

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

The word "QR Code" is a registered trademark of DENSO WAVE INCORPORATED.

cloudflared, Cloudflare's tunnel program (Apache License 2.0), is not in this folder: EDGEkit Remote downloads it from Cloudflare's GitHub page the first time it is turned on.
The editor's own notices are in server.
`);
console.log(`EDGEkit Remote: ${out}`);
