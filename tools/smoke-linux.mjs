// Installs the .deb on the workflow's runner, starts EDGEkit on a virtual screen, takes a picture of it,
// and uninstalls it (design, "Linux (proposed)", L2), so the package has been installed and started once
// before the owner's test. It does not replace that test: no desktop, no game, no sign-in.
//
//   node tools/smoke-linux.mjs
//
// Checked: the install adds no apt repository or signing key; the edgekit command and edgekit:// links are
// registered; a window opens and the extension host starts; the uninstall takes the command away and leaves
// a VS Code apt source alone (a stand-in file, as upstream's script would delete the real one).
// Needs Xvfb, ImageMagick (import) and xdg-utils. It installs packages with sudo, so it runs only in CI.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { checkout, linuxPackages, root } from './checkout.mjs';

if (!process.env.CI) throw new Error('smoke-linux.mjs installs and removes packages with sudo; it runs only in CI.');
const product = JSON.parse(readFileSync(join(checkout, 'product.json'), 'utf8'));
const { version } = JSON.parse(readFileSync(join(root, 'version.json'), 'utf8'));
const app = product.applicationName;
const out = join(root, 'build', 'linux-smoke');
mkdirSync(out, { recursive: true });
const run = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
const problems = [];
const check = (ok, what) => { console.log(`${ok ? 'ok   ' : 'FAIL '} ${what}`); if (!ok) problems.push(what); };

// Every apt source and key, with its size, before and after.
const aptState = () => ['/etc/apt/sources.list.d', '/etc/apt/trusted.gpg.d', '/etc/apt/keyrings', '/usr/share/keyrings']
  .flatMap((dir) => (existsSync(dir) ? readdirSync(dir).map((f) => `${dir}/${f} ${statSync(join(dir, f)).size}`) : [])).sort().join('\n');
const before = aptState();

const deb = join(linuxPackages, readdirSync(linuxPackages).find((f) => f.endsWith('.deb')));
execFileSync('sudo', ['apt-get', 'install', '-y', deb], { stdio: 'inherit' });
check(aptState() === before, 'the install adds no apt source or signing key');
check(run(app, '--version').split('\n')[0] === version, `${app} --version says ${version}`);
// A NODE_OPTIONS the app's Node does not take must not stop the command (the owner's laptop, 2026-12-15).
const odd = { ...process.env, NODE_OPTIONS: '--openssl-legacy-provider' };
let oddVersion = '';
try { oddVersion = execFileSync(app, ['--version'], { encoding: 'utf8', env: odd }).split('\n')[0]; } catch { /* reported below */ }
check(oddVersion === version, `${app} --version works with NODE_OPTIONS=--openssl-legacy-provider`);
check(run('xdg-mime','query', 'default', `x-scheme-handler/${product.urlProtocol}`).trim() === `${product.linuxDesktopName}.UrlHandler.desktop`, `${product.urlProtocol}:// links open EDGEkit`);
check(!run('bash', '-c', 'command -v copilot || true').includes('/usr/bin/copilot'), 'no copilot command');

// Start it, as a first launch, and look at it.
const display = ':97';
const xvfb = spawn('Xvfb', [display, '-screen', '0', '1440x900x24'], { stdio: 'ignore' });
await sleep(2000);
const data = mkdtempSync(join(tmpdir(), 'edgekit-data-'));
const env = { ...process.env, DISPLAY: display };
const editor = spawn(`/usr/share/${app}/${app}`, ['--user-data-dir', data, '--extensions-dir', mkdtempSync(join(tmpdir(), 'edgekit-ext-')), join(root, 'docs')], { env, stdio: 'ignore' });
let exited = null;
editor.on('exit', (code, signal) => { exited = signal ?? code; });
const logs = () => (existsSync(join(data, 'logs')) ? readdirSync(join(data, 'logs'), { recursive: true }).map(String) : []);
const started = () => logs().some((f) => f.endsWith('exthost.log'));
for (let i = 0; i < 60 && exited === null && !started(); i += 1) await sleep(1000);
await sleep(15000); // the window settles: theme, onboarding, built-in extensions
try {
  execFileSync('import', ['-window', 'root', join(out, 'edgekit.png')], { env, stdio: 'inherit' });
} catch (error) {
  problems.push(`no screenshot: ${error.message}`);
}
check(exited === null, `EDGEkit stays open${exited === null ? '' : ` (it exited: ${exited})`}`);
check(logs().some((f) => f.endsWith('renderer.log')), 'a window opened');
check(started(), 'the extension host started');
for (const f of logs().filter((name) => name.endsWith('.log'))) {
  const lines = readFileSync(join(data, 'logs', f), 'utf8').split('\n').filter((l) => /\[error\]/i.test(l));
  if (lines.length) console.log(`--- ${f}: ${lines.length} errors\n${lines.slice(0, 8).map((l) => l.slice(0, 300)).join('\n')}`);
}
editor.kill();
await sleep(3000);
xvfb.kill();

// Uninstall, with a stand-in for an installed VS Code's apt source.
const stand = '/etc/apt/sources.list.d/vscode.sources';
const ours = !existsSync(stand);
if (ours) {
  const file = join(tmpdir(), 'vscode.sources');
  writeFileSync(file, '# A stand-in for VS Code\'s apt source (tools/smoke-linux.mjs).\n');
  execFileSync('sudo', ['cp', file, stand]);
}
execFileSync('sudo', ['dpkg', '--purge', app], { stdio: 'inherit' });
check(existsSync(stand), "the uninstall leaves VS Code's apt source");
if (ours) execFileSync('sudo', ['rm', '-f', stand]);
check(aptState() === before, 'the uninstall changes no apt source or signing key');
check(!existsSync(`/usr/bin/${app}`) && !existsSync(`/usr/share/${app}/${app}`), 'the uninstall removes EDGEkit');

if (problems.length) {
  console.error(`The Linux smoke test failed:\n${problems.map((p) => `- ${p}`).join('\n')}`);
  process.exit(1);
}
console.log(`EDGEkit ${version} installs, starts and uninstalls from its .deb.`);
process.exit(0);
