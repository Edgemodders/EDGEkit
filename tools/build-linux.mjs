// Builds EDGEkit for Linux x64: fetch Code - OSS, bundle the EDGE extensions, brand it, take Copilot
// out, build the app, then the .deb, the .rpm and a .tar.gz (design, "Linux (proposed)", L1). The
// same steps as tools/build.ps1, which stays the Windows build, less nvm-windows, signtool and Inno Setup.
//
//   node tools/build-linux.mjs                 fetch upstream again, then build
//   node tools/build-linux.mjs --skip-fetch    reuse the checkout as it is
//   node tools/build-linux.mjs --fetch-only    fetch, and stop (the workflow reads the checkout's .nvmrc next)
//   node tools/build-linux.mjs --vsix <id>=<file> ...   passed on to bundle.mjs: that VSIX for that extension
//
// Needs Linux, Node at the checkout's .nvmrc, git, and upstream's build tools: a C++ compiler, the
// libx11, libxkbfile, libsecret and libkrb5 headers, and fakeroot, dpkg-dev and rpm for the packages
// (the workflow's ubuntu job installs them). The packages land in build/linux-packages. Nothing here
// is released: the linux branch only builds (design, "Linux (proposed)").
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { builtApp, checkout, linuxPackages, platform, root } from './checkout.mjs';

if (platform !== 'linux') throw new Error('build-linux.mjs builds on Linux; on Windows use tools/build.ps1.');
const args = process.argv.slice(2);
const skipFetch = args.includes('--skip-fetch');
const fetchOnly = args.includes('--fetch-only');
const bundleArgs = args.flatMap((a, i) => (a === '--vsix' ? ['--vsix', args[i + 1]] : []));

const run = (cmd, cmdArgs, opts = {}) => execFileSync(cmd, cmdArgs, { stdio: 'inherit', ...opts });
const node = (script, ...rest) => run(process.execPath, [join(root, 'tools', script), ...rest]);

// 1. Fetch: a shallow clone of upstream at upstream.json's tag, into an emptied checkout folder.
if (!skipFetch) {
  const upstream = JSON.parse(readFileSync(join(root, 'upstream.json'), 'utf8'));
  if (!upstream.tag) throw new Error('No upstream tag in upstream.json.');
  mkdirSync(checkout, { recursive: true });
  for (const name of readdirSync(checkout)) rmSync(join(checkout, name), { recursive: true, force: true });
  // Upstream keeps only test caches in Git LFS; the build does not need them (as fetch-vscode.ps1).
  run('git', ['clone', '--quiet', '--depth', '1', '--branch', upstream.tag, upstream.repository, checkout], { env: { ...process.env, GIT_LFS_SKIP_SMUDGE: '1' } });
  console.log(`Code - OSS ${upstream.tag} is in ${checkout}`);
}
if (fetchOnly) process.exit(0);
if (!existsSync(join(checkout, 'package.json'))) throw new Error(`No Code - OSS checkout in ${checkout}.`);

// 2. The same steps as build.ps1, in its order. Bundle first: it lists the built-in extensions that
// branding adds to product.json. Copilot's removal changes the dependencies, so it comes before npm ci.
node('bundle.mjs', ...bundleArgs);
node('brand.mjs', join(checkout, 'product.json'));
node('remove-copilot.mjs');
node('remove-branding.mjs');
node('patch-upstream.mjs');

// 3. Code - OSS expects the Node version in its .nvmrc.
const want = readFileSync(join(checkout, '.nvmrc'), 'utf8').trim();
const have = process.versions.node;
if (have !== want) throw new Error(`Code - OSS wants Node ${want}; this is Node ${have}. Run this with Node ${want} (nvm install ${want}).`);

// The app's commit is this repo's, not the upstream tag's (as build.ps1; getVersion.ts reads it).
const commit = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

// Upstream's own Linux toolchain, as its CI sets it up (build/azure-pipelines/linux/setup-env.sh): a
// glibc 2.28 sysroot, Chromium's clang and Electron's libc++, so the native modules build against
// Electron's V8 headers and run on older distributions. Ubuntu 22.04's GCC 11 fails on those headers
// (native-keymap, the second Linux run, 2026-12-15). The script downloads them into the checkout's .build,
// and writes ~/.gyp/include.gypi (the C++ standard for node-gyp), so this script runs where that is fine:
// the workflow's runner. Its environment is read back and used for npm ci and the build.
// It needs upstream's build tools first (its libc++ fetcher imports them), as its CI installs them:
// npm ci in the checkout's build folder (the third Linux run, 2026-12-15, linked with no libc++).
run('npm', ['ci'], { cwd: join(checkout, 'build') });
const setupEnv = execFileSync('bash', ['-c', 'source build/azure-pipelines/linux/setup-env.sh >&2 && env -0'], {
  cwd: checkout,
  env: { ...process.env, VSCODE_ARCH: 'x64', npm_config_arch: 'x64' },
  stdio: ['ignore', 'pipe', 'inherit'],
  maxBuffer: 16 * 1024 * 1024,
});
const toolchain = Object.fromEntries(setupEnv.toString('utf8').split('\0').filter(Boolean).map((line) => {
  const at = line.indexOf('=');
  return [line.slice(0, at), line.slice(at + 1)];
}));
for (const name of ['CC', 'CXX']) {
  if (!toolchain[name]) throw new Error(`Upstream's setup-env.sh set no ${name}; it has changed. Check build/azure-pipelines/linux/setup-env.sh.`);
}
// Its libc++ fetcher failing does not stop the script; the link would fail much later, so check here.
const libcxx = join(checkout, '.build', 'libcxx-objects');
if (!existsSync(libcxx) || !readdirSync(libcxx).length) throw new Error(`Upstream's setup-env.sh did not fetch Electron's libc++ into ${libcxx}; see its output above.`);
console.log(`Upstream's Linux toolchain: ${toolchain.CXX.split(' ')[0]}`);
const env = { ...toolchain, BUILD_SOURCEVERSION: commit, npm_config_arch: 'x64', VSCODE_ARCH: 'x64', PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: '1' };
const npm = (...rest) => run('npm', rest, { cwd: checkout, env });

// 4. Upstream's Linux tasks: the minified app (VSCode-linux-x64 beside the checkout), then the packages.
// The preinstall first, as upstream's CI runs it, so Electron's headers are patched before any native
// module builds.
run(process.execPath, ['build/npm/preinstall.ts'], { cwd: checkout, env });
npm('ci');
for (const task of ['vscode-linux-x64-min', 'vscode-linux-x64-prepare-deb', 'vscode-linux-x64-build-deb', 'vscode-linux-x64-prepare-rpm', 'vscode-linux-x64-build-rpm']) {
  npm('run', 'gulp', '--', task);
}

// 5. Gather the three for the owner's test. Upstream has no task for the .tar.gz (Microsoft's pipeline
// tars the app folder itself), so this tars it, with the top folder named EDGEkit-linux-x64.
const { version } = JSON.parse(readFileSync(join(root, 'version.json'), 'utf8'));
rmSync(linuxPackages, { recursive: true, force: true });
mkdirSync(linuxPackages, { recursive: true });
const take = (dir, end) => {
  const found = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(end)) : [];
  if (found.length !== 1) throw new Error(`Expected one ${end} in ${dir}, found ${found.length}.`);
  copyFileSync(join(dir, found[0]), join(linuxPackages, found[0]));
  console.log(`package ${found[0]}`);
};
take(join(checkout, '.build', 'linux', 'deb', 'amd64', 'deb'), '.deb');
take(join(checkout, '.build', 'linux', 'rpm', 'x86_64'), '.rpm');
const tarball = `EDGEkit-${version}-linux-x64.tar.gz`;
run('tar', ['-czf', join(linuxPackages, tarball), '-C', dirname(builtApp), '--transform', 's,^VSCode-linux-x64,EDGEkit-linux-x64,', 'VSCode-linux-x64']);
console.log(`package ${tarball}`);
console.log(`EDGEkit ${version} for Linux is built: see ${linuxPackages}`);
