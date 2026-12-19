// Checks Remote control's server after tools/build.ps1 -Server (design, "Remote control", R0): EDGEkit's name and
// version, every built-in extension at its pin, no Copilot, the webview page remote/webviews.mjs changes still as it
// expects, and its size, unpacked and by part.
//   node tools/check-server.mjs [folder]
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { webviewPage } from '../remote/webviews.mjs';
import { checkout, root } from './checkout.mjs';

const server = process.argv[2] ?? join(dirname(checkout), 'vscode-reh-web-win32-x64');
const json = (...p) => JSON.parse(readFileSync(join(...p), 'utf8'));
const problems = [];
const check = (ok, problem) => { if (!ok) problems.push(problem); };

const product = json(server, 'product.json');
const { version } = json(root, 'version.json');
check(product.nameShort === 'EDGEkit', `The server is "${product.nameShort}", not EDGEkit.`);
check(json(server, 'package.json').version === version, `The server is version ${json(server, 'package.json').version}, version.json says ${version}.`);
for (const e of json(root, 'extensions.json').extensions.filter((x) => x.builtIn && x.version)) {
  const manifest = join(server, 'extensions', e.id, 'package.json');
  if (!existsSync(manifest)) { problems.push(`${e.id} is not in the server.`); continue; }
  const have = json(manifest).version;
  check(have === e.version, `${e.id} is ${have} in the server; extensions.json pins ${e.version}.`);
  if (have === e.version) console.log(`ok    ${e.id} ${have}`);
}
check(!existsSync(join(server, 'extensions', 'copilot')), 'Copilot is in the server.');
// An extension that names a browser part must have it (tools/server-web-parts.mjs).
for (const name of readdirSync(join(server, 'extensions'))) {
  const manifest = join(server, 'extensions', name, 'package.json');
  const browser = existsSync(manifest) && json(manifest).browser;
  if (browser) check([browser, `${browser}.js`].some((f) => { const p = join(server, 'extensions', name, f); return existsSync(p) && statSync(p).isFile(); }), `${name} has no browser part (${browser}).`);
}
check(existsSync(join(server, 'node.exe')), 'There is no node.exe.');
try { webviewPage(server, 'http://127.0.0.1:1'); } catch (err) { problems.push(err.message); }

const size = (p) => { const s = statSync(p); return s.isDirectory() ? readdirSync(p).reduce((n, f) => n + size(join(p, f)), 0) : s.size; };
const mb = (n) => `${(n / 1024 / 1024).toFixed(0)} MB`;
console.log(`size  ${mb(size(server))} unpacked`);
for (const f of readdirSync(server)) { const n = size(join(server, f)); if (n > 5 * 1024 * 1024) console.log(`      ${f} ${mb(n)}`); }

if (problems.length) {
  console.error(`The server is not ready:\n${problems.map((p) => `- ${p}`).join('\n')}`);
  process.exit(1);
}
console.log(`EDGEkit ${version}'s server holds what extensions.json pins.`);
