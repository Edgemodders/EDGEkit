// The connecting page, for remote.edgemodders.ai: an origin used by nothing else, because it keeps this device's key.
// It opens from the QR code's link, https://remote.edgemodders.ai/#<tunnel name>.<one-time key>, proves this device to
// the PC (gate.mjs), and opens the PC's address with the ticket it gets. It sends nothing to any other place.
const say = (text, code = '') => { document.getElementById('say').textContent = text; document.getElementById('code').textContent = code; };

// The key pair: made once, kept by the browser, never readable, by this page either.
function store(mode, act) {
  return new Promise((done, fail) => {
    const open = indexedDB.open('edgekit-remote', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('keys');
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('keys', mode);
      const got = act(tx.objectStore('keys'));
      tx.oncomplete = () => { open.result.close(); done(got.result); };
      tx.onerror = () => fail(tx.error);
    };
  });
}
async function deviceKey() {
  let pair = await store('readonly', (s) => s.get('device'));
  if (!pair) {
    pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
    await store('readwrite', (s) => s.put(pair, 'device'));
  }
  return pair;
}

async function call(origin, what, body) {
  const r = await fetch(`${origin}/-edgekit/${what}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!r.ok) throw new Error('not found');
  return r.json();
}
const open = (origin, ticket) => { location.replace(`${origin}/-edgekit/enter#${ticket}`); };

async function start() {
  const link = /^#([a-z0-9-]{1,63})\.([A-Za-z0-9_-]{22})$/.exec(location.hash);
  history.replaceState(null, '', location.pathname); // the key works once, but need not stay in the address bar
  if (!link) return say('Scan the code EDGEkit shows on your PC to connect this device.');
  const origin = `https://${link[1]}.trycloudflare.com`; // only ever a tunnel of this kind
  // A known device needs no new code, so any website could open this page and have it sign in: only a click here does.
  if (top !== self) return say('Open this page by itself to connect.');
  say('Connect this device to your PC?');
  const button = document.getElementById('go');
  button.disabled = true;
  button.hidden = false;
  setTimeout(() => { button.disabled = false; }, 1200); // not pressed by a key or click meant for the page before
  await new Promise((clicked) => button.addEventListener('click', (e) => { if (e.isTrusted) clicked(); }));
  button.hidden = true;
  say('Connecting to your PC...');
  try {
    const pair = await deviceKey();
    const { challenge } = await call(origin, 'challenge', {});
    const text = new TextEncoder().encode(`edgekit-remote-auth\n${origin}\n${challenge}`);
    const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, text));
    const sig = btoa(String.fromCharCode(...raw)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const { kty, crv, x, y } = await crypto.subtle.exportKey('jwk', pair.publicKey);
    let answer = await call(origin, 'hello', { challenge, sig, pub: { kty, crv, x, y }, key: link[2] });
    if (answer.t === 'code') {
      const { wait } = answer;
      say('Check that your PC shows this code, then press Allow there.', answer.code);
      do answer = await call(origin, 'wait', { wait }); while (answer.t === 'waiting');
    }
    if (answer.t === 'in') return open(origin, answer.ticket);
    say('Not connected. Ask your PC for a new code and try again.');
  } catch {
    say('Your PC did not answer. Check that Remote control is on, then scan a new code.');
  }
}
void start();
