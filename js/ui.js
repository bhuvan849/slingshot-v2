// The page around the 3D view: lobby, heads-up display, minimap, results. Text is set with textContent only.
import { COURSES, LOCATIONS } from './courses.js';
import { SHIPS, ITEMS } from './physics.js';
import { COLORS, silhouette } from './ships.js';
import { VIEWS } from './camera.js';
import { lookOf } from './world/world.js';
import { fmtTime } from './util.js';

export const $ = (id) => document.getElementById(id);
const el = (t, p = {}, ...k) => { const e = document.createElement(t); for (const a in p) a in e ? (e[a] = p[a]) : e.setAttribute(a, p[a]); e.append(...k); return e; };
export const ICON = {
  worm: '<g fill="none" stroke="#9d8bff" stroke-width="3.4" stroke-linecap="round"><path d="M24 24c0-4 6-4 6 1 0 7-12 7-12-2 0-11 19-11 19 3 0 15-27 15-27-4C10 6 30 3 38 11"/></g><circle cx="24" cy="24" r="2.6" fill="#fff"/>',
  burn: '<path d="M8 20h17l6 4-6 4H8z" fill="#f4eee0"/><path d="M31 15c9 1 13 5 15 9-2 4-6 8-15 9 3-6 3-12 0-18z" fill="#ff7a2a"/><path d="M32 19c5 1 7 3 8 5-1 2-3 4-8 5 2-3 2-7 0-10z" fill="#ffe26a"/><path d="M4 12h12M2 36h14" stroke="#f4eee0" stroke-width="3"/>',
  hole: '<ellipse cx="24" cy="24" rx="22" ry="7" fill="none" stroke="#ff9a3c" stroke-width="4"/><circle cx="24" cy="24" r="10.5" fill="#050308" stroke="#ffd9a0" stroke-width="2"/><path d="M3 26c6 6 36 6 42 0" fill="none" stroke="#ffc06a" stroke-width="4"/>',
  comet: '<path d="M6 42 27 14l7 7z" fill="#46b7ff" opacity=".65"/><path d="M12 44 31 17l5 6z" fill="#bfeaff"/><circle cx="34" cy="14" r="9" fill="#fff"/><circle cx="31" cy="12" r="2.6" fill="#9ac7dd"/><circle cx="37" cy="17" r="1.9" fill="#9ac7dd"/>',
  shield: '<path d="M24 5C9 5 3 15 3 24s6 19 21 19 21-10 21-19S39 5 24 5z" fill="none" stroke="#5fe0ff" stroke-width="3"/><path d="M24 11c-8 0-12 6-12 13s4 13 12 13 12-6 12-13-4-13-12-13z" fill="none" stroke="#5fe0ff" stroke-width="2.4" opacity=".7"/><path d="m24 15 6 15-6-3-6 3z" fill="#f4eee0"/>',
  time: '<path d="M12 5h24v5c0 8-8 10-8 14s8 6 8 14v5H12v-5c0-8 8-10 8-14s-8-6-8-14z" fill="none" stroke="#f4eee0" stroke-width="3.2" stroke-linejoin="round"/><path d="M17 12h14c-1 5-6 7-7 9-1-2-6-4-7-9zM16 39c1-6 6-6 8-9 2 3 7 3 8 9z" fill="#ff5a6e"/>',
};
// a small picture of each world, drawn in a 44 x 44 box
const DISC = {
  moon: '<circle cx="22" cy="22" r="20" fill="#d9d2c4"/><path d="M31 5a20 20 0 1 1-26 27A22 22 0 0 0 31 5z" fill="#a39b8e" opacity=".55"/><circle cx="16" cy="15" r="4.5" fill="#aaa294"/><circle cx="28" cy="25" r="6" fill="#aaa294"/><circle cx="14" cy="29" r="2.6" fill="#aaa294"/>',
  mars: '<circle cx="22" cy="22" r="20" fill="#d9663a"/><path d="M3 17c8 3 14-2 21 1s12 1 17-1v7c-9 5-15-1-22 1s-11 1-17-1z" fill="#a83e23"/><path d="M14 4c5 2 11 2 16 0a20 20 0 0 0-16 0z" fill="#fbe9d8"/>',
  europa: '<circle cx="22" cy="22" r="20" fill="#d6f2ef"/><g fill="none" stroke="#b4552f" stroke-width="1.8"><path d="M4 14c12 2 22 12 36 12M10 6c4 14 8 22 22 34M2 27c14-4 24-14 36-17"/></g>',
  rings: '<circle cx="22" cy="22" r="13" fill="#e9bd80"/><path d="M9.5 19h25M9.5 25h25" stroke="#c48a4e" stroke-width="3"/><ellipse cx="22" cy="22" rx="21" ry="6" fill="none" stroke="#f7e2bd" stroke-width="3.2" transform="rotate(-18 22 22)"/><path d="M10 17a13 13 0 0 1 24 0z" fill="#e9bd80"/>',
  janssen: '<circle cx="22" cy="22" r="20" fill="#3a1518"/><g fill="none" stroke="#ff7a2a" stroke-width="2.6"><path d="M4 18l9 3 5-8 9 6 6-8M7 33l9-5 8 6 7-9 9 3M18 13l-2 15M31 25l2-14"/></g>',
  horizon: '<ellipse cx="22" cy="22" rx="21" ry="6.5" fill="none" stroke="#ff9a3c" stroke-width="4"/><circle cx="22" cy="22" r="11" fill="#050308" stroke="#ffe0b0" stroke-width="2.4"/><path d="M2 24c6 6 34 6 40 0" fill="none" stroke="#ffc06a" stroke-width="4"/>',
  trappist: '<circle cx="22" cy="22" r="20" fill="#143f3d"/><path d="M4 26c5-9 10 2 16-8s9 4 20-3v9a20 20 0 0 1-36 2z" fill="#0b2a2c"/><g fill="#5ff5e0"><circle cx="13" cy="15" r="2.2"/><circle cx="27" cy="11" r="1.6"/><circle cx="31" cy="24" r="2"/><circle cx="18" cy="31" r="1.5"/></g><circle cx="35" cy="9" r="5" fill="#ff7a4a"/>',
  hycean: '<circle cx="22" cy="22" r="20" fill="#1aa7c9"/><path d="M3 20c6-4 9 3 15 0s9-4 15-1 7 1 9 0a20 20 0 0 1-39 7z" fill="#0d5f94"/><path d="M8 13c4-3 8 1 12-1s8-3 14 1" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><circle cx="30" cy="30" r="3" fill="#ffd66a"/>',
  belt: '<circle cx="22" cy="22" r="20" fill="#191b22"/><g fill="#8d857b"><path d="M8 18l5-4 6 2 1 6-6 4-6-3z"/><path d="M25 9l5-1 3 4-3 4-5-2z"/><path d="M24 27l7-2 5 5-3 6-8-1z"/><path d="M12 31l4-1 2 4-4 2z"/></g><circle cx="35" cy="17" r="1.6" fill="#ffb02e"/>',
  titan: '<circle cx="22" cy="22" r="20" fill="#e09a3a"/><path d="M3 18c9-4 14 3 22 0s11-2 16 0a20 20 0 0 0-38 0z" fill="#f4c777"/><path d="M4 28c8 3 12-2 19 0s11 3 17 0a20 20 0 0 1-36 0z" fill="#8c4a28"/><g fill="#5ff0ff"><path d="M13 30h2v-8h-2zM18 30h2V17h-2zM23 30h2v-10h-2zM28 30h2v-6h-2z"/></g>',
  mercury: '<circle cx="22" cy="22" r="20" fill="#6d6660"/><path d="M22 2a20 20 0 0 1 0 40 27 27 0 0 0 0-40z" fill="#fff0c4"/><g fill="#4d4742"><circle cx="12" cy="17" r="4"/><circle cx="17" cy="30" r="3"/><circle cx="9" cy="27" r="1.8"/></g>',
  neptune: '<circle cx="22" cy="22" r="20" fill="#2a5be0"/><path d="M3 16c10 4 15-3 24 0s11 1 14-1v6c-7 4-13-2-21 0s-12 3-18 0z" fill="#5b93ff"/><ellipse cx="29" cy="29" rx="6" ry="3" fill="#14328f"/><path d="M9 33c4-2 7 0 11-1" stroke="#dff0ff" stroke-width="2" fill="none" stroke-linecap="round"/>',
  pulsar: '<circle cx="22" cy="22" r="20" fill="#140a2c"/><path d="M2 6l19 14 2 3zM42 38L23 24l-2-3z" fill="#c8a6ff"/><circle cx="22" cy="22" r="5" fill="#fff"/><g fill="none" stroke="#ff5fd2" stroke-width="1.6"><ellipse cx="22" cy="22" rx="8" ry="15" transform="rotate(35 22 22)"/><ellipse cx="22" cy="22" rx="15" ry="8" transform="rotate(35 22 22)"/></g>',
  nebula: '<circle cx="22" cy="22" r="20" fill="#10262b"/><path d="M9 38c1-12 2-22 6-28 2 6 1 14 4 19 2-7 3-13 7-17 1 8 0 16 3 22 2-4 4-6 6-7a20 20 0 0 1-26 11z" fill="#e0a24a"/><circle cx="31" cy="12" r="2" fill="#bfe9ff"/><circle cx="12" cy="10" r="1.3" fill="#fff"/>',
};
// Each world as a small travel poster: its own sky, its globe, and the road running off to the horizon in its lights.
let pid = 0;
function poster(id, w = 104, at = 0) {
  const l = lookOf(id) || {}, g = 'pg' + pid++, R = w * 0.36, x = w * (0.62 - 0.24 * ((at * 0.618) % 1)), hz = 92;
  const st = Array.from({ length: 9 }, (_, i) => `<circle cx="${(i * 37 + at * 11) % w}" cy="${(i * 23 + 7) % 60}" r="${i % 3 ? 0.6 : 1}" fill="#fff" opacity=".8"/>`).join('');
  return `<svg viewBox="0 0 ${w} 142" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${l.top}"/><stop offset=".4" stop-color="${l.mid}"/><stop offset=".65" stop-color="${l.posterSky || l.hor}"/></linearGradient><linearGradient id="${g}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${l.ui}"/><stop offset="1" stop-color="#05060c"/></linearGradient></defs>
    <rect width="${w}" height="142" fill="url(#${g})"/>${(l.stars ?? 0) > 0.2 ? st : ''}<g transform="translate(${x - R} ${46 - R}) scale(${R / 22})">${DISC[id] || ''}</g>
    <path d="M0 ${hz}h${w}v50H0z" fill="url(#${g}b)"/><path d="M${w * 0.56} ${hz}L${w * 0.02} 142H${w}L${w * 0.6} ${hz}z" fill="${l.track}"/><path d="M${w * 0.56} ${hz}L${w * 0.02} 142M${w * 0.6} ${hz}L${w} 142" stroke="${l.glow}" stroke-width="1.6" fill="none"/></svg>`;
}
function chain(ids, w = 150) { // a route: its worlds strung along one line of light
  const l = lookOf(ids[0]) || {}, m = lookOf(ids[ids.length - 1]) || {}, g = 'pg' + pid++, n = Math.min(ids.length, 6), pt = (i) => { const u = n > 1 ? i / (n - 1) : 0; return [22 + u * (w - 46), 66 - 28 * u + 9 * Math.sin(u * 5.5 + n), (n > 3 ? 12 : 17) - 3 * u]; };
  const P = ids.slice(0, n).map((_, i) => pt(i)), line = P.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)).join('');
  return `<svg viewBox="0 0 ${w} 142" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="${g}" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="${l.ui}"/><stop offset="1" stop-color="${m.ui}"/></linearGradient></defs><rect width="${w}" height="142" fill="url(#${g})"/><path d="M0 ${P[0][1] + 16}L${line.slice(1)}L${w} ${P[n - 1][1] - 12}" fill="none" stroke="${m.accent}" stroke-width="2.4" stroke-linejoin="round"/>${ids.slice(0, n).map((id, i) => `<g transform="translate(${P[i][0] - P[i][2]} ${P[i][1] - P[i][2]}) scale(${P[i][2] / 22})">${DISC[id] || ''}</g>`).join('')}</svg>`;
}
export function theme(l) { const s = document.documentElement.style; s.setProperty('--ui', l.ui); s.setProperty('--ink', l.ink); s.setProperty('--accent', l.accent); s.setProperty('--on', l.on); document.querySelector('meta[name=theme-color]').content = l.ui; }
const places = (c) => c.sectors.map((id) => LOCATIONS[id].place.replace(/^(The|A) /, (m) => m.toLowerCase())).join(', ').replace(/^./, (m) => m.toUpperCase());

export function buildLobby(G) {
  $('ships').append(...SHIPS.map((q, i) => { const b = el('button', { type: 'button', title: q.name, onclick: () => G.setMe({ kind: i }) }, el('i')); b.setAttribute('aria-label', q.name); b.style.setProperty('--sil', `url(${silhouette(i)})`); return b; }));
  $('colors').append(...COLORS.map((c, i) => { const b = el('button', { type: 'button', onclick: () => G.setMe({ color: i }) }); b.style.background = c; b.setAttribute('aria-label', 'Colour ' + (i + 1)); return b; }));
  const seg = (id, key, opts) => $(id).append(...opts.map(([v, t]) => { const b = el('button', { type: 'button', textContent: t, onclick: () => G.setSel({ [key]: v }) }); b.dataset.v = v; return b; }));
  $('pic').append(...GFX.map(([v, t, d]) => { const b = el('button', { type: 'button', onclick: () => G.setPic(v) }, el('b', { textContent: t }), el('span', { textContent: d })); b.dataset.v = v; return b; })); // this player's own setting: not shared with the grid
  $('cams').append(...VIEWS.map((q, i) => { const b = el('button', { type: 'button', textContent: q.name, onclick: () => G.setView(i) }); b.dataset.v = i; return b; }));
  $('motion').append(...[[0, 'Full'], [1, 'Reduced']].map(([v, t]) => { const b = el('button', { type: 'button', textContent: t, onclick: () => G.setCalm(!!v) }); b.dataset.v = v; return b; }));
  // the menu shows one thing at a time: the ship on its track, or one panel of choices beside it
  const NAMES = { track: 'Track', ship: 'Ship', race: 'Rules', grid: 'Friends' }, lobby = $('lobby'); let from = null;
  G.open = (v) => { const home = !NAMES[v]; lobby.dataset.view = home ? 'home' : v; $('panel').hidden = home; for (const id of ['ctitle', 'picks', 'go']) $(id).inert = !home; for (const k in NAMES) $('pane-' + k).hidden = k !== v; if (!home) { from = document.activeElement; $('pTitle').textContent = NAMES[v]; $('pDone').focus({ preventScroll: true }); if (v === 'track') centre(G, true); } else { from?.focus?.({ preventScroll: true }); from = null; } G.reframe?.(); };
  for (const b of lobby.querySelectorAll('[data-open]')) b.onclick = () => G.open(lobby.dataset.view === b.dataset.open ? 'home' : b.dataset.open); $('pDone').onclick = () => G.open('home');
  for (const id of ['routes', 'worlds']) $(id).addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && $(id).scrollWidth > $(id).clientWidth) { $(id).scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
  seg('bots', 'b', [[0, 'None'], [3, '3'], [5, '5'], [7, '7']]); seg('skill', 'k', [[0, 'Cadet'], [1, 'Pilot'], [2, 'Ace']]); seg('laps', 'l', [[1, '1'], [2, '2'], [3, '3'], [5, '5']]);
  COURSES.forEach((c, i) => {
    const route = c.kind === 'route';
    const b = el('button', { type: 'button', className: route ? 'card wide' : 'card', onclick: () => G.setSel({ c: i }) }); b.dataset.c = i; b.innerHTML = route ? chain(c.sectors) : poster(c.sectors[0], 104, i);
    b.append(el('span', {}, c.name, ...(route ? [el('small', { textContent: `${c.sectors.length} worlds` })] : []))); $(route ? 'routes' : 'worlds').append(b);
  });
  $('itemList').append(...Object.entries(ITEMS).map(([k, v]) => { const li = el('li'); li.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true">${ICON[k]}</svg>`; li.append(el('div', {}, el('b', { textContent: v.name }), v.hint)); return li; }));
}
const press = (id, on) => [...$(id).children].forEach((b, i) => b.setAttribute('aria-pressed', on(b, i)));
const GFX = [['auto', 'Auto', 'Picks what suits your device and adjusts to keep the race smooth'], [0, 'Low', 'Smoothest. For older phones and saving battery'], [1, 'Medium', 'Reflections, shadows and glow. For most phones'], [2, 'High', 'All the scenery, sun shafts, finest reflections. For most laptops'], [3, 'Ultra', 'High, at the full sharpness of your screen. Needs a strong graphics card']];
export function drawGfx(G) { // the Graphics sheet: the preset in use, and what it is giving you right now
  const p = G.dev.post, name = ['Low', 'Medium', 'High'][p.q]; for (const b of $('pic').children) b.setAttribute('aria-pressed', b.dataset.v === String(G.pic));
  $('picNote').textContent = `Now drawing ${p.w} × ${p.h} at ${Math.round(G.fps)} frames a second.` + (G.pic !== 'auto' ? '' : p.lowered ? ` Auto went down to ${name} because frames were slow.` : ` Auto is using ${name}.`);
}
export function drawSound(G) { const s = G.sound; $('sndOn').setAttribute('aria-pressed', s.on); $('sndOff').setAttribute('aria-pressed', !s.on); $('vSnd').textContent = s.on ? 'On' : 'Off'; for (const k in s.vol) { const v = Math.round(s.vol[k] * 100), i = $('v_' + k); if (+i.value !== v) i.value = v; i.nextElementSibling.textContent = v; } }
let shown = -1;
// bring the chosen track's poster into view
function centre(G, now) { const b = document.querySelector(`[data-c="${G.sel.c}"]`), l = b?.parentElement; if (l) l.scrollTo({ left: b.offsetLeft - (l.clientWidth - b.offsetWidth) / 2, behavior: now ? 'auto' : 'smooth' }); }
export function drawLobby(G) {
  const c = COURSES[G.sel.c], loc = LOCATIONS[c.sectors[0]], s = SHIPS[G.me.kind], route = c.kind === 'route'; $('fresh').hidden = !G.fresh;
  press('ships', (b, i) => i === G.me.kind); $('ships').style.setProperty('--paint', COLORS[G.me.color] === '#f4efe4' ? '#7d8390' : COLORS[G.me.color]); press('cams', (b) => +b.dataset.v === G.dev.director.view); press('motion', (b) => !!+b.dataset.v === G.calm); press('colors', (b, i) => i === G.me.color); press('bots', (b) => +b.dataset.v === G.sel.b); press('skill', (b) => +b.dataset.v === G.sel.k); press('laps', (b) => +b.dataset.v === G.sel.l);
  for (const b of $('pane-track').querySelectorAll('button')) b.setAttribute('aria-pressed', +b.dataset.c === G.sel.c);
  $('vGfx').textContent = GFX.find((g) => g[0] === G.pic)?.[1] || 'Auto'; $('helpBtn').hidden = Object.keys(G.best).length > 0; // (once you have flown a lap it is found under Settings)
  if (shown !== G.sel.c) { shown = G.sel.c; centre(G, !G.shownOnce || G.calm); G.shownOnce = true; }
  const bars = [['Top speed', (s.top - 110) / 16], ['Launch', (s.acc - 36) / 30], ['Handling', (s.turn - 1.4) / 0.9], ['Boost', (s.boost - 0.6) / 0.75], ['Weight', (s.mass - 0.5) / 1.2]]; $('shipName').textContent = s.name; $('shipNote').textContent = s.note;
  $('stats').replaceChildren(...bars.flatMap(([n, v]) => { const f = el('b'); f.style.width = Math.max(4, Math.min(100, v * 100)) + '%'; return [el('span', { textContent: n }), el('i', {}, f)]; }));
  $('cName').textContent = c.name; $('cPlace').textContent = route ? c.blurb : loc.place; const best = G.best[c.id];
  $('cBest').textContent = best ? 'Best lap ' + fmtTime(best) : ''; $('tInfo').replaceChildren(el('b', { textContent: c.name }), ' ' + (route ? places(c) : loc.twist));
  $('vTrack').textContent = 'Change'; $('vShip').textContent = s.name; $('vRace').textContent = `${G.sel.l} lap${G.sel.l > 1 ? 's' : ''}, ${G.sel.b || 'no'} rivals`;
  const live = G.net.state === 'live', ps = [{ n: G.me.name, c: G.me.color, pts: G.pts, me: 1 }, ...G.pilots()];
  $('gridName').textContent = G.net.grid === 'open' ? 'Open grid' : 'Private grid ' + G.net.grid; $('priv').textContent = G.net.grid === 'open' ? 'Make a private grid' : 'Back to the open grid';
  $('net').textContent = (!live ? 'Not connected to other pilots. You can still race the rivals.' : ps.length === 1 ? 'Connected. Anyone who opens this page joins you here.' : `${ps.length} pilots here. Anyone can pick the course and start.`) + (live && G.net.kind === 'p2p' ? ' Pilots here are linked browser to browser, so they can see each other\'s network address.' : '');
  $('pilots').replaceChildren(...ps.map((p) => { const i = el('i'); i.style.background = COLORS[p.c]; return el('li', {}, i, el('span', { textContent: p.n + (p.me ? ' (you)' : p.busy ? ' (racing)' : '') }), el('b', { textContent: p.pts + ' pts' })); }));
  $('nPilots').textContent = ps.length > 1 ? ps.length : '';
  const w = G.watchable(); $('go').textContent = w ? 'Watch the race' : ps.length > 1 ? `Start race for ${ps.length}` : 'Start race';
}
// The heads-up display. Text and nodes are touched only when what they show has changed.
// the lap count always stands in the same place; a one-lap route names the world it is in there instead
const nameOf = (id) => COURSES.find((c) => c.kind === 'single' && c.sectors[0] === id)?.name || LOCATIONS[id].place;
let cur = null, routeKey = '', boardKey = '', rankWas = 0; const memo = new Map(), q1 = (s) => document.querySelector(s);
const put = (el0, v) => { if (memo.get(el0) !== v) { memo.set(el0, v); el0.textContent = v; } };
let H; const hudEls = () => (H ||= { rank: q1('#rank b'), of: q1('#rank span'), lap: q1('#lap b'), prog: q1('#prog i'), kmh: q1('#speed b'), unit: q1('#speed span'), val: q1('#speed .val'), chg: q1('#speed .chg'), drift: [...q1('#drift').children] });
// the speedometer is a row of short dashes: this is the dash pattern lit up to v (0..1), out of a path 100 long
const dashes = (v) => { const n = Math.round(Math.max(0, Math.min(1, v)) * 41); return '1.55 .85 '.repeat(n) + '0 200'; };
export function drawHud(G, list, me) {
  const E = hudEls(), n = list.length, r = Math.max(0, list.indexOf(me)) + 1, T = G.T, p = me.p; put(E.rank, r); put(E.of, '/' + n);
  if (rankWas && rankWas !== r && G.t > 1) { E.rank.className = ''; void E.rank.offsetWidth; E.rank.className = r < rankWas ? 'up' : 'down'; } rankWas = r;
  const lap = Math.min(G.race.l, Math.max(1, Math.floor(p.d / T.L) + 1)), lapText = me.fin ? 'Finished' : lap === G.race.l && G.race.l > 1 ? 'Final lap' : `Lap ${lap} of ${G.race.l}`;
  put(E.lap, T.multi && G.race.l === 1 && !me.fin ? nameOf(T.loops[p.sec].id) : lapText); put($('clock'), fmtTime(me.fin || Math.max(1, G.t * 1000)));
  const L = T.loops[p.sec].L; E.prog.style.transform = `scaleX(${me.fin ? 1 : p.d < 0 ? 0 : (T.local(p.d, p.sec) / L).toFixed(3)})`;
  const key = T.multi ? `${G.race.i}|${p.sec}|${lap}|${me.fin ? 1 : 0}` : ''; if (key !== routeKey) { routeKey = key; $('route').replaceChildren(...(T.multi ? T.loops.map((_, k) => el('i', { className: k === p.sec ? 'on' : k < p.sec ? 'done' : '' })) : [])); }
  put(E.kmh, p.hyp > 0 ? '299792' : Math.round(p.vs * 10)); put(E.unit, p.hyp > 0 ? 'km/s' : 'km/h'); const st = p.boost > 0 ? 'boost' : ''; if ($('speed').dataset.state !== st) $('speed').dataset.state = st;
  const d = dashes(p.hyp > 0 ? 1 : p.vs / 175); if (memo.get(E.val) !== d) { memo.set(E.val, d); E.val.style.strokeDasharray = d; } E.chg.style.strokeDasharray = `${(Math.min(1, p.boost / 1.6) * 100).toFixed(0)} 200`;
  $('drift').classList.toggle('on', !!p.drift); if (p.drift) [[0, 0.5], [0.5, 1.15], [1.15, 1.9]].forEach(([a, b], i) => E.drift[i].style.setProperty('--v', Math.max(0, Math.min(1, (p.charge - a) / (b - a))).toFixed(2)));
  // the field, with the gap to you in seconds
  const rows = list.slice(0, 8).map((e, i) => { const g = e === me || e.gone || p.vs < 20 ? '' : e.fin || me.fin ? '' : ((e.p.d - p.d) / Math.max(60, p.vs)).toFixed(1).replace(/^(?!-)/, '+').replace(/^\+0\.0$|^-0\.0$/, ''); return [i + 1, e, g]; }), bk = rows.map(([i, e, g]) => i + e.id + g + e.name).join();
  if (bk !== boardKey) { boardKey = bk; $('board').replaceChildren(...rows.map(([i, e, g]) => { const q = el('i'); q.style.background = COLORS[e.color]; return el('li', { className: e === me ? 'me' : '' }, el('u', { textContent: i }), q, e.name, el('em', { textContent: g })); })); }
  const it = G.spec ? '' : p.item || '-'; if (it !== cur) { cur = it; $('item').hidden = !ITEMS[it]; $('tItem').classList.toggle('empty', !ITEMS[it]); q1('#item svg').innerHTML = q1('#tItem svg').innerHTML = ICON[it] || ''; $('item').classList.toggle('has', !!ITEMS[it]); q1('#item p').replaceChildren(ITEMS[it]?.name || '', el('small', { textContent: ITEMS[it] ? 'Press Space' : 'Fly through a crystal' })); if (ITEMS[it]) { $('item').classList.remove('pop'); void $('item').offsetWidth; $('item').classList.add('pop'); } }
}
export function count(t) { const c = $('count'); c.textContent = t; c.classList.remove('hit'); if (t) { void c.offsetWidth; c.classList.add('hit'); } }
let mt; export function say(t, ms = 1500) { const m = $('msg'); m.textContent = t; m.classList.add('on'); clearTimeout(mt); mt = setTimeout(() => m.classList.remove('on'), ms); }
// minimap of the circuit the camera's ship is on
let base;
export function mapInit(lp) {
  const c = $('map'), P = lp.P; let a = 1e9, b = -1e9, d = 1e9, e = -1e9; for (const p of P) { a = Math.min(a, p.x); b = Math.max(b, p.x); d = Math.min(d, p.z); e = Math.max(e, p.z); }
  const k = 284 / Math.max(b - a, e - d), ox = (320 - (b - a) * k) / 2 - a * k, oy = (320 - (e - d) * k) / 2 - d * k; base = document.createElement('canvas'); base.width = base.height = 320; const x = base.getContext('2d'); x.lineCap = x.lineJoin = 'round';
  const path = (on) => { x.beginPath(); let pen = false; P.forEach((p, i) => { if (!on(i)) { pen = false; return; } if (pen) x.lineTo(p.x * k + ox, p.z * k + oy); else x.moveTo(p.x * k + ox, p.z * k + oy); pen = true; }); };
  path(() => true); x.strokeStyle = '#0009'; x.lineWidth = 19; x.stroke(); path((i) => !lp.fly[i]); x.strokeStyle = '#fff'; x.lineWidth = 8; x.stroke(); path((i) => lp.cs[i] * lp.w[i] > 0.3); x.strokeStyle = lookOf(lp.id)?.glow || '#fff'; x.lineWidth = 8; x.stroke(); // half-pipes in the world's light
 
  path((i) => lp.fly[i]); x.setLineDash([3, 12]); x.strokeStyle = '#fff'; x.lineWidth = 5; x.stroke(); x.setLineDash([]); // free flight is dotted
  x.fillStyle = '#111'; x.fillRect(P[0].x * k + ox - 9, P[0].z * k + oy - 3, 18, 6); base.f = (p) => [p.x * k + ox, p.z * k + oy]; base.lp = lp; c.getContext('2d').clearRect(0, 0, 320, 320);
}
export function mapDraw(T, list, me) { const x = $('map').getContext('2d'), lp = base.lp; x.clearRect(0, 0, 320, 320); x.drawImage(base, 0, 0); for (const e of [...list.filter((q) => q !== me).reverse(), me]) { if (T.loops[e.p.sec] !== lp) continue; const [a, b] = base.f(lp.P[lp.idx(T.local(e.p.d, e.p.sec))]); x.beginPath(); x.arc(a, b, e === me ? 14 : 10, 0, 7); x.fillStyle = COLORS[e.color]; x.fill(); x.lineWidth = e === me ? 5 : 3; x.strokeStyle = e === me ? '#fff' : '#111'; x.stroke(); } }
export const POINTS = [15, 12, 10, 8, 6, 5, 4, 3, 2, 1];
export function drawResults(G, list, me) {
  const lead = list[0]?.fin, c = COURSES[G.race.c]; $('rSub').textContent = `${c.name}, ${G.race.l} ${G.race.l === 1 ? 'lap' : 'laps'}` + (me?.best ? `. Your best lap ${fmtTime(me.best)}` : '');
  $('results').replaceChildren(...list.map((e, i) => { const q = el('i'); q.style.background = COLORS[e.color]; return el('li', { className: e === me ? 'me' : '' }, el('b', { textContent: i + 1 }), q, el('em', { textContent: e.name }), el('span', { textContent: e.fin ? (i ? '+' + ((e.fin - lead) / 1000).toFixed(2) + ' s' : fmtTime(e.fin)) : e.gone ? 'Out' : 'Racing' }), el('span', { textContent: e.gone && !e.fin ? '' : `${POINTS[i] || 0} pts` })); }));
  $('replay').hidden = !G.dev.cinema.canReplay(); const w = G.waiting(); $('again').disabled = w.length > 0; $('again').textContent = w.length ? 'Waiting for ' + (w.length > 1 ? w.length + ' pilots' : w[0]) : 'Fly ' + COURSES[(G.race.c + 1) % COURSES.length].name;
}
