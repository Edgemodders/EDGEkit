// Checks the last build before it ships (design, "Release pipeline"): the app is EDGEkit at
// version.json's version, built from this commit, with every built-in extension at the version
// extensions.json pins, its notices, no Copilot, and the installer beside it.
//
//   node tools/check-build.mjs
//
// The release workflow runs it after the build; it works the same on a PC after tools/build.ps1, or on
// Linux after tools/build-linux.mjs, where it checks the .deb, .rpm and .tar.gz instead of the installer.
// A Linux build may leave out an extension released with no Linux build (bundle.mjs, missing.json): it is
// listed, not a failure. Pins taken from a file (bundle.mjs --vsix) are listed too.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { appResources, checkout, linuxPackages, platform, root } from './checkout.mjs';

const json = (...p) => JSON.parse(readFileSync(join(...p), 'utf8'));
const app = appResources();
const problems = [];
const check = (ok, problem) => { if (!ok) problems.push(problem); };

const product = json(app, 'product.json');
const { version } = json(root, 'version.json');
const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
check(product.nameShort === 'EDGEkit', `The app is "${product.nameShort}", not EDGEkit.`);
check(json(app, 'package.json').version === version, `The app is version ${json(app, 'package.json').version}, version.json says ${version}.`);
check(product.commit === head, `The app is from commit ${product.commit?.slice(0, 7)}, this repo is at ${head.slice(0, 7)}.`);

// What bundle.mjs left out (Linux only) or took from a file (--vsix).
const bundled = join(checkout, '.build', 'edgekit', 'missing.json');
const { missing = [], fromFile = [] } = existsSync(bundled) ? json(bundled) : {};
const leftOut = new Set(missing.map((m) => m.id));
const fileIds = new Set(fromFile.map((f) => f.id));
check(platform !== 'win32' || !leftOut.size, `The Windows build left out ${[...leftOut].join(', ')}.`);
check(platform !== 'win32' || !fileIds.size, `The Windows build took ${[...fileIds].join(', ')} from a file (--vsix), not Open VSX.`);

const { extensions } = json(root, 'extensions.json');
for (const e of extensions.filter((x) => x.builtIn && x.version)) {
  if (leftOut.has(e.id)) { console.log(`left out ${e.id} ${e.version}: no ${platform}-x64 build on Open VSX yet`); continue; }
  const manifest = join(app, 'extensions', e.id, 'package.json');
  if (!existsSync(manifest)) { problems.push(`${e.id} is not in the app.`); continue; }
  const have = json(manifest).version;
  if (fileIds.has(e.id)) { console.log(`file  ${e.id} ${have} (--vsix ${fromFile.find((f) => f.id === e.id).file}; extensions.json pins ${e.version})`); continue; }
  check(have === e.version, `${e.id} is ${have} in the app; extensions.json pins ${e.version}.`);
  if (have === e.version) console.log(`ok    ${e.id} ${have}`);
}
check(existsSync(join(app, 'ThirdPartyNotices-EDGEkit.txt')), 'ThirdPartyNotices-EDGEkit.txt is not in the app.');
check(!existsSync(join(app, 'extensions', 'copilot')), 'Copilot is in the app.');
if (platform === 'win32') {
  check(existsSync(join(checkout, '.build', 'win32-x64', 'user-setup', 'EDGEkitSetup.exe')), 'There is no EDGEkitSetup.exe.');
} else {
  const files = existsSync(linuxPackages) ? readdirSync(linuxPackages) : [];
  for (const [kind, end] of [['.deb', '.deb'], ['.rpm', '.rpm'], ['.tar.gz', '-linux-x64.tar.gz']]) {
    const found = files.filter((f) => f.endsWith(end));
    check(found.length === 1, `build/linux-packages has ${found.length} ${kind} files, not one.`);
    if (found.length === 1) console.log(`ok    ${found[0]}`);
  }
}

if (problems.length) {
  console.error(`The build is not ready to ship:\n${problems.map((p) => `- ${p}`).join('\n')}`);
  process.exit(1);
}
console.log(`EDGEkit ${version} for ${platform}-x64 (${head.slice(0, 7)}): the build holds what extensions.json pins${leftOut.size ? `, less ${leftOut.size} with no ${platform}-x64 build yet` : ''}${fileIds.size ? `, with ${fileIds.size} from a file` : ''}.`);
