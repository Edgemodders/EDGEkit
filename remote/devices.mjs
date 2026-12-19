// Pairing, and how a paired device proves itself (design, "Remote control", "R1 as built").
//
// Copied from EDGEmobile's edgemobile/server/phones.mjs at ca17369 (MIT), with its rules, and changed for plain
// requests in place of one WebSocket. EDGEmobile opens an issue on EDGEkit when it fixes that file's security.
//
// A new device gets in only with both: the QR link's one-time key (128 random bits, one use, about a minute), and
// Allow at the PC after comparing the code. One pairing waits at a time. Every refusal looks the same, after a pause.
// A paired device signs a fresh challenge with an ECDSA P-256 key its browser will not give out, naming the address
// it talks to, so a signature for one address is worthless at another. devices.json keeps public keys only.
import { createHash, createPublicKey, randomBytes, randomInt, timingSafeEqual, verify } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const KEY_MS = 60_000;
export const DECIDE_MS = 60_000;
const B64URL_32 = /^[A-Za-z0-9_-]{43}$/; // 32 bytes
const ONE_TIME_KEY = /^[A-Za-z0-9_-]{22}$/; // 16 bytes
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** "Chrome 143 on Windows" from a user agent: a hint for the player, never proof. */
export function deviceName(ua = '') {
  const os = /Android [\d.]{1,10}/.exec(ua)?.[0] ?? /iPhone|iPad/.exec(ua)?.[0] ?? /Windows|Mac OS X|CrOS|Linux/.exec(ua)?.[0] ?? 'an unknown system';
  const names = { Version: 'Safari', CriOS: 'Chrome', EdgA: 'Edge', Edg: 'Edge', SamsungBrowser: 'Samsung Internet', FxiOS: 'Firefox' };
  const b = /(SamsungBrowser|FxiOS|Firefox|EdgA|Edg|CriOS|Chrome|Version)\/(\d{1,5})/.exec(ua);
  return `${b ? `${names[b[1]] ?? b[1]} ${b[2]}` : 'A browser'} on ${os}`;
}

/** A P-256 public key as JWK, with only its four public fields, or null. */
export function publicJwk(jwk) {
  if (jwk?.kty !== 'EC' || jwk.crv !== 'P-256' || !B64URL_32.test(jwk.x ?? '') || !B64URL_32.test(jwk.y ?? '')) return null;
  return { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y };
}

/** The key's RFC 7638 thumbprint: the device's lasting identity. */
export const thumbprint = (jwk) => createHash('sha256').update(JSON.stringify({ crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y })).digest('base64url');

export const signedText = (origin, challenge) => `edgekit-remote-auth\n${origin}\n${challenge}`;

function signatureOk(jwk, origin, challenge, sig) {
  if (typeof sig !== 'string' || sig.length > 200) return false;
  try {
    // WebCrypto signs ECDSA as raw r || s (IEEE P1363), not DER.
    return verify('sha256', Buffer.from(signedText(origin, challenge)), { key: createPublicKey({ key: jwk, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url'));
  } catch {
    return false; // not a point on the curve, or not a signature
  }
}

export class Devices {
  constructor({ dataDir, onChange = () => {}, onProblem = () => {} }) {
    mkdirSync(dataDir, { recursive: true });
    this.file = join(dataDir, 'devices.json');
    this.onChange = onChange;
    this.onProblem = onProblem;
    this.key = null; // { value, expires }
    this.pending = null; // { id, code, name, decided: Promise<device | null>, decide }
    let saved = [];
    try { saved = JSON.parse(readFileSync(this.file, 'utf8')); } catch { /* none yet */ }
    this.saved = (Array.isArray(saved) ? saved : []).filter((d) => d?.id && d.thumb && publicJwk(d.jwk) && thumbprint(d.jwk) === d.thumb);
  }

  /** A new one-time key for the QR link. The old one stops working. */
  newKey() {
    this.key = { value: randomBytes(16).toString('base64url'), expires: Date.now() + KEY_MS };
    return this.key;
  }

  /** No key works until the next newKey(), and a waiting device is refused. */
  close() {
    this.key = null;
    this.pending?.decide(false);
  }

  /**
   * A device's signed answer to a challenge. Returns { device } for a paired one, { pending } for a new one that
   * brought the one-time key and now waits for Allow, or null: refused.
   */
  hello(msg, { origin, challenge, ua }) {
    const jwk = publicJwk(msg?.pub);
    if (!jwk || !signatureOk(jwk, origin, challenge, msg.sig)) return null;
    const thumb = thumbprint(jwk);
    const known = this.saved.find((d) => d.thumb === thumb);
    if (known) {
      known.lastSeen = new Date().toISOString();
      this.#save();
      return { device: known };
    }
    if (typeof msg.key !== 'string' || !ONE_TIME_KEY.test(msg.key) || !this.key || Date.now() > this.key.expires || this.pending || !same(msg.key, this.key.value)) return null;
    this.key = null; // used once
    const pending = { id: randomBytes(16).toString('base64url'), code: String(randomInt(0, 1_000_000)).padStart(6, '0'), name: deviceName(ua) };
    pending.decided = new Promise((resolve) => {
      const done = (yes) => {
        clearTimeout(timer);
        if (this.pending !== pending) return;
        this.pending = null;
        let device = null;
        if (yes) {
          const now = new Date().toISOString();
          device = { id: randomBytes(6).toString('hex'), name: pending.name, thumb, jwk, pairedAt: now, lastSeen: now };
          this.saved.push(device);
          this.#save();
        }
        resolve(device);
        this.onChange();
      };
      const timer = setTimeout(() => done(false), DECIDE_MS);
      pending.decide = done;
    });
    this.pending = pending;
    this.onChange();
    return { pending };
  }

  /** The player's Allow or Deny, for the device they were shown: never for one that came after it. */
  decide(id, yes) {
    if (this.pending?.id === id) this.pending.decide(yes === true);
  }

  forget(id) {
    this.saved = this.saved.filter((d) => d.id !== id);
    this.#save();
    this.onChange();
  }

  // Written beside it and then renamed, so a full disk never leaves half a list. When it fails, a removed device
  // would be back after a restart: the player is told, and it is tried again until it works.
  #save() {
    try {
      writeFileSync(`${this.file}.part`, JSON.stringify(this.saved, null, 2), { mode: 0o600 });
      renameSync(`${this.file}.part`, this.file);
      clearInterval(this.retry);
      this.retry = null;
    } catch (err) {
      if (this.retry) return;
      this.retry = setInterval(() => this.#save(), 3000);
      this.retry.unref();
      this.onProblem(`Your list of devices could not be saved (${err.code ?? err.message}). Until it is, a device you remove could be back after a restart.`);
    }
  }
}
