// The settings that say where things are on this PC, copied from the desktop EDGEkit to the server at each start
// (design, "Remote control", "Settings that point at the PC"). Without them EDGEdeck starts on an empty library and
// offers a deploy that would take the player's mods out of the game (EDGEmods' S0 test). Only these keys: never
// another setting, and no secret (keys and sign-ins are not in settings).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const KEYS = [
  'redcode.gamePath', 'redcode.bridgePath', 'redcode.blenderPath',
  'edgedeck.gamePath', 'edgedeck.libraryPath', 'edgedeck.bridgePath', 'edgedeck.vortexStagingPath',
  'edgemat.gamePath', 'edgemat.bridgePath', 'edgewave.wwise.path', 'edgefab.blenderPath',
  'edgequest.gamePath', 'edgequest.bridgePath',
  'redsave.savesPath', 'redsave.libraryPath', 'redsave.gamePath', 'edgemap.gameDir',
];

/** JSON with comments and trailing commas, as settings.json may be. */
export function parseSettings(text) {
  const plain = text.replace(/^\uFEFF/, '').replace(/("(?:\\.|[^"\\])*")|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g, (_, s) => s ?? '')
    .replace(/("(?:\\.|[^"\\])*")|,(?=\s*[}\]])/g, (_, s) => s ?? '');
  return JSON.parse(plain.trim() || '{}');
}

/** Copies them into the server's Machine settings, taking out those the desktop no longer sets. Returns what is set. */
export function copySettings(desktopFile, machineFile) {
  const from = existsSync(desktopFile) ? parseSettings(readFileSync(desktopFile, 'utf8')) : {};
  const to = existsSync(machineFile) ? parseSettings(readFileSync(machineFile, 'utf8')) : {};
  for (const k of KEYS) {
    if (from[k] === undefined || from[k] === '') delete to[k];
    else to[k] = from[k];
  }
  mkdirSync(dirname(machineFile), { recursive: true });
  writeFileSync(machineFile, `${JSON.stringify(to, null, 2)}\n`);
  return KEYS.filter((k) => to[k] !== undefined);
}

export const desktopSettings = () => join(process.env.APPDATA ?? '', 'EDGEkit', 'User', 'settings.json');
