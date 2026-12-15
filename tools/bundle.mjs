// Gets the extensions EDGEkit ships (extensions.json) and unpacks them into
// build/extensions/<publisher.name>; those marked "builtIn": true also go into the app.
//
//   node tools/bundle.mjs                   the pinned "version" of each EDGE extension, from Open VSX (K3)
//   node tools/bundle.mjs --local           build each sibling repo with its own script instead, for
//                                           testing unreleased extension work (also "localExtensions": true
//                                           in local.json)
//   node tools/bundle.mjs --local --no-build  unpack the VSIX files the sibling repos already have
//   node tools/bundle.mjs --vsix <id>=<file>  take that VSIX for that extension instead (repeatable), for
//                                           a build from a branch's CI artifact, such as a Linux build
//                                           not yet released (design, "Linux (proposed)")
//
// It takes each extension's build for the platform being built (tools/checkout.mjs: win32-x64 or
// linux-x64), else the universal one. On Linux, an extension released with no Linux build (only
// win32-x64 on Open VSX) is left out and listed in .build/edgekit/missing.json, which check-build.mjs
// reports; on Windows a missing build fails, as before.
//
// Open VSX is where the built-in extensions update from afterwards, so a release ships exactly those
// files (design, "Bundled extensions"). Third-party extensions that are not there ("from": "source") are
// built from their source at a pinned commit. A VSIX is a zip: its extension/ folder is the extension.
// Built-in ones go into the app through upstream's builtInExtensions list (below). Run before brand.mjs.
import { execFileSync, execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { checkout, platform, root, target as TARGET } from './checkout.mjs';

const localFile = join(root, 'local.json');
const localMode = process.argv.includes('--local') || (existsSync(localFile) && JSON.parse(readFileSync(localFile, 'utf8')).localExtensions === true);
const build = !process.argv.includes('--no-build');
// --vsix <id>=<file>, repeatable: that file for that extension.
const vsixOverrides = new Map();
process.argv.forEach((arg, i) => {
  if (arg !== '--vsix') return;
  const [id, ...file] = (process.argv[i + 1] ?? '').split('=');
  if (!id || !file.length) throw new Error('--vsix takes <id>=<file>, for example --vsix edgemodders.edgedeck=edgedeck-linux-x64.vsix');
  const path = resolve(file.join('='));
  if (!existsSync(path)) throw new Error(`--vsix ${id}: no file at ${path}`);
  vsixOverrides.set(id, path);
});
const out = join(root, 'build', 'extensions');
const downloads = join(root, 'build', 'downloads');
const sources = join(root, 'build', 'src');
const { extensions } = JSON.parse(readFileSync(join(root, 'extensions.json'), 'utf8'));
const gallery = JSON.parse(readFileSync(join(root, 'product', 'product.json'), 'utf8')).extensionsGallery.serviceUrl;
const OPEN_VSX = 'https://open-vsx.org/api';

// An extension released with no build for this platform (on Linux: only win32-x64 on Open VSX).
class NoBuildForPlatform extends Error {}

// The newest file matching a pattern such as dist/redcode-cyberpunk-*.vsix, by version.
function newest(repo, pattern) {
  const dir = join(repo, dirname(pattern));
  if (!existsSync(dir)) return null;
  const [before, after] = basename(pattern).split('*');
  const version = (f) => f.slice(before.length, f.length - after.length).split('.').map(Number);
  // The * must be a version, so redcode-*.vsix does not also take redcode-core-0.5.0.vsix (a pattern prefix can be another name's start).
  const files = readdirSync(dir).filter((f) => f.startsWith(before) && f.endsWith(after)
    && /^\d+(\.\d+)*$/.test(f.slice(before.length, f.length - after.length)));
  files.sort((a, b) => {
    const x = version(a);
    const y = version(b);
    for (let i = 0; i < Math.max(x.length, y.length); i += 1) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
    return 0;
  });
  return files.length ? join(dir, files.at(-1)) : null;
}

const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');

// The pinned version from Open VSX: the build for this platform (win32-x64 or linux-x64) where the
// extension has one, else the universal one. Checked against Open VSX's SHA-256, and kept in build/downloads.
async function fromOpenVsx(id, version) {
  const [namespace, name] = id.split('.');
  for (const target of [TARGET, 'universal']) {
    const file = join(downloads, `${id}-${version}-${target}.vsix`);
    const res = await fetch(`${OPEN_VSX}/${namespace}/${name}/${target}/${version}`);
    if (res.status === 404) continue;
    if (!res.ok) throw new Error(`Open VSX: HTTP ${res.status} for ${id} ${version} (${target})`);
    const { files } = await res.json();
    const expected = (await (await fetch(files.sha256)).text()).trim().split(/\s+/)[0].toLowerCase();
    if (!existsSync(file) || sha256(file) !== expected) {
      mkdirSync(downloads, { recursive: true });
      const vsix = await fetch(files.download);
      if (!vsix.ok) throw new Error(`Open VSX: HTTP ${vsix.status} downloading ${id} ${version}`);
      writeFileSync(file, Buffer.from(await vsix.arrayBuffer()));
      if (sha256(file) !== expected) throw new Error(`Open VSX: ${id} ${version} does not match its SHA-256.`);
    }
    return file;
  }
  // The version is released, but for other platforms only: on Linux that leaves it out, not a wrong pin.
  if (platform !== 'win32') {
    const res = await fetch(`${OPEN_VSX}/${namespace}/${name}/${version}`);
    if (res.ok) {
      const { downloads: builds } = await res.json();
      throw new NoBuildForPlatform(`${id} ${version} is on Open VSX for ${Object.keys(builds ?? {}).join(', ') || 'other platforms'} only, not ${TARGET} or universal`);
    }
  }
  throw new Error(`${id} ${version} is not on Open VSX (for ${TARGET} or universal). Check its "version" in extensions.json.`);
}

// A third-party extension built from its source at a pinned commit, in build/src.
function fromSource(e) {
  const dir = join(sources, e.id);
  if (!existsSync(join(dir, '.git'))) {
    mkdirSync(sources, { recursive: true });
    execFileSync('git', ['clone', '--quiet', e.repo, dir], { stdio: 'inherit' });
  }
  execFileSync('git', ['-C', dir, 'fetch', '--quiet', 'origin'], { stdio: 'inherit' });
  execFileSync('git', ['-C', dir, 'checkout', '--quiet', '--force', e.commit], { stdio: 'inherit' });
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.vsix'))) rmSync(join(dir, f));
  execSync(e.install ?? 'npm ci --no-audit --no-fund', { cwd: dir, stdio: 'inherit' });
  execSync(e.build, { cwd: dir, stdio: 'inherit' });
  const vsix = readdirSync(dir).find((f) => f.endsWith('.vsix'));
  if (!vsix) throw new Error(`${e.id}: "${e.build}" made no VSIX in ${dir}.`);
  return join(dir, vsix);
}

// A VSIX is a zip. Windows' own tar (bsdtar) reads zips; a GNU tar earlier on PATH (Git Bash) does not, and
// takes "E:" for a host. Linux's tar is GNU tar too ("This does not look like a tar archive", the first
// Linux run, 2026-12-15), so there unzip unpacks it.
const TAR = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
const unpack = (vsix, dir) => (process.platform === 'win32'
  ? execFileSync(TAR, ['-xf', vsix, '-C', dir])
  : execFileSync('unzip', ['-q', vsix, '-d', dir]));

// Built-in extensions ("builtIn": true) go into the app through upstream's own list, product.json's
// builtInExtensions: each VSIX is copied into the checkout's .build/edgekit with its checksum and, for
// those on Open VSX, their Open VSX identity (__metadata, which lets them update from there). brand.mjs
// adds them to the list.
const builtInDir = join(checkout, '.build', 'edgekit');
const builtIns = [];
async function openVsxMetadata(id) {
  const res = await fetch(`${gallery}/extensionquery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json;api-version=3.0-preview.1' },
    body: JSON.stringify({ filters: [{ criteria: [{ filterType: 7, value: id }] }], flags: 1 }),
  });
  const found = (await res.json()).results?.[0]?.extensions?.[0];
  if (!found) throw new Error(`${id} is not on Open VSX; a built-in EDGE extension must be, to update from there.`);
  const { publisherId, publisherName, displayName } = found.publisher;
  return { id: found.extensionId, publisherId: { publisherId, publisherName, displayName, flags: '' }, publisherDisplayName: displayName };
}

// One built-in extension's part of the notices file: its license and any third-party notices it ships.
const notices = [];
function noticeFor(e, dir, version) {
  const files = readdirSync(dir);
  const pick = (re) => files.filter((f) => re.test(f)).map((f) => readFileSync(join(dir, f), 'utf8').trim());
  const license = pick(/^licen[sc]e(\.(md|txt))?$/i);
  const thirdParty = pick(/^third[-_ ]?party[-_ ]?notices(\.(md|txt))?$/i);
  if (!license.length) throw new Error(`${e.id} ${version} ships no LICENSE file; add its license to the notices by hand.`);
  return [
    '='.repeat(80),
    `${e.id} ${version}`,
    `Source: ${e.from === 'source' ? `${e.repo} at ${e.commit}` : `${`https://github.com/Edgemodders/${basename(e.repo)}`}, from Open VSX`}`,
    '='.repeat(80),
    '',
    ...license,
    ...thirdParty.flatMap((t) => ['', '-'.repeat(80), 'Third-party notices', '-'.repeat(80), '', t]),
    '',
  ].join('\n');
}

mkdirSync(out, { recursive: true });
// Clear what is no longer listed (an extension renamed or dropped), so nothing stale ships.
for (const name of readdirSync(out)) {
  if (!extensions.some((e) => e.id === name)) {
    rmSync(join(out, name), { recursive: true, force: true });
    console.log(`clear ${name}: no longer in extensions.json`);
  }
}
if (existsSync(builtInDir)) for (const f of readdirSync(builtInDir).filter((f) => f.endsWith('.vsix'))) rmSync(join(builtInDir, f));
console.log(localMode ? 'EDGE extensions from the sibling repos (local mode).' : `EDGE extensions from Open VSX, at the versions pinned in extensions.json, for ${TARGET}.`);
for (const id of vsixOverrides.keys()) {
  if (!extensions.some((e) => e.id === id)) throw new Error(`--vsix ${id}: not in extensions.json.`);
}

let failed = 0;
const missing = [];
for (const e of extensions) {
  let vsix;
  try {
    if (vsixOverrides.has(e.id)) {
      vsix = vsixOverrides.get(e.id);
      console.log(`file  ${e.id}: ${vsix} (--vsix)`);
    } else if (e.from === 'source') {
      if (!e.commit) { console.log(`skip  ${e.id}: ${e.status}`); continue; }
      console.log(`build ${e.id}: ${e.repo} at ${e.commit.slice(0, 7)}`);
      vsix = fromSource(e);
    } else if (localMode) {
      if (!e.vsix) { console.log(`skip  ${e.id}: ${e.status}`); continue; }
      const repo = resolve(root, e.repo);
      if (!existsSync(repo)) throw new Error(`no repo at ${repo}`);
      if (build && e.build) {
        console.log(`build ${e.id}: ${e.build} in ${repo}`);
        execSync(e.build, { cwd: repo, stdio: 'inherit' });
      }
      vsix = newest(repo, e.vsix);
      if (!vsix) throw new Error(`no ${e.vsix} in ${repo}`);
    } else {
      if (!e.version) { console.log(`skip  ${e.id}: ${e.status}`); continue; }
      vsix = await fromOpenVsx(e.id, e.version);
    }
  } catch (error) {
    if (error instanceof NoBuildForPlatform) {
      console.log(`left out ${e.id}: ${error.message}`);
      rmSync(join(out, e.id), { recursive: true, force: true });
      missing.push({ id: e.id, version: e.version, why: error.message });
      continue;
    }
    console.log(`FAIL  ${e.id}: ${error.message}`);
    failed += 1;
    continue;
  }
  const dest = join(out, e.id);
  const tmp = `${dest}.unpack`;
  rmSync(dest, { recursive: true, force: true });
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  unpack(vsix, tmp);
  renameSync(join(tmp, 'extension'), dest);
  rmSync(tmp, { recursive: true, force: true });
  const { version } = JSON.parse(readFileSync(join(dest, 'package.json'), 'utf8'));
  console.log(`ok    ${e.id} ${version}: ${basename(vsix)}`);
  if (e.builtIn) {
    mkdirSync(builtInDir, { recursive: true });
    const name = `${e.id}-${version}.vsix`;
    copyFileSync(vsix, join(builtInDir, name));
    builtIns.push({
      name: e.id,
      version,
      repo: e.from === 'source' ? e.repo : `https://github.com/Edgemodders/${basename(e.repo)}`,
      vsix: `.build/edgekit/${name}`,
      sha256: sha256(vsix),
      ...(e.from === 'source' ? {} : { metadata: await openVsxMetadata(e.id) }),
    });
    console.log(`      built in`);
    try {
      notices.push(noticeFor(e, dest, version));
    } catch (error) {
      console.log(`FAIL  ${e.id}: ${error.message}`);
      failed += 1;
    }
  }
}
if (existsSync(checkout)) {
  mkdirSync(builtInDir, { recursive: true });
  writeFileSync(join(builtInDir, 'builtInExtensions.json'), `${JSON.stringify(builtIns, null, 2)}\n`);
  // What this build leaves out, and what it took from a file instead of Open VSX: check-build.mjs reads it.
  writeFileSync(join(builtInDir, 'missing.json'), `${JSON.stringify({
    target: TARGET,
    missing,
    fromFile: [...vsixOverrides].map(([id, file]) => ({ id, file: basename(file) })),
  }, null, 2)}\n`);
  // The built-in extensions' licenses, in the app beside upstream's ThirdPartyNotices.txt (patch-upstream.mjs
  // adds it to the packaging). Not in licenses/: the installer takes that folder for Microsoft's license translations.
  writeFileSync(join(checkout, 'ThirdPartyNotices-EDGEkit.txt'),
    `The extensions built into EDGEkit, with their licenses and notices. Each also carries them in its own folder.\n\n${notices.join('\n')}`);
}
if (missing.length) console.log(`Left out for ${TARGET} (no build there yet): ${missing.map((m) => m.id).join(', ')}`);
process.exit(failed ? 1 : 0);
