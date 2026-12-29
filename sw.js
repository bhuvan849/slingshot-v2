// Keeps a copy of the game on the player's device, so that it opens at once and runs without a connection.
//
// There is no version number to look after. Everything the page asks for is kept as it is first fetched. A few seconds
// after each start the page says "refresh", and this file asks the server about every kept file again. If any has
// changed, a complete new set is put together on the side, and the next time the page is opened it gets that set, all
// at once: never a mixture of old and new files. Just push changes as usual; players get them on their next visit
// but one at the latest.
const META = 'slingshot-meta', NAMES = ['slingshot-a', 'slingshot-b'], ptr = new Request('https://slingshot.local/current');
const ours = (u) => u.origin === location.origin || /^(cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)$/.test(u.hostname);
const fixed = (u) => u.origin !== location.origin; // addresses whose contents never change
const plain = (u) => { const k = new URL(u); if (k.origin === location.origin) { k.search = ''; if (k.pathname.endsWith('/index.html')) k.pathname = k.pathname.slice(0, -10); } k.hash = ''; return k.href; };
const current = async () => { const r = await (await caches.open(META)).match(ptr); const n = r && (await r.text()); return NAMES.includes(n) ? n : NAMES[0]; };
let using = null; // the set this visit is being served from

addEventListener('install', () => skipWaiting());
addEventListener('activate', (e) => e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== META && !NAMES.includes(k)) await caches.delete(k); await clients.claim(); })()));

addEventListener('fetch', (e) => {
  const q = e.request; if (q.method !== 'GET' || q.headers.has('range')) return; const u = new URL(q.url); if (!ours(u) || u.pathname.endsWith('/sw.js') || /\/(ws|relay)\b/.test(u.pathname)) return;
  e.respondWith((async () => {
    if (q.mode === 'navigate' || !using) using = await current(); const c = await caches.open(using), key = plain(q.url), hit = await c.match(key); if (hit) return hit;
    const r = await fetch(q.mode === 'navigate' ? key : q); if (r.ok) e.waitUntil(c.put(key, r.clone())); return r;
  })());
});

let busy = false;
addEventListener('message', (e) => { if (e.data?.refresh && !busy) { busy = true; e.waitUntil(refresh(e.data.refresh).catch(() => {}).then(() => { busy = false; })); } });
async function refresh(asked) {
  const name = await current(), old = await caches.open(name); // `asked`: everything the page has loaded. The very first visit began before this file was in charge, so fetch what it missed
  for (const url of asked) { const u = new URL(url), k = plain(url); if (ours(u) && !/\/(ws|relay)\b/.test(u.pathname) && !(await old.match(k))) { const r = await fetch(k).catch(() => null); if (r?.ok) await old.put(k, r); } }
  const keys = await old.keys(), fresh = []; let changed = false; if (!keys.length) return;
  for (const k of keys) {
    const was = await old.match(k); if (fixed(new URL(k.url))) { fresh.push([k, was]); continue; }
    const now = await fetch(k.url, { cache: 'no-cache' }); if (now.status === 404) { changed = true; continue; } if (!now.ok) return; // half a set is worse than an old one
    const [a, b] = await Promise.all([was.clone().arrayBuffer(), now.clone().arrayBuffer()]); if (a.byteLength !== b.byteLength || !same(a, b)) changed = true; fresh.push([k, now]);
  }
  if (!changed) return; const next = NAMES[1 - NAMES.indexOf(name)]; await caches.delete(next); const c = await caches.open(next); for (const [k, r] of fresh) await c.put(k, r);
  await (await caches.open(META)).put(ptr, new Response(next)); for (const p of await clients.matchAll()) p.postMessage('new-version');
}
const same = (a, b) => { const x = new Uint8Array(a), y = new Uint8Array(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false; return true; };
