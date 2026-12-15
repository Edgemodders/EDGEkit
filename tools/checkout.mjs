// Where the Code - OSS checkout lives: the EDGEKIT_VSCODE environment variable (a second checkout,
// such as a newer upstream being tried for K5), else "vscode" in local.json (this PC's settings, not
// committed), else build/vscode. The same rule as tools/checkout.ps1.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const local = join(root, 'local.json');
export const checkout = resolve(process.env.EDGEKIT_VSCODE || (existsSync(local) && JSON.parse(readFileSync(local, 'utf8')).vscode) || join(root, 'build', 'vscode'));

// The platform EDGEkit is built for: this computer's, Windows or Linux, both x64 (design, "Linux
// (proposed)"). EDGEKIT_PLATFORM (win32 or linux) overrides it, for checking a build made elsewhere.
export const platform = process.env.EDGEKIT_PLATFORM || (process.platform === 'win32' ? 'win32' : 'linux');
if (!['win32', 'linux'].includes(platform)) throw new Error(`EDGEKIT_PLATFORM is "${platform}"; EDGEkit builds for win32 or linux.`);
// Open VSX's and upstream's name for it.
export const target = `${platform}-x64`;

// The built app, beside the checkout.
export const builtApp = join(dirname(checkout), `VSCode-${target}`);

// What the Linux build makes for the owner's test (tools/build-linux.mjs): the .deb, the .rpm and the
// .tar.gz, gathered in build/linux-packages so the workflow uploads one folder.
export const linuxPackages = join(root, 'build', 'linux-packages');

// The built app's resources\app folder (its package.json and product.json). With win32VersionedUpdate
// (product.json) it sits in a folder named after the commit's first 10 characters; the newest one counts.
export function appResources(app = builtApp) {
  const plain = join(app, 'resources', 'app');
  if (existsSync(join(plain, 'product.json'))) return plain;
  const versioned = (existsSync(app) ? readdirSync(app) : [])
    .filter((name) => /^[0-9a-f]{10}$/.test(name) && existsSync(join(app, name, 'resources', 'app', 'product.json')))
    .map((name) => join(app, name, 'resources', 'app'))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  if (!versioned.length) throw new Error(`No built app in ${app}. Run tools/${platform === 'win32' ? 'build.ps1' : 'build-linux.mjs'} first.`);
  return versioned[0];
}
