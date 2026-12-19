// Adds the browser parts of upstream's own extensions to Remote control's server. Some of them (TypeScript, JSON,
// Markdown and 16 more) run partly in the browser, and the server's package lists those parts without building them:
// "Activating extension 'vscode.typescript-language-features' failed: Not Found" (R0's test, 2026-12-19). Upstream's
// gulp task compile-web-extensions-build makes them in .build/web; this copies what the server lacks.
//   node tools/server-web-parts.mjs        after vscode-reh-web-win32-x64-min and compile-web-extensions-build
import { cpSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { checkout } from './checkout.mjs';

const from = join(checkout, '.build', 'web', 'extensions');
const to = join(dirname(checkout), 'vscode-reh-web-win32-x64', 'extensions');
let added = 0;
for (const name of readdirSync(to)) {
  const manifest = join(to, name, 'package.json');
  if (!existsSync(manifest) || !JSON.parse(readFileSync(manifest, 'utf8')).browser || !existsSync(join(from, name))) continue;
  // Not the source maps: 106 MB of them, for debugging only, and the server's own package leaves them out too.
  cpSync(join(from, name), join(to, name), { recursive: true, force: false, errorOnExist: false, filter: (f) => !f.endsWith('.map') });
  added += 1;
}
if (!added) throw new Error(`No browser parts in ${from}.`);
console.log(`Browser parts added to ${added} of the server's extensions.`);
