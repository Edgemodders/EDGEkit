// Reads the finished .deb and .rpm (build/linux-packages) before anyone installs them (design, "Linux
// (proposed)", L2): they must say EDGEkit and Edgemodders, carry EDGEkit's icon and links, and have
// nothing about Microsoft's apt repository, its signing key, the Copilot command or VS Code's names.
//
//   node tools/check-linux-packages.mjs
//
// Needs dpkg-deb and rpm. It installs nothing; tools/smoke-linux.mjs does that, on the workflow's runner.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkout, linuxPackages, root } from './checkout.mjs';

const product = JSON.parse(readFileSync(join(checkout, 'product.json'), 'utf8'));
const { version } = JSON.parse(readFileSync(join(root, 'version.json'), 'utf8'));
const { applicationName: app, linuxDesktopName: desktop, linuxIconName: icon, urlProtocol } = product;
const run = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const one = (end) => {
  const found = readdirSync(linuxPackages).filter((f) => f.endsWith(end));
  if (found.length !== 1) throw new Error(`Expected one ${end} in ${linuxPackages}, found ${found.length}.`);
  return join(linuxPackages, found[0]);
};
const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

const problems = [];
const check = (ok, problem) => { if (!ok) problems.push(problem); };
// Upstream's copyright line stays in the scripts (its license asks for it), so "Microsoft" alone is fine.
const FORBIDDEN = /packages\.microsoft\.com|microsoft\.gpg|microsoft-repo|vscode\.(list|sources)|vscode-linux@|copilot|visual[ -]?studio|VS ?Code/i;
const clean = (where, text) => {
  for (const line of text.split('\n')) if (FORBIDDEN.test(line)) problems.push(`${where}: ${line.trim().slice(0, 160)}`);
};

// The .deb: its control files, then the menu, link, appdata and icon files it installs.
const deb = one('.deb');
const work = mkdtempSync(join(tmpdir(), 'edgekit-deb-'));
try {
  run('dpkg-deb', '--control', deb, join(work, 'DEBIAN'));
  const control = readFileSync(join(work, 'DEBIAN', 'control'), 'utf8');
  console.log(control.replace(/^Depends:.*$/m, (l) => `${l.slice(0, 100)}...`));
  for (const f of readdirSync(join(work, 'DEBIAN'))) clean(`.deb ${f}`, readFileSync(join(work, 'DEBIAN', f), 'utf8'));
  check(/^Maintainer: Edgemodders /m.test(control), 'The .deb maintainer is not Edgemodders.');
  check(control.includes(`Package: ${app}\n`) && control.includes(`Version: ${version}-`), `The .deb is not ${app} ${version}.`);
  check(!existsSync(join(work, 'DEBIAN', 'templates')), 'The .deb still has install questions (DEBIAN/templates).');

  run('dpkg-deb', '--extract', deb, join(work, 'files'));
  const share = join(work, 'files', 'usr', 'share');
  const texts = [`applications/${desktop}.desktop`, `applications/${desktop}.UrlHandler.desktop`, `appdata/${desktop}.appdata.xml`, `mime/packages/${app}-workspace.xml`];
  for (const name of texts) {
    if (!existsSync(join(share, name))) { problems.push(`The .deb has no ${name}.`); continue; }
    clean(`.deb ${name}`, readFileSync(join(share, name), 'utf8'));
  }
  const handler = join(share, texts[1]);
  check(existsSync(handler) && readFileSync(handler, 'utf8').includes(`MimeType=x-scheme-handler/${urlProtocol};`), `The .deb does not take ${urlProtocol}:// links.`);
  // Never nxm:// on its own: EDGEdeck asks first (design, "Linux (proposed)").
  for (const f of readdirSync(join(share, 'applications'))) {
    check(!readFileSync(join(share, 'applications', f), 'utf8').includes('x-scheme-handler/nxm'), `${f} takes nxm:// links by itself.`);
  }
  for (const file of [join(share, 'pixmaps', `${icon}.png`), join(share, app, 'resources', 'app', 'resources', 'linux', 'code.png')]) {
    check(existsSync(file) && sha256(file) === sha256(join(root, 'product', 'linux', 'edgekit.png')), `${file.slice(work.length)} is not EDGEkit's icon.`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

// The .rpm: what it says it is, and its scripts.
const rpm = one('.rpm');
const info = run('rpm', '-qp', '--info', rpm);
console.log(info);
clean('.rpm info', info);
clean('.rpm scripts', run('rpm', '-qp', '--scripts', rpm));
check(/^Vendor\s*: Edgemodders$/m.test(info), 'The .rpm vendor is not Edgemodders.');
const files = run('rpm', '-qpl', rpm);
check(files.includes(`/usr/share/applications/${desktop}.desktop\n`), `The .rpm has no ${desktop}.desktop.`);

if (problems.length) {
  console.error(`The Linux packages are not ready:\n${problems.map((p) => `- ${p}`).join('\n')}`);
  process.exit(1);
}
console.log(`The .deb and .rpm of EDGEkit ${version} say EDGEkit and Edgemodders, and add no repository, key or other command.`);
