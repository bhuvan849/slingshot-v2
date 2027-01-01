// Slingshot: game state, entities, race flow, multiplayer and the frame loop. Everything visual lives in the
// modules this file calls: world/ (places and the circuit), ships, fx, camera, post.
import * as THREE from 'three';
import { clamp, mod, rng, smooth, fmtTime, page } from './util.js';
import { COURSES, LOCATIONS } from './courses.js';
import { Track } from './track.js';
import { SHIPS, WARP, HYPER, newShip, place, step, interact, attitude, rollItem, transform, shove, swapTo, power } from './physics.js';
import { FORMS, fxOf } from './forms.js';
import { Combat } from './combat.js';
import { LASTS, meshFor, dropPow, tend } from './powers.js';
import { MISSIONS, Mission, settle, starsOf, storyOpen, nextMission, brief } from './story.js';
import { Front } from './front.js';
import { drive, unleash, wield, RIVALS } from './ai.js';
import { CUPS, FINISH, MEDALS, medal, cupOpen, shipOpen, formOpen, TALES, HANGAR, finishOpen, inThree, readCareer, course } from './career.js';
import { Ghost } from './ghost.js';
import { World, loadLocation } from './world/world.js';
import { Weather, dropMat, KIND_OF } from './world/weather.js';
import { createShip, shipSky, dark, ghostHull, label, disposeOf, COLORS } from './ships.js';
import { FX } from './fx.js';
import { CameraDirector, VIEWS } from './camera.js';
import { Post } from './post.js';
import { Cinema, INTRO, COUNT } from './cinema.js';
import { Net } from './net.js';
import { Sound } from './audio.js';
import { drawGuide } from './guide.js';
import { $, buildLobby, drawLobby, drawGfx, drawSound, drawHud, drawResults, drawTable, count, theme, say, mapInit, mapDraw, playScene, sceneOn, radio, POINTS, ICON, formIcon } from './ui.js';

const V = THREE.Vector3, now = () => performance.now();
const touch = matchMedia('(pointer:coarse)').matches;
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('slingshot2.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('slingshot2.' + k, JSON.stringify(v)); } catch { /* storage can be blocked */ } } };
const pick = (a) => a[Math.floor(Math.random() * a.length)], num = (v, d = 0) => (Number.isFinite(v) ? v : d), r2 = (v) => Math.round(v * 100) / 100;

const G = {
  mode: 'lobby', race: null, spec: false, t: 0, go: 0, ents: new Map(), objs: [], evq: [], seq: 0, seen: new Map(), pts: 0, best: store.get('best', {}), jt: Date.now(), away: false,
  me: { name: store.get('name', '') || `${pick(['Comet', 'Nova', 'Quasar', 'Orbit', 'Umbra', 'Zenith'])} ${pick(['Fox', 'Wren', 'Otter', 'Lynx', 'Heron', 'Moth'])}`, kind: store.get('kind', 0), color: store.get('color', Math.floor(Math.random() * 8)), skin: store.get('skin', 0) | 0 },
  solo: '', ghost: null, laps: [], trial: store.get('trial', false) === true, // solo: '' an ordinary race, 'trial' alone against the clock, 'cup' a race of a cup. Neither of those is shared with the grid
  sel: { c: 0, b: 5, k: 1, u: 0, w: 0, l: COURSES[0].laps, t: 0, ...store.get('sel', {}) }, net: new Net(), sound: new Sound(),
  T: null, worlds: [], world: null, sec: 0, ts: 1, buildQ: [], hyFade: 0, errors: [],
};
{ const s = store.get('snd', {}); G.sound.on = s.on !== false; for (const k in G.sound.vol) if (Number.isFinite(s[k])) G.sound.vol[k] = clamp(s[k], 0, 1); }
G.career = readCareer(store.get('career', null), G.me.kind | 0); { const s = G.sel.id ? COURSES.findIndex((c) => c.id === G.sel.id) : -1; if (s >= 0) G.sel.c = s; else if (!store.get('career', null)) { G.sel.c = 0; } } // (tracks are remembered by name: their order changes when worlds are added)
if (!shipOpen(G.career, G.me.kind)) G.me.kind = 0; if (!finishOpen(G.career, G.best, G.me.skin = clamp(G.me.skin, 0, FINISH.length - 1))) G.me.skin = 0;
const saveCareer = () => store.set('career', G.career); saveCareer();
G.calm = store.get('calm', matchMedia('(prefers-reduced-motion:reduce)').matches); G.sel.t = 0; G.sel.c = clamp(G.sel.c | 0, 0, COURSES.length - 1); window.slingshot = G; // slingshot.lab has hooks for testing
addEventListener('error', (e) => G.errors.push(String(e.message)));

// ------------------------------------------------------------------ renderer, camera, effects
const cam = new THREE.PerspectiveCamera(62, 1, 0.4, 16000); cam.layers.enable(1); // layer 1 holds what the reflections leave out
const post = new Post($('view'), cam, touch), director = new CameraDirector(cam), fx = new FX(); fx.o.userData.keep = true;
director.view = clamp(store.get('view', 0) | 0, 0, VIEWS.length - 1);
G.setView = (i) => { director.view = i; store.set('view', i); drawLobby(G); G.sound.boot(); G.sound.play('click'); }; G.setCalm = (v) => { G.calm = v; store.set('calm', v); drawLobby(G); G.sound.boot(); G.sound.play('click'); };
G.cycleView = () => { const n = director.cycle(); store.set('view', director.view); if (G.mode === 'race') say(`${n} view`, 900); };
let cinema = null; // the filmed parts of the game: set up below, once there is a race to film
function frameView() { // in the lobby, centre the ship in the part of the page the panels leave free, and stand back until it fits there
  const w = innerWidth, h = innerHeight; cam.clearViewOffset();
  if (G.mode === 'race' && (cinema?.kind === 'podium' || (G.done && !cinema?.kind)) && !$('sheet').hidden) { const r = $('sheet').firstElementChild.getBoundingClientRect(); if (w > h) cam.setViewOffset(w, h, (w - r.left) / 2, 0, w, h); else cam.setViewOffset(w, h, 0, (h - r.top) / 2, w, h); }
  if (G.mode === 'lobby') { const r = $('stage').getBoundingClientRect(), bw = Math.max(120, r.width * 0.8), bh = Math.max(90, r.height + h * 0.06); G.lobbyR = clamp((9.5 * h) / (0.728 * Math.min(bw, bh * 2.1)), 11, 46); cam.setViewOffset(w, h, w / 2 - (r.left + r.width / 2), h / 2 - (r.top + r.height * 0.5), w, h); }
  cam.updateProjectionMatrix();
}
G.reframe = frameView; const size = () => { G.still = ''; post.size(); frameView(); };
addEventListener('resize', size);

// ------------------------------------------------------------------ worlds: one per sector, built when needed, a few kept
const locs = new Map(), coming = new Map(), worldCache = new Map();
// The code of these worlds, fetched if it is not here yet. One that will not load gets a plain sky, and the race goes on.
const need = (ids) => Promise.all([...new Set(ids)].map((id) => { if (locs.has(id)) return null; if (!coming.has(id)) coming.set(id, loadLocation(id).catch(() => new Promise((r) => setTimeout(r, 1500)).then(() => loadLocation(id))).then((m) => locs.set(id, m), (e) => { G.broken[id] = String(e?.message || e); console.warn(`World "${id}" failed to load: ${G.broken[id]}`); locs.set(id, PLAIN); })); return coming.get(id); }));
const lacking = (T) => T.loops.some((l) => !locs.has(l.id)), needAll = (T) => need(T.loops.map((l) => l.id));
const keyOf = (k, T = G.T) => `${T.loops[k].id}${T.multi ? '+gate' : ''}${k === 0 ? '+finish' : ''}`;
// Build a sector's world: its land, scenery and circuit, and the sky baked into a reflection map. This blocks for
// 0.05 to 0.6 s, so it is only done where a pause cannot be seen. The world is not ready to draw yet.
function makeWorld(k, T = G.T) {
  const id = T.loops[k].id, opt = { gate: T.multi, finish: k === 0 }, t0 = now(); let w;
  try { w = new World(T.loops[k], locs.get(id), post.q, opt); } catch (e) { G.broken[id] = String(e?.stack || e); console.warn(`World "${id}" failed to build: ${G.broken[id]}`); w = new World(T.loops[k], PLAIN, post.q, opt); }
  w.phone = touch; w.fleet = G.ents; if (post.ultra) w.fine(true); w.q0 = post.q; w.key = keyOf(k, T); w.buildMs = w.jsMs = Math.round(now() - t0); worldCache.set(w.key, w); return w;
}
// First draw of a world (off screen): uploads its geometry and completes its shaders. After this it can be shown
// without a stall.
function finish(w) { if (w.ready) return w; const t0 = now(); if (!w.env) w.bake(post.gl); post.prime(w); { const look = (o) => { if (o.isLight || o.userData.keep) return; if (!o.visible) (post.unseen ||= []).push(o); else for (const c of o.children) look(c); }; w.scene.children.forEach(look); } w.ready = true; w.buildMs += Math.round(now() - t0); return w; }
// The world of sector k, ready to draw now. If it was not prepared ahead of time this blocks while it is built.
function getWorld(k) { const w = finish(worldCache.get(keyOf(k)) || makeWorld(k)); w.used = now(); G.worlds[k] = w; return w; }
// One ship with its trail, wake and name tag, never shown. While it is here the shaders of all ships stay compiled: they
// used to be dropped and compiled again whenever the ships of one race were cleared away for the next.
let spare = null; const spares = () => { if (spare) return []; const s = createShip(0, COLORS[0]), g = (spare = new THREE.Group()); g.add(s.o, label('x', COLORS[0])); fx.ambientMats(); (post.unseen ||= []).push(g); return [g, fx.o]; };
// Start getting sector k's world ready ahead of time: built now, its shaders compiled in the background, and its
// first draw done later by frame() at a quiet moment.
function prepare(k, T = G.T, told) {
  let w = worldCache.get(keyOf(k, T)); if (!w) { w = makeWorld(k, T); w.warm = post.warm(w, told, [...spares()]).then(() => paintSky(w)).then(() => { w.warmed = true; }); }
  w.used = now(); if (T === G.T) G.worlds[k] = w; return w;
}
// Paint the world's sky (world/sky.js) piece by piece, waiting for the graphics chip after each, so that what is on screen meanwhile keeps moving.
async function paintSky(w) {
  const gl = post.gl, c = gl.getContext(); while (w.paint && !w.gone) {
    const t = now(); let more = true; for (let i = 0; i < 4 && more; i++) more = w.paint.next(gl); if (!more) break; const f = c.fenceSync(c.SYNC_GPU_COMMANDS_COMPLETE, 0); c.flush(); do await new Promise((r) => setTimeout(r, 4)); while (!w.gone && now() - t < 1500 && c.clientWaitSync(f, 0, 0) === c.TIMEOUT_EXPIRED); c.deleteSync(f);
  }
}
function trimWorlds() { // keep the worlds this race is using; drop the stalest of the rest
  const live = new Set(G.worlds.filter(Boolean)), old = [...worldCache.values()].filter((w) => w !== G.world && w !== G.next).sort((a, b) => (live.has(a) - live.has(b)) || a.used - b.used);
  while (worldCache.size > 3 && old.length) { const w = old.shift(); worldCache.delete(w.key); const i = G.worlds.indexOf(w); if (i >= 0) G.worlds[i] = null; if (w.warm && !w.warmed) w.warm.then(() => w.dispose()); else w.dispose(); } // a world still compiling is let finish first
}
function setActive(k) {
  const w = getWorld(k); G.wx?.end(); G.wx = null; G.world?.veil(false); w.veil(false); G.sec = k; G.world = w; post.setScene(w.scene); w.scene.add(fx.o);
  const air = w.look.ambient;
  fx.setAmbient(air ? { ...air, count: Math.round(air.count * (post.q > 1 ? 1 : post.q > 0 ? 0.65 : 0.35)) } : null);
  if (G.mode === 'race' && G.race && G.wxOn !== false) G.wx = new Weather(w, G.race.i, G.wxKind || (G.mis?.m.front && KIND_OF[G.mis.m.front]));
  theme(w.look); mapInit(w.loop); G.sound.atmosphere(w.id); director.cue('cut');
  for (const e of G.ents.values()) e.trail?.reset();
}
// the worlds a route needs after its first: queued, and built where a hitch cannot be seen (see frame())
const aheadOf = (T) => (T.multi ? [...new Set([1, 2 % T.n])].filter((k) => k) : []);
// In the lobby the next worlds of the chosen route are built a moment after you settle on it, so that the countdown
// shot of the race does not have to stop for them.
// A world nobody has opened on this device yet can take the graphics driver seconds to get ready. With `calm` set the
// menu stays alive meanwhile: the old world stays up, the new one is made in the background and swapped in when it is
// done. Tapping through several tracks only ever finishes the last one.
let asked = 0;
function showCourse(c, calm = false, told) { G.shownC = c;
  const mine = ++asked, T = new Track(COURSES[c]), first = T.loops[0].id, have = worldCache.get(keyOf(0, T)), show = () => { G.busy = false; G.T = T; G.worlds = []; setActive(0); G.buildQ = aheadOf(T); G.buildT = now() + 900; trimWorlds(); };
  if ((!calm && locs.has(first)) || have?.ready) { show(); return; }
  G.busy = true; document.body.classList.add('busy'); G.coming = (async () => {
    await new Promise((r) => setTimeout(r, G.world ? 160 : 20)); if (mine !== asked) return;
    await need([first]); if (mine !== asked || G.mode === 'race') return;
    const w = (G.next = prepare(0, T, told)); await w.warm; if (mine !== asked || G.mode === 'race') return;
    finish(w); show(); lobbyShips(); frameView(); if (!document.body.classList.contains('boot')) drawLobby(G);
  })().catch((e) => { console.warn('world: ' + e); if (mine === asked) show(); }).then(() => { if (mine === asked) { G.busy = false; document.body.classList.remove('busy'); } });
}
// Run `then` once the first world of a track can be shown without a stall; the button that asked says so meanwhile.
function whenReady(c, b, then) {
  const T = new Track(COURSES[c]), w = worldCache.get(keyOf(0, T)); if (w?.ready || w?.warmed) return then(); const t = b.textContent, m = G.mode; b.textContent = 'Loading the track'; b.disabled = true;
  Promise.all([needAll(T), new Promise((r) => setTimeout(r, 30))]).then(() => { const q = (G.next = prepare(0, T)), done = () => { b.textContent = t; b.disabled = false; if (G.mode === m) { try { finish(q); } catch (e) { console.warn('world: ' + e); } then(); } }; (q.warm || Promise.resolve()).then(done, done); });
}
// wait until the world now being made (if any) is up
const settled = async () => { while (G.busy) await G.coming; };
// While the results are on screen: get the next track's world ready, so that Next race starts at once.
// what comes after this race: the next track in the list, the next race of the cup, or the same track again
const nextCourse = () => { if (G.solo === 'trial') return G.race.c; if (G.solo === 'story') return G.mis.stars ? course(MISSIONS[nextMission(G.career)].at) : G.race.c; const r = G.career.run; if (G.solo === 'cup') return r ? course(CUPS.find((c) => c.id === r.cup).tracks[r.i]) : G.race.c; return (G.race.c + 1) % COURSES.length; };
G.nextCourse = nextCourse;
function getNext() { const T = new Track(COURSES[nextCourse()]), k = keyOf(0, T); if (worldCache.get(k)) { G.next = worldCache.get(k); return; } setTimeout(() => needAll(T).then(() => { if (G.mode === 'race' && G.done) G.next = prepare(0, T); }), 1200); }
post.onTier = (q) => { for (const w of worldCache.values()) w.setQ(q); if (G.mode === 'lobby' && G.world) drawLobby(G); };
// The Graphics preset (lobby and race menu). A world is built for a level of detail, so changing the level builds the worlds again:
// the new one first, then the old ones are let go (ships are taken out of them first; they join the new scene on
// the next frame).
G.pic = (() => { const v = store.get('pic', 'auto'); return [0, 1, 2, 3].includes(v) ? v : 'auto'; })();
G.setPic = (v) => {
  if (v === G.pic || cinema.kind) return; G.pic = v; G.still = ''; store.set('pic', v); const had = G.world?.q0 ?? post.q; post.choose(v); for (const w of worldCache.values()) w.fine(post.ultra);
  if (post.q !== had) {
    const old = [...worldCache.values()], taken = G.world?.taken?.slice(); worldCache.clear(); G.next = null;
    const free = () => { for (const e of G.ents.values()) { e.ship?.o.removeFromParent(); e.contact?.removeFromParent(); e.tag?.removeFromParent(); } }, drop = () => { for (const w of old) { if (w.warm && !w.warmed) w.warm.then(() => w.dispose()); else w.dispose(); } };
    if (G.mode === 'lobby') { showCourse(G.sel.c, true); settled().then(() => { free(); drop(); }); }
    else { // in a race: the same place, built again, with what is lying on the track put back into it
      free(); G.worlds = []; setActive(G.sec); if (taken) G.world.taken?.set(taken);
      for (const o of G.objs) if (o.m) { o.m.removeFromParent(); o.m2?.removeFromParent(); if (o.sec === G.sec) { G.world.scene.add(o.m); if (o.m2) G.world.scene.add(o.m2); } }
      if (G.T.multi) { const nx = (G.sec + 1) % G.T.n; if (nx !== G.sec) G.buildQ = [nx]; } last = now(); drop();
    }
  }
  if (post.q !== had && G.warmKeep) settled().then(() => { if (G.world) for (const o of [G.warmKeep, fx.o, spare]) if (o) post.warmWith(o, G.world.scene); }); // the things kept ready are made ready for the new level too
  drawLobby(G); drawGfx(G); G.sound.boot(); G.sound.play('click');
};
G.fps = 0; let allIn, restOf = Promise.resolve(); G.allIn = new Promise((r) => (allIn = () => { G.all = true; r(); }));

// ------------------------------------------------------------------ ships in the scene
function ent(id, name, kind, color, bot, skin) { return { id, skin: clamp(skin | 0, 0, FINISH.length - 1), name: String(name || 'Pilot').slice(0, 16), kind: clamp(kind | 0, 0, SHIPS.length - 1), color: clamp(color | 0, 0, 7), bot: !!bot, p: newShip(clamp(kind | 0, 0, SHIPS.length - 1)), fin: 0, lap: 0, lapT: 0, best: 0, tgt: null, gone: false, spinA: 0, use: 0, pos: null, wash: 0 }; }
function mesh(e) {
  if (e.ship) return;
  e.ship = createShip(e.kind, COLORS[e.color], e.skin); e.ship.o.userData.keep = true; if (touch) e.ship.dark?.layers.set(1); // (on a phone the dark machinery is left out of reflections)
  e.trail = fx.trails.take(COLORS[e.color]);
  // A soft, deck-aligned contact shadow gives each hovercraft a clear sense of
  // height without adding another light or shadow-map draw.
  e.contact = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform float uOpacity;varying vec2 vUv;void main(){vec2 p=(vUv-.5)*2.;float r=length(p);float a=pow(max(1.-r,0.),2.4)*smoothstep(1.,.55,r)*uOpacity;gl_FragColor=vec4(.008,.012,.025,a);}'
  }));
  e.wake = fx.wakes.take(); e.contact.renderOrder = 2; e.contact.frustumCulled = false; e.contact.layers.set(1);
  if (e.id !== G.net.id) { e.tag = label(e.name, COLORS[e.color]); e.tag.layers.set(1); }
}
function dropMesh(e) { if (!e.ship) return; e.ship.dispose(); e.trail.dispose(); e.wake?.dispose(); e.wake = null; if (e.contact) disposeOf(e.contact); if (e.tag) disposeOf(e.tag); e.ship = e.trail = e.contact = e.tag = null; }
function clearEnts() { G.front?.dispose(); G.front = null; for (const e of G.ents.values()) dropMesh(e); G.ents.clear(); }
const fr = { R: new V(), T: new V(), U: new V() }, P0 = new V(), P1 = new V(), P2 = new V(), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), QF = new THREE.Quaternion();
const TIER = ['#ffffff', '#ffe26a', '#5fe0ff', '#b48bff'], tierOf = (c) => (c > 1.9 ? 3 : c > 1.15 ? 2 : c > 0.5 ? 1 : 0);

function poseShip(e, dt, t) {
  const p = e.p, T = G.T, S = G.world.scene, look = G.world.look; mesh(e);
  const here = p.sec === G.sec, mine = e === G.focus, hyp = p.hyp > 0, race = G.mode === 'race';
  const lens = !mine && race && e.pos && cam.position.distanceToSquared(e.pos) < 42; // a rival tucked in right behind you would fill the lens
  const hid = !here || lens || cinema.kind === 'podium' || (mine && race && director.nose && !director.free && !cinema.kind && G.t > -0.4 && !G.done && !(inp.look && !G.spec)) || p.warp > 0 || (hyp && !mine) || (p.inv > 0 && !hyp && p.spin <= 0 && Math.sin(t * 40) > 0.4 && p.inv < 2);
  if (e.ship.o.parent !== S) { S.add(e.ship.o, e.contact); if (e.tag) S.add(e.tag); e.trail.reset(); }
  e.trail.on = here && p.warp <= 0 && !hyp && cinema.kind !== 'podium'; e.trail.mine = mine; if (e.tag) e.tag.visible = !hid;
  if (!here) { e.contact.visible = false; e.wake.o.visible = false; e.ship.update(dt, { visible: false }); return; }
  const bob = p.ground ? Math.sin(t * 2.6 + e.color) * 0.08 : 0; T.pos(p.d, p.sec, p.x, p.h + 0.35 + bob + (p.hv || 0), P0, fr); (e.pos ||= new V()).copy(P0); (e.fwd ||= new V()).copy(fr.T); (e.rt ||= new V()).copy(fr.R);
  M4.makeBasis(fr.R, fr.U, P1.copy(fr.T).negate()); Q.setFromRotationMatrix(M4); e.ship.o.position.copy(P0); e.ship.o.quaternion.copy(Q);
  T.pos(p.d, p.sec, p.x, 0.045, P1, fr);
  M4.makeBasis(fr.R, P2.copy(fr.T).negate(), fr.U); e.contact.position.copy(P1); e.contact.quaternion.setFromRotationMatrix(M4);
  const contact = (p.ground ? 0.34 : 0.12) * Math.exp(-Math.max(0, p.h) * 0.42) * (hid ? 0 : 1);
  e.contact.material.uniforms.uOpacity.value = contact; e.contact.visible = contact > 0.015 && !G.world.shipU;
  e.contact.scale.set(7.2 + Math.max(0, p.h) * 0.7, 10.5 + Math.max(0, p.h), 1);
  { // spray off the wet deck, more of it the faster the ship goes; in a drift it is thrown to the outside
    const k = smooth(55, 135, p.vs) * (p.ground && race && !hyp ? 1 : 0); e.wakeK = (e.wakeK || 0) + (k - (e.wakeK || 0)) * Math.min(1, dt * 7); const W = e.wake, on = e.wakeK > 0.04 && !hid && (post.q > 0 || mine) && cam.position.distanceToSquared(P0) < 40000; W.o.visible = on;
    if (on) { W.o.position.copy(P1); M4.makeBasis(fr.R, fr.U, P2.copy(fr.T).negate()); W.o.quaternion.setFromRotationMatrix(M4); W.o.rotateY(-p.psi * 0.7 + p.drift * 0.12); W.u.uK.value = e.wakeK * (mine ? 0.5 : 0.42); W.u.uRun.value = p.d % 4000; W.u.uB.value += ((p.boost > 0 ? 1 : 0) - W.u.uB.value) * Math.min(1, dt * 6); W.u.uC.value.copy(look.sprayC ||= new THREE.Color(look.spray || look.glow).lerp(new THREE.Color('#e8f2ff'), 0.62).multiplyScalar(0.62)); }
  }
  e.spinA = p.spin > 0 ? e.spinA + dt * 13 : 0;
  const barrel = p.roll ? (1 - Math.abs(p.roll) / 0.55) * Math.PI * 2 * -Math.sign(p.roll) : 0;
  const thrust = p.boost > 0 ? 1.9 : p.fall > 0 || p.spin > 0 ? 0.15 : clamp(p.vs / 110, 0.25, 1), hyIn = hyp ? 0.1 + 0.55 * clamp(1 - (HYPER - p.hyp) / 0.4, 0, 1) : 0; // stretched as it jumps, then steady in the tunnel
  e.ship.update(dt, { visible: !hid, yaw: -p.psi * 1.15 + e.spinA, pitch: p.pit, roll: p.rol + barrel, steer: p.steer, thrust, boost: p.boost > 0, brake: mine && inp.brake, ab: p.ab || 0, shield: p.shield > 0 ? (p.shield < 1 ? 0.4 + 0.4 * Math.sin(t * 24) : 0.85) : 0, stretch: hyIn, ultra: p.ul > 0 && !hyp, run: p.d, rail: look.glow });
  if (!hid) shipLight(e, look, race); e.ship.cast(post.q > 1); e.ship.detail = mine || cam.position.distanceToSquared(P0) < (touch && post.q < 2 ? 3600 : 14400); e.ship.flame.visible = mine || (P2.copy(P0).sub(cam.position)).dot(P1.set(0, 0, -1).applyQuaternion(cam.quaternion)) > -14; // (the canopy is a dot at that range, and what is behind you is not drawn) e.ship.damage = e.dmg || 0;
  if (race && p.vs > 5 && !hyp) { P1.copy(P0).addScaledVector(fr.T, -3); const uk = e.ship.ultra.k; e.trail.u.uI.value = ((p.boost > 0 ? 1.3 : 0.55) + uk * 0.9) * clamp(p.vs / 90, 0, 1); (e.trC ||= e.trail.u.uC.value.clone()); e.trail.u.uC.value.copy(e.trC).lerp(e.ship.ultra.c, uk); e.trail.push(P1, fr.R, (p.boost > 0 ? 0.75 : 0.42) + uk * 0.8); }
  if (e.tag) { const dq = cam.position.distanceTo(P0), q = clamp(dq / 85, 0.14, 1.5); e.tag.scale.set(9 * q, 2.25 * q, 1); e.tag.position.copy(P0).addScaledVector(fr.U, 2.8 + 2 * q); e.tag.material.opacity = clamp((dq - 9) / 14, 0, 1); } // the same size on screen at any range, and gone when the ship is right beside you
  if (hid || !race || cam.position.distanceToSquared(P0) > 250000) return;
  // sparks from a drift, coloured by how much boost is banked: they skitter away over the deck
  fx.on(p.ground ? fr.U : null, 0.35);
  if (p.drift && p.ground) for (const s of [-1, 1]) if (Math.random() < (mine ? 0.7 : 0.25)) { T.pos(p.d - 2.6, p.sec, p.x + s * 2, 0.35, P1); P2.copy(fr.T).multiplyScalar(p.vs * 0.5).addScaledVector(fr.R, -p.drift * 12 + (Math.random() - 0.5) * 8).addScaledVector(fr.U, 4 + Math.random() * 9); fx.spark(P1, P2, TIER[tierOf(p.charge)], 0.4, 0.45, 2.6, 14, 1); }
  // scraping a rail
  if (p.scr > 0 && Math.random() < (mine ? 0.9 : 0.4)) { T.pos(p.d + 1, p.sec, p.x + Math.sign(p.x) * 2.2, 0.9, P1); P2.copy(fr.T).multiplyScalar(p.vs * 0.75).addScaledVector(fr.R, -Math.sign(p.x) * (4 + Math.random() * 10)).addScaledVector(fr.U, Math.random() * 10); fx.spark(P1, P2, look.glow, 0.35, 0.5, 3, 18, 1); }
  fx.on(null);
  if (p.ul > 0) { // what its form sheds
    const F = FORMS[e.kind], n = mine ? 2 : 1; for (let i = 0; i < n; i++) if (Math.random() < (p.ua ? 0.3 : 0.6)) { const w = (Math.random() - 0.5) * 9; P1.copy(P0).addScaledVector(fr.T, -2.5 - Math.random() * 2).addScaledVector(fr.R, w).addScaledVector(fr.U, 0.4 + Math.abs(w) * 0.25); P2.copy(fr.T).multiplyScalar(p.vs * 0.62).addScaledVector(fr.U, (Math.random() - 0.2) * 6).addScaledVector(fr.R, w * 0.8); fx.spark(P1, P2, Math.random() < 0.5 ? F.c : F.c2, 0.45, 0.6, 2.6, 0, 1.2); }
  }
  // afterburn embers on a boost
  if (p.boost > 0 && Math.random() < (mine ? 0.45 : 0.12)) { P1.copy(P0).addScaledVector(fr.T, -3.4).addScaledVector(fr.R, (Math.random() - 0.5) * 1.6); P2.copy(fr.T).multiplyScalar(p.vs * 0.55).addScaledVector(fr.U, (Math.random() - 0.5) * 5).addScaledVector(fr.R, (Math.random() - 0.5) * 5); fx.spark(P1, P2, '#ffb04a', 0.3, 0.35, 2.4, 0, 2); }
  if (e.dmg > 0.7 && p.ground && Math.random() < 0.12) { P1.copy(P0).addScaledVector(fr.T, -1.5).addScaledVector(fr.U, 0.6); P2.copy(fr.T).multiplyScalar(p.vs * 0.6).addScaledVector(fr.U, 3); fx.puff(P1, P2, '#2a282c', 1.8, 0.8, 1.6); } // badly knocked about: a thin line of smoke
  // wash under the hull: dust, snow or spray kicked up by the hover field
  if (look.wash && p.ground && p.vs > 40 && (e.wash += dt * p.vs * 0.05) > 1) { e.wash = 0; T.pos(p.d - 2, p.sec, p.x + (Math.random() - 0.5) * 3.5, 0.3, P1); P2.copy(fr.T).multiplyScalar(p.vs * 0.35).addScaledVector(fr.R, (Math.random() - 0.5) * 9).addScaledVector(fr.U, 2 + Math.random() * 3); fx.puff(P1, P2, look.wash, 2.4 + Math.random() * 2, 0.9, 2.2); }
}

// What lights this ship just now: the rails (brighter the closer you are), the frame or arch passing overhead, and the
// engines of whoever is right in front. (Its own engines light its tail from inside ships.js.)
const nearS = [], RL = {}, cK = new THREE.Color();
const NEARC = new THREE.Color('#ff9a4a'), buzz = (ms) => setTimeout(() => navigator.vibrate?.(ms), 0); // (the phone's motor is asked between pictures: the asking itself takes a while)
function shipLight(e, look, race) {
  const p = e.p, L = e.ship.light, lp = G.T.loops[p.sec], s = G.T.local(p.d, p.sec), q = lp.sample(s, RL), gl = (look.glowC ||= new THREE.Color(look.glow)), ac = (look.accC ||= new THREE.Color(look.accent)), up = Math.exp(-Math.max(0, p.h) * 0.12);
  const side = (on, gap) => (on ? (1.25 * up) / (1 + (Math.max(0, gap) / 5) ** 2) : 0); L.uPL.value.copy(gl).multiplyScalar(side(q.rl, q.w + p.x) + 0.02); L.uPR.value.copy(gl).multiplyScalar(side(q.rr, q.w - p.x) + 0.02);
  let z = 99, k = 0; for (const [s0, len] of G.world.runs || []) if (s > s0 - 14 && s < s0 + len + 14) { const n = clamp(Math.round((s - s0) / 21), 0, Math.round(len / 21)); z = s - (s0 + n * 21); k = 1.5; } // frames of a light run, 21 m apart
  if (!k) for (const a of (lp.arches0 ||= [0, ...lp.arches])) { const d = mod(s - a + lp.L / 2, lp.L) - lp.L / 2; if (Math.abs(d) < 14) { z = d; k = 1.3; } } L.uPZ.value = z; L.uPT.value.copy(k > 1.4 ? cK.copy(gl).lerp(ac, 0.35) : gl).multiplyScalar(k * Math.exp(-Math.max(0, p.h) * 0.05));
  let near = 0; if (race) for (const o of G.ents.values()) { const r = o.p; if (o === e || r.sec !== p.sec || o.gone) continue; const d = r.d - p.d; if (d > 3 && d < 20 && Math.abs(r.x - p.x) < 5) near = Math.max(near, (1 - (d - 3) / 17) * (1 - Math.abs(r.x - p.x) / 5) * (r.boost > 0 ? 2.4 : 0.8)); } L.uPN.value.copy(NEARC).multiplyScalar(near);
  if (G.world.stripU?.value && here(e)) { L.tStrip.value = G.world.stripU.value; L.uStA.value.set(s, 1 / lp.L, p.x, 0.5 / q.w); } else { L.tStrip.value = dark(); L.uStA.value.set(0, 0, 0, 0); }
  const U = G.world.lampU; for (let i = 0; i < 4; i++) { const P = U.uLmP.value[i], C = U.uLmC.value[i], a = 1 - e.pos.distanceToSquared(P) * P.w; if (a > 0) { cK.setRGB(C.x, C.y, C.z).multiplyScalar(a * a * 0.9); L.uPL.value.add(cK); L.uPR.value.add(cK); } }
}
const here = (e) => e.p.sec === G.sec;
// Passing lights: what burns, bursts or rushes by throws its light on the road, the ground and the ships. The four that
// matter most from where you look are given to the world's surfaces.
const FL = [], LP = [], flash = (pos, color, k = 3, r = 34, life = 0.6) => { if (post.q > 0 || FL.length < 2) FL.push({ p: pos.clone(), c: new THREE.Color(color), k, r, t: 0, life }); if (FL.length > 12) FL.shift(); };
function lampsTick(dt) {
  const U = G.world?.lampU; if (!U) return; LP.length = 0; const add = (p, c, k, r) => { const d = p.distanceTo(cam.position); if (d < r + 260) LP.push({ p, c, k, r, s: (k * r) / (30 + d) }); }, W = [];
  for (let i = FL.length - 1; i >= 0; i--) { const f = FL[i]; f.t += dt; if (f.t > f.life) { FL.splice(i, 1); continue; } const u = 1 - f.t / f.life; add(f.p, f.c, f.k * u * u, f.r); }
  if (G.mode === 'race') for (const o of G.objs) { if (o.sec !== G.sec) continue; const F = o.kind !== undefined ? FORMS[o.kind] : null, at = (d, x, h) => { const v = new THREE.Vector3(); G.T.pos(d, o.sec, x, h, v); return v; }, beat = 0.8 + 0.2 * Math.sin(G.t * 23 + o.t0) * Math.sin(G.t * 9.7);
    if (o.k === 'fire' && o.pts.length) { const me = G.focus.p.d; for (const go of [6, 40]) { let b = null, bd = 1e9; for (const f of o.pts) { const q = Math.abs(f.d - me - go); if (q < bd) { bd = q; b = f; } } if (b && bd < 60 && !W.includes(b)) { W.push(b); add(at(b.d, b.x, 1.6), new THREE.Color(F.c), 3.4 * beat, 27); } } }
    else if (o.k === 'tide') add(at(o.d, 0, 2.5), new THREE.Color(F.c), 2.4, 32); else if (o.k === 'well') add(at(o.d, o.x, 2), new THREE.Color(F.c), 1.5 * beat, 34); else if (o.k === 'ram') add(at(o.d + 3, o.x, 1.5), new THREE.Color(F.c), 1.1 * beat, 20);
    else if (o.k === 'comet' || o.k === 'drone') add(at(o.d, o.x, 2), new THREE.Color(o.k === 'drone' ? FORMS[2].c : '#8fdcff'), 2.4, 20); else if (o.k === 'worm') add(at(o.d, o.x, 4), new THREE.Color('#8f7bff'), 2, 24); }
  LP.sort((a, b) => b.s - a.s); U.uLmN.value = Math.min(4, LP.length); for (let i = 0; i < 4; i++) { const l = LP[i], P = U.uLmP.value[i], C = U.uLmC.value[i]; if (l) { P.set(l.p.x, l.p.y, l.p.z, 1 / (l.r * l.r)); C.set(l.c.r * l.k, l.c.g * l.k, l.c.b * l.k); } else { P.set(0, -1e5, 0, 1); C.set(0, 0, 0); } }
}
// Knocks leave marks: scorched paint and scrapes. Only for show; a ship flies the same however it looks.
const hurt = (e, k) => { e.dmg = Math.min(1, (e.dmg || 0) + k); };

// ------------------------------------------------------------------ things pilots leave on the track
function clearObjs() { for (const o of G.objs) { if (o.m) (LASTS[o.k] ? dropPow : disposeOf)(o.m); if (o.m2) disposeOf(o.m2); } G.objs = []; }
function addObj(o) {
  const w = G.worlds[o.sec]; o.t0 = G.t; o.life = LASTS[o.k] || (o.k === 'comet' ? 7 : 6);
  if (w) { // drawn only in a world that is built; the rules apply either way
    const s = G.T.local(o.d, o.sec);
    if (o.k === 'worm') { o.m = w.portal('#8f7bff', 6, 'entry'); w.place(o.m, s, o.x, 4.4); const b = w.portal('#57d9ff', 6, 'exit'); w.place(b, s + o.len, 0, 4.4); w.scene.add(o.m, b); o.m2 = b; }
    if (o.k === 'hole') { // unmistakably a weapon: a black core in a bright spinning accretion ring, with a warning circle on the deck
      o.m = new THREE.Group(); o.m.add(new THREE.Mesh(new THREE.SphereGeometry(2.6, 24, 16), new THREE.MeshBasicMaterial({ color: 0, fog: false })));
      const r = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff9a3c').multiplyScalar(3.2), side: THREE.DoubleSide });
      o.rings = [3.5, 4.7, 6.3].map((q, i) => { const m = new THREE.Mesh(new THREE.TorusGeometry(q, 0.2 - i * 0.04, 5, 44), r); m.rotation.x = 1.35 + i * 0.12; o.m.add(m); return m; });
      const warn = new THREE.Mesh(new THREE.RingGeometry(9, 9.6, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff5a2a').multiplyScalar(2.4), transparent: true, depthWrite: false, side: THREE.DoubleSide })); warn.position.y = -3.6; o.m.add(warn); o.warn = warn;
      w.place(o.m, s, o.x, 3.9); w.scene.add(o.m);
    }
    if (o.k === 'comet') { o.m = new THREE.Group(); o.m.add(new THREE.Mesh(new THREE.IcosahedronGeometry(1.2, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color('#dff6ff').multiplyScalar(3) }))); w.scene.add(o.m); }
    if (LASTS[o.k] && (o.m = meshFor(o.k, o.kind))) w.scene.add(o.m);
  }
  G.objs.push(o);
}
// Effects and dropped things are first drawn at the moment they matter (your first boost, the first wormhole), and a
  // shader compiled at that moment stalls the picture. So one of each is made at start-up, never shown, and its
  // programs requested; every later one shares them. (All worlds have the same set of lights, so once is enough.)
function warmExtras() {
  const keep = (G.warmKeep = new THREE.Group()), n = G.objs.length;
  for (const k of ['worm', 'hole', 'comet', 'fire', 'tide', 'drone']) addObj({ k, kind: 0, d: 60, x: 0, len: 120, sec: G.sec });
  for (const o of G.objs.splice(n)) for (const m of [o.m, o.m2]) if (m) keep.add(m);
  keep.add(ghostHull(0), createShip(2, COLORS[0]).o, new THREE.Mesh(new THREE.PlaneGeometry(1, 1), dropMat())); fx.ambientMats(); post.warmWith(keep, G.world.scene); post.warmWith(fx.o, G.world.scene);
}
function updateObjs() {
  const T = G.T, dt = G.simDt || 0;
  for (const o of G.objs) {
    const age = G.t - o.t0, shown = o.m && o.sec === G.sec, grow = Math.max(0.01, Math.min(1, age / 0.35) * Math.min(1, (o.life - age) / 0.4));
    if (o.k === 'worm' && o.m) { o.m.scale.setScalar(grow); o.m2.scale.setScalar(grow * 0.8); }
    if (o.k === 'hole' && o.m) {
      o.m.scale.setScalar(grow); o.rings.forEach((r, i) => (r.rotation.z = G.t * (3 - i))); o.warn.scale.setScalar(1 + 0.12 * Math.sin(G.t * 9));
      if (shown && Math.random() < 0.7) { const a = Math.random() * 6.28; T.pos(o.d + Math.sin(a) * 15, o.sec, o.x + Math.cos(a) * 13, 1 + Math.random() * 5, P1); T.pos(o.d, o.sec, o.x, 3.9, P2); P2.sub(P1).multiplyScalar(1.8); fx.spark(P1, P2, '#ffb060', 0.5, 0.55, 2.2); }
    }
    if (LASTS[o.k]) tend(o, age, dt, T, G.ents.get(o.owner), o.sec === G.sec ? G.worlds[o.sec] : null, fx, G.ents.values(), post.q === 0);
    if (o.k === 'comet' || o.k === 'drone') {
      const e = G.ents.get(o.target); if (!e || e.fin || e.gone || e.p.sec !== o.sec || e.p.hyp > 0) o.dead = 1;
      else { o.d += (Math.max(e.p.vs, 55) + 78) * dt; o.x += clamp(e.p.x - o.x, -28 * dt, 28 * dt); if (o.d > e.p.d + 7) o.dead = 1; if (o.m) { T.pos(o.d, o.sec, o.x, 1.9, o.m.position, fr); if (shown) fx.spark(o.m.position, P2.copy(fr.T).multiplyScalar(20).add(P1.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(9)), o.k === 'drone' ? FORMS[2].c : '#6fd0ff', o.k === 'drone' ? 0.7 : 1.1, 0.5, 2.2); } }
    }
    if (age > o.life) o.dead = 1;
  }
  G.objs = G.objs.filter((o) => { if (!o.dead) return true; if ((o.k === 'comet' || o.k === 'drone') && o.m && o.sec === G.sec) fx.burst(o.m.position, o.k === 'drone' ? FORMS[2].c2 : '#bfeaff', o.k === 'drone' ? 14 : 26, 28, 0.9, 0.5); if (o.m) (LASTS[o.k] ? dropPow : disposeOf)(o.m); if (o.m2) disposeOf(o.m2); return false; });
}
// events travel inside the sender's state, numbered, so a dropped packet never loses one
function fire(e, k, d, x, target = '', len = 0) { const ev = [++G.seq, k, e.id, r2(d), r2(x), target, len, e.p.sec]; G.evq.push(ev); if (G.evq.length > 7) G.evq.shift(); apply(ev); }
function apply([, k, owner, d, x, target, len, sec]) {
  d = num(d); x = clamp(num(x), -22, 22); sec = clamp(sec | 0, 0, G.T.n - 1);
  if (k === 'time') {
    G.sound.play('time'); const o = G.ents.get(owner); if (o?.pos && o.ship && o.p.sec === G.sec) fx.ring(o.pos, o.ship.o.quaternion, '#ff5a6e', 4, 70, 0.9, 1.6); // a ripple runs forward down the track
    for (const e of G.ents.values()) if (e.id !== owner && isMine(e) && e.p.d > d && !e.fin) { if (e.p.shield > 0) { e.p.shield = 0; cue(e, 'block'); } else { e.p.dil = 2.8; if (e === G.my) say('Time dilation'); } } return;
  }
  if (k === 'bolt') { const o = G.ents.get(owner); if (o && G.arms) G.arms.bolt(o, d, x, String(target).slice(0, 64)); return; }
  if (k === 'pow') return unfold(G.ents.get(owner), d, x, String(target).slice(0, 200), num(len), sec);
  if (k === 'slam') { const e = G.ents.get(String(target)); if (!e || e.id === owner) return; if (e.pos && e.ship && sec === G.sec) { fx.ring(e.pos, e.ship.o.quaternion, FORMS[1].c2, 1.5, 13, 0.35, 2.2); fx.burst(e.pos, FORMS[1].c2, 18, 20, 0.6, 0.45, P2.copy(e.fwd).multiplyScalar(e.p.vs * 0.8)); } if (isMine(e) && !e.fin) shove(e.p, d, x, (c, v) => cue(e, c, v)); return; }
  if (!['worm', 'hole', 'comet'].includes(k) || G.objs.length > 40) return;
  addObj({ k, owner, d, x, target, sec, len: clamp(num(len, 400), 50, 600) });
  if (sec === G.sec && (!G.my || Math.abs(G.my.p.d - d) < 300)) G.sound.play(k === 'worm' ? 'respawn' : k);
  if (k === 'comet' && target === G.net.id) { say('Comet inbound'); G.sound.play('alert'); }
}
// The power of an ultimate form, as it reaches every pilot: what it leaves on the track, what it looks and sounds like,
// and what it does to the ships flown here.
const POW_SND = { fire: 'burn', ram: 'burn', drones: 'comet', well: 'hole', tide: 'spout', blink: 'warpin', shock: 'wave', still: 'time', steal: 'hole', rush: 'burn', swap: 'warpin', beam: 'time', dawn: 'wave', storm: 'comet' }, POW_CUE = { fire: 'burn', ram: 'burn', drones: 'comet', storm: 'comet', blink: 'burn', rush: 'burn', swap: 'burn' };
// (what follows goes for ships flown on this machine: those of other pilots feel it on theirs)
const reach = (o, sec, d, a, b) => [...G.ents.values()].filter((e) => e !== o && isMine(e) && e.p.sec === sec && !e.fin && !(e.p.inv > 0) && e.p.d > d + a && e.p.d < d + b), spared = (e) => { if (!(e.p.shield > 0)) return false; e.p.shield = 0; cue(e, 'block'); return true; };
// target: what was sent with it: the ships it is aimed at, after the name of a borrowed power and a '|' if it is one
function unfold(o, d, x, target, len, sec) {
  if (!o || o.p.ul <= 0) return; const kind = o.kind, F = FORMS[kind], lent = target.indexOf('|'), fx_ = lent > 0 && POW_SND[target.slice(0, lent)] ? target.slice(0, lent) : F.fx === 'mimic' ? 'shock' : F.fx, aim = target.slice(lent + 1).split(',').filter((id) => id !== o.id && G.ents.has(id)), here = sec === G.sec && !!o.pos && !!o.ship, add = (k, q) => { if (G.objs.length < 40) addObj({ k, owner: o.id, kind, d, x, sec, ...q }); };
  if (fx_ === 'fire' || fx_ === 'dawn') add('fire', { pts: [], n: 0 }); if (fx_ === 'ram') add('ram'); if (fx_ === 'well') add('well'); if (fx_ === 'tide') add('tide', { d: d + 8, v: clamp(len || 150, 60, 260), met: {} });
  if (fx_ === 'drones' || fx_ === 'storm') aim.slice(0, fx_ === 'storm' ? 5 : 3).forEach((id, i) => { add('drone', { d: d + 6 + i * 2, x: x + ((i % 3) - 1) * 4, target: id }); if (id === G.net.id) { say('Drone inbound'); G.sound.play('alert'); } });
  if (fx_ === 'shock' || fx_ === 'dawn') for (const e of G.ents.values()) if (e !== o && isMine(e) && e.p.sec === sec && !e.fin) shove(e.p, d, x, (c, v) => cue(e, c, v), 2.4);
  if (fx_ === 'still') for (const e of reach(o, sec, d, 0, 260)) if (!spared(e)) { e.p.dil = 2; if (e === G.my) say('Time slows'); }
  if (fx_ === 'beam') for (const e of reach(o, sec, d, 0, 280)) if (!spared(e)) { e.p.vs *= 0.84; e.p.boost = 0; e.p.ult *= 0.5; cue(e, 'stung', kind); if (e === G.my) say('Dazzled'); }
  if (fx_ === 'steal') for (const e of reach(o, sec, d, 0, 260).sort((a, b) => a.p.d - b.p.d).slice(0, 3)) if (!spared(e)) { e.p.vs *= 0.88; e.p.boost = 0; e.p.over = 0; cue(e, 'stung', kind); if (e === G.my) say('Boost stolen'); }
  if (fx_ === 'swap') { const e = G.ents.get(aim[0]); if (e && e.p.sec === sec) { const to = num(len) || e.p.d; if (isMine(e) && !e.fin && !spared(e)) { swapTo(e.p, G.T, d, x, (c, v) => cue(e, c, v)); if (e === G.my) say('Places traded'); } if (isMine(o)) swapTo(o.p, G.T, to, x, (c, v) => cue(o, c, v)); if (sec === G.sec && e.pos) fx.ring(e.pos, e.ship.o.quaternion, F.c2, 14, 1, 0.4, 2.4); } }
  if (here) { const wide = fx_ === 'shock' || fx_ === 'still' || fx_ === 'dawn' || fx_ === 'beam'; flash(o.pos, F.c, wide ? 2.2 : 1.3, wide ? 56 : 30, 0.6); const q = o.ship.o.quaternion, flat = () => { G.T.pos(d, sec, x, 0.5, P1, fr); M4.makeBasis(fr.R, P2.copy(fr.T).negate(), fr.U); return QF.setFromRotationMatrix(M4); };
    if (fx_ === 'shock' || fx_ === 'dawn') { flat(); fx.ring(P1, QF, F.c, 4, 40, 0.6, 2.8); fx.ring(P1, QF, F.c2, 2, 26, 0.45, 1.8); } else if (fx_ === 'still') { fx.ring(o.pos, q, F.c, 4, 70, 0.9, 1.6); fx.ring(o.pos, q, F.c, 2, 40, 0.6, 0.7); }
    else if (fx_ === 'beam') for (let i = 0; i < 9; i++) { G.T.pos(d + 14 + i * i * 3.4, sec, x * (1 - i / 9), 2.6, P1, fr); M4.makeBasis(fr.R, fr.U, P2.copy(fr.T).negate()); fx.ring(P1, QF.setFromRotationMatrix(M4), i % 2 ? F.c : F.c2, 2 + i * 0.4, 9 + i * 1.6, 0.35 + i * 0.07, 2.6); } else fx.ring(o.pos, q, F.c2, 2, 16, 0.4, 2.2);
    if (fx_ === 'steal') for (const e of G.ents.values()) if (e !== o && e.pos && e.p.sec === sec && e.p.d > d && e.p.d < d + 260) for (let i = 0; i < 14; i++) { P1.copy(e.pos); P2.copy(o.pos).sub(P1).multiplyScalar(1.6 + Math.random()).addScaledVector(o.fwd, o.p.vs * 0.9); fx.spark(P1, P2, F.c2, 0.7, 0.6, 3); }
    if (fx_ === 'blink' || fx_ === 'swap' || fx_ === 'rush') { fx.burst(o.pos, F.c, 34, 26, 0.8, 0.5, P2.copy(o.fwd).multiplyScalar(o.p.vs * 0.5)); fx.ring(o.pos, q, F.c, 14, 1, 0.35, 2.4); } }
  if (o === G.focus) { G.sound.play(POW_SND[fx_]); director.cue(POW_CUE[fx_] || 'wave'); if (!G.done) cinema.mark(3); if (o === G.my) { say(F.fx === 'mimic' ? `Mimic: ${FORMS.find((q) => q.fx === fx_).power}` : F.power, 1000); if (touch && !G.calm) navigator.vibrate?.(40); } } else if (here && G.focus?.pos && Math.abs(G.focus.p.d - d) < 160) G.sound.play(POW_SND[fx_], 0.5);
}
function wieldPower(e) {
  if (FORMS[e.kind].fx === 'mimic') { let q = 1e9; e.p.mim = 'shock'; for (const o of G.ents.values()) { if (o === e || o.fin || o.gone || o.p.sec !== e.p.sec) continue; const r = Math.abs(o.p.d - e.p.d); if (r < q && FORMS[o.kind].fx !== 'mimic') { q = r; e.p.mim = FORMS[o.kind].fx; } } }
  return power(e.p, (k) => cue(e, k));
}
function useItem(e, list) {
  const p = e.p, k = p.item, T = G.T; if (!k || p.warp > 0 || p.fall > 0 || p.spin > 0 || p.hyp > 0) return;
  const room = p.gate - p.d; p.item = null;
  if (k === 'worm') { if (room < 120) { p.item = k; return; } fire(e, 'worm', p.d + 36 + p.vs * 0.35, clamp(p.x + p.vx * 0.2, -11, 11), '', 400); }
  if (k === 'burn') { p.boost = Math.max(p.boost, 2 * SHIPS[p.kind].boost); cue(e, 'burn'); }
  if (k === 'shield') { p.shield = 7; cue(e, 'shield'); }
  if (k === 'comet') { const i = list.indexOf(e), q = i > 0 ? list[i - 1] : null; if (e.bot && q && !q.bot) { if (G.t < (G.calmTill || 0)) { p.item = k; e.use = G.calmTill + Math.random() * 4; return; } G.calmTill = G.t + 20; } // rivals take turns: one comet at a pilot every 20 s at most
    if (q && !q.fin && q.p.sec === p.sec && q.p.hyp <= 0) { fire(e, 'comet', p.d + 8, p.x, q.id); if (e === G.focus) director.cue('comet'); } else { p.item = 'comet'; if (e === G.my) say('No ship ahead', 900); } }
}
const isMine = (e) => e.id === G.net.id || (e.bot && G.auth === G.net.id);

// ------------------------------------------------------------------ feedback for what the physics reports
function cue(e, k, v) {
  const p = e.p, w = G.worlds[p.sec], here = p.sec === G.sec && e.pos, me = e === G.focus, look = G.world.look;
  if (k === 'warpin' && e === G.my && G.objs.some((o) => o.k === 'worm' && o.sec === p.sec && Math.abs(o.d - p.d) < 6)) e.skip = true; // a lap shortened by a wormhole wins no medal (a rift is part of the track: that one is earned)
  // (rivals only get something out of half the crystals they hit)
  if (G.mis && e === G.my && !e.fin) G.mis.note(k, v);
  if (k === 'ultra') { e.skip = true; e.dmg = (e.dmg || 0) * 0.4; } if (k === 'ready') { e.ulT = G.t + 1 + Math.random() * 5; e.p.uh = 0; } if (k === 'power') { const f = fxOf(p), n = { drones: 3, storm: 5, swap: 1 }[f] || 0, l = n ? ranking().filter((q) => q !== e && !q.fin && !q.gone && q.p.sec === p.sec && q.p.hyp <= 0 && q.p.warp <= 0 && q.p.d > p.d + (f === 'swap' ? 6 : 0) && q.p.d < p.d + (f === 'swap' ? 300 : 420)).reverse().slice(0, n) : []; if (f === 'swap' && !l.length) p.boost = Math.max(p.boost, 1.5); return void fire(e, 'pow', p.d, p.x, (FORMS[e.kind].fx === 'mimic' ? f + '|' : '') + l.map((q) => q.id).join(','), f === 'tide' ? r2(p.vs + 62) : f === 'swap' && l.length ? r2(l[0].p.d) : 0); } if (k === 'slam') return void fire(e, 'slam', p.d, p.x, v); // (a lap flown partly in a form wins no medal, like one shortened by a wormhole)
  if (k === 'spin') hurt(e, 0.3); if (k === 'wall') hurt(e, 0.03 + Math.min(0.09, v * 0.004)); if (k === 'bump') hurt(e, Math.min(0.06, v * 0.004)); if (k === 'respawn') e.dmg = (e.dmg || 0) * 0.5;
  if (k === 'crate') { if (w) w.taken[v] = G.t; if (!p.item && !G.noItems && G.solo !== 'trial' && (!e.bot || Math.random() < 0.5)) { const l = ranking(); p.item = rollItem(l.indexOf(e), l.length); e.use = G.t + 2.5 + Math.random() * 6; } if (here && me) fx.burst(e.pos, look.accent, 14, 14, 0.5, 0.4); }
  if (here) {
    const q = e.ship ? e.ship.o.quaternion : Q, T = G.T, flat = () => { T.pos(p.d, p.sec, p.x, 0.25, P1, fr); M4.makeBasis(fr.R, P2.copy(fr.T).negate(), fr.U); return QF.setFromRotationMatrix(M4); };
    T.pos(p.d, p.sec, p.x, 0.25, P1, fr);
    if (k === 'spin') { const qf = flat(); flash(P1, '#ff9440', 3.6, 42, 0.7); fx.ring(P1, qf, '#ffb060', 2, 26, 0.55, 1.8); fx.blast(e.pos, fr.U, Math.max(0, p.h), P2.copy(fr.T).multiplyScalar(p.vs), COLORS[e.color], post.q > 0 ? 1 : 0.5); }
    if (k === 'wall') { T.pos(p.d, p.sec, p.x + Math.sign(p.x) * 2, 1, P1, fr); fx.on(fr.U, 1); fx.burst(P1, look.glow, 26, 20, 0.5, 0.75, P2.copy(fr.T).multiplyScalar(p.vs * 0.7), 3.4, 24); fx.on(null); }
    if (k === 'warpin' || k === 'warpout') { fx.burst(e.pos, '#9d8bff', 36, 28, 1, 0.6); fx.ring(e.pos, q, '#9d8bff', 2, 16, 0.5); }
    if (k === 'land') { const qf = flat(); fx.ring(P1, qf, look.wash || '#ffffff', 2, 9 + v * 3, 0.5, 1.2); if (look.wash) for (let i = 0; i < 10; i++) { const a = Math.random() * 6.28; fx.puff(P1, P2.copy(fr.R).multiplyScalar(Math.cos(a) * 9).addScaledVector(fr.T, Math.sin(a) * 9 + p.vs * 0.4).addScaledVector(fr.U, 2), look.wash, 3.5, 1.1, 2); } }
    if (k === 'bump' && v > 4) { fx.on(fr.U, 0.4); fx.burst(P0.copy(e.pos).addScaledVector(fr.R, Math.sign(p.rolV || 1) * -2), '#ffe2b0', Math.min(22, 4 + v), 14, 0.35, 0.45, P2.copy(fr.T).multiplyScalar(p.vs * 0.75), 3, 20); fx.on(null); } // hull on hull
    if (me && k === 'clean') fx.ring(e.pos, q, '#7fe9ff', 1.5, 7, 0.35, 1.4);
    if (k === 'block') { fx.burst(e.pos, '#5fe0ff', 32, 22, 0.9, 0.5); fx.ring(e.pos, q, '#5fe0ff', 3, 12, 0.4); }
    if (me && (k === 'pad' || k === 'ring')) fx.ring(e.pos, q, look.pad, 2.5, k === 'ring' ? 14 : 9, 0.35, 1); // only your own: a pack of rivals through one gate is noise
    if (me && k === 'turbo') { fx.ring(e.pos, q, TIER[v], 2, 7 + v * 2.5, 0.38, 2); fx.burst(e.pos, TIER[v], 6 + v * 5, 16, 0.5, 0.4, P2.copy(fr.T).multiplyScalar(p.vs * 0.5)); }
    if (k === 'burn') fx.ring(e.pos, q, '#ffb04a', 2, 12, 0.45, 2.2);
    if (k === 'mach' && (me || (G.my && Math.abs(G.my.p.d - p.d) < 90))) { fx.ring(e.pos, q, '#ffffff', 1.5, 20, 0.5, me ? 1.5 : 1); fx.ring(P1, flat(), look.wash || '#dfeaff', 3, 26, 0.6, 0.8); for (let i = 0; i < (me ? 18 : 8); i++) { const an = Math.random() * 6.28; fx.puff(P2.copy(e.pos).addScaledVector(fr.R, Math.cos(an) * 3.4).addScaledVector(fr.U, Math.sin(an) * 2.4), P0.copy(fr.T).multiplyScalar(p.vs * 0.72).addScaledVector(fr.R, Math.cos(an) * 14).addScaledVector(fr.U, Math.sin(an) * 12), '#eef4ff', 1.6, 0.4, 3); } }
    if (k === 'shield') fx.ring(e.pos, q, '#5fe0ff', 1, 8, 0.5, 1.6);
    if (me && k === 'pad') flash(P1, look.pad, 2.2, 22, 0.4); if (me && k === 'turbo') flash(P1, TIER[v], 1.2 + v * 0.5, 20, 0.35); if (k === 'block' || k === 'hyper') flash(P1, '#8fe4ff', 3, 30, 0.5);
    if (k === 'ultra') { flash(P1, FORMS[e.kind].c, 2.6, 46, 0.9); const F = FORMS[e.kind], qf = flat(), run = P2.copy(fr.T).multiplyScalar(p.vs * 0.85).clone(); fx.ring(e.pos, q, F.c2, 1, 15, 0.5, 2.6); fx.ring(e.pos, q, F.c, 3, 26, 0.8, 1.8); fx.ring(P1, qf, F.c, 2, 30, 0.7, 1.8); fx.burst(e.pos, F.c2, me ? 46 : 20, 30, 0.8, 0.7, run); fx.burst(e.pos, F.c, me ? 40 : 14, 18, 1.2, 0.9, run); if (!me && G.my && Math.abs(G.my.p.d - p.d) < 220) G.sound.play('ultra', 0.35); }
    if (k === 'stung' || k === 'burnt') { const F = FORMS[k === 'stung' ? v ?? 2 : 0]; fx.burst(e.pos, F.c2, 12, 14, 0.6, 0.45, P2.copy(fr.T).multiplyScalar(p.vs * 0.8)); if (k === 'stung') fx.ring(e.pos, q, F.c, 6, 1.5, 0.4, 2); }
    if (k === 'ultoff') { fx.ring(e.pos, q, FORMS[e.kind].c, 9, 2, 0.4, 1.2); fx.burst(e.pos, FORMS[e.kind].c2, 16, 14, 0.6, 0.5, P2.copy(fr.T).multiplyScalar(p.vs * 0.8)); }
    if (k === 'feed') { fx.ring(e.pos, q, FORMS[e.kind].c2, 2, 12, 0.4, 2); }
    if (k === 'hyper') { fx.ring(e.pos, q, '#cfe6ff', 3, 40, 0.6, 2.6); fx.burst(e.pos, '#cfe6ff', 40, 50, 1, 0.5, P2.copy(fr.T).multiplyScalar(160)); }
    if (k === 'arrive') { fx.ring(e.pos, q, '#cfe6ff', 4, 34, 0.7, 2.4); fx.burst(e.pos, '#cfe6ff', 30, 26, 0.9, 0.6, P2.copy(fr.T).multiplyScalar(-40)); }
    if (k === 'geyser' || k === 'spout') fx.burst(e.pos, '#e8ffff', 20, 16, 0.8, 0.6, P2.copy(fr.U).multiplyScalar(14));
    if (me && (k === 'geyser' || k === 'spout' || k === 'devil')) { G.splash = k === 'spout' ? 0.85 : 0.6; const c = cK.set(look.dust || '#a8714a').multiplyScalar(0.35); director.lens.wetC.set(c.r, c.g, c.b, k === 'devil' ? 1 : 0); }
    if (k === 'roll') fx.ring(e.pos, q, '#ffffff', 2, 6, 0.3, 0.8);
    if (k === 'slingshot') { const c = '#bfe9ff', run = P2.copy(fr.T).multiplyScalar(p.vs * 0.7).clone(); fx.ring(e.pos, q, c, 1.5, me ? 15 : 9, 0.42, 2.4); if (me) { fx.ring(e.pos, q, '#ffffff', 1, 8, 0.28, 2); for (let i = 0; i < 16; i++) { const a = Math.random() * 6.28; fx.spark(P0.copy(e.pos).addScaledVector(fr.R, Math.cos(a) * 3).addScaledVector(fr.U, Math.sin(a) * 1.8), run, c, 0.5, 0.45, 2.4); } flash(P1, c, 1.8, 22, 0.35); } }
    if (k === 'trick' && me) fx.ring(e.pos, q, ['#7fe9ff', '#ffd23e', '#ff5fa2'][v - 1] || '#ffffff', 2, 8 + v * 2, 0.35, 1.8);
    if (k === 'stunt' && me) { fx.ring(e.pos, q, ['#7fe9ff', '#ffd23e', '#ff5fa2'][v - 1], 2, 9 + v * 3, 0.4, 2.2); fx.burst(e.pos, ['#7fe9ff', '#ffd23e', '#ff5fa2'][v - 1], 10 + v * 8, 16, 0.6, 0.45, P2.copy(fr.T).multiplyScalar(p.vs * 0.5)); }
    if (k === 'bottom') fx.burst(P1, look.glow, 14, 12, 0.4, 0.35, P2.copy(fr.T).multiplyScalar(p.vs * 0.7), 3, 14);
  }
  if (!me) return;
  if (k === 'ultra') { const F = FORMS[e.kind]; say(F.name, 1500); if (!G.calm && alone() && !G.auto) G.slow = 0.55; } if (k === 'feed') { G.sound.play('tier', Math.min(3, v)); } if (k === 'ready' && e === G.my && !G.my.fin) say(touch ? 'Ultimate ready' : 'Ultimate ready: press F', 1700);
  if (!G.calm && alone() && !G.auto) G.stop = Math.max(G.stop || 0, { spin: 0.09, block: 0.06, slam: 0.06, bump: v > 9 ? 0.045 : 0, wall: v > 13 ? 0.04 : 0 }[k] || 0); // a hard knock holds for a blink, so that it lands
  pad(k, v);
  if (touch && !G.calm) { const z = { wall: 18, spin: 60, pad: 14, ring: 14, turbo: 12, land: 20, bottom: 35, block: 25, burn: 30, ultra: 70, ready: 20, bump: v > 4 ? 16 : 0 }[k]; if (z) buzz(z); }
  if (k === 'warpout' && p.wT < 1) { director.cue('clean'); return; } // out of a blink: no flash
  if (k === 'zap') { G.sound.play('zap'); director.cue('zap'); if (touch && !G.calm) buzz(30); pad('bump', 9); return; }
  if (k === 'slingshot') { say('Slingshot', 1000); director.cue('slingshot', v); G.sound.play('burn', 0.7); G.sound.play('pass', 0.8); if (!G.done) cinema.mark(2); return; }
  if (k === 'trick') { G.sound.play('tier', v); return; }
  if (k === 'stunt') { say(['Roll', 'Double roll', 'Triple roll'][v - 1], 1000); director.cue('turbo', v); G.sound.play('turbo', v); if (!G.done) cinema.mark(1 + v); return; }
  if (k === 'sloppy') { say('Too low to roll', 900); director.cue('bump', 8); G.sound.play('bump', 8); return; }
  if (k === 'traded') { director.cue('warpout'); G.sound.play('warpin'); return; }
  if (k === 'neat') { say('Clean exit', 800); director.cue('clean'); G.sound.play('clean'); return; }
  if (k === 'near') { G.sound.play('pass', 1, clamp(v / 5, -0.9, 0.9)); director.cue('near', v); if (post.q > 0) cinema.mark(0.6); return; } if (k === 'mach') G.sound.play('wave', 0.8);
  G.sound.play(k, v); director.cue(k, k === 'land' ? clamp(v, 0, 2) : k === 'shield' ? (p.x > 0 ? -1 : 1) : v);
  if (k === 'hyper') { say('Light speed', 1900); G.hyFade = 1; if (G.T.multi) { const nx = (p.sec + 1) % G.T.n; if (!G.worlds[nx]) G.buildQ.unshift(nx); } }
  if (k === 'arrive') say(LOCATIONS[G.T.loops[v].id].place, 2200);
  { const w = { spin: 4, land: v > 1.4 ? 2.5 : 0, turbo: v > 2 ? 2 : 0, geyser: 2, block: 2.5, ultra: 5 }[k]; if (w && !G.done) cinema.mark(w); }
  if (e !== G.my || G.my.fin) return;
  const m = { turbo: v > 2 ? 'Hyper drift' : '', spin: 'Hit', stung: 'Slowed by a drone', burnt: 'Burning', block: 'Blocked', fall: 'Off the deck' }[k]; if (m) say(m, 900); // words only for what you could not see for yourself
}

// ------------------------------------------------------------------ input
// A gamepad shakes with what the ship feels: [heavy motor, light motor, milliseconds]
const PAD = { spin: [1, 0.8, 420], wall: [0.5, 0.7, 120], bump: [0.5, 0.4, 90], land: [0.7, 0.2, 140], bottom: [0.9, 0.3, 160], block: [0.6, 0.6, 160], burn: [0.5, 0.6, 350], ultra: [1, 1, 600], pad: [0.2, 0.5, 130], ring: [0.2, 0.5, 130], turbo: [0.35, 0.6, 180], near: [0, 0.35, 70], mach: [0.8, 0.5, 300] };
function pad(k, v) { const z = PAD[k]; if (!z || G.calm || G.auto || (k === 'bump' && v < 4)) return; for (const g of navigator.getGamepads?.() || []) g?.vibrationActuator?.playEffect?.('dual-rumble', { strongMagnitude: z[0], weakMagnitude: z[1], duration: z[2] })?.catch?.(() => {}); }
const keys = new Set(), inp = { steer: 0, gas: false, brake: false, drift: false, look: false }, tch = { x: 0, id: null, drift: false, brake: false }, padB = [];
const MAP = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', KeyJ: 'f', KeyQ: 'f', ArrowDown: 'd', KeyS: 'd', ShiftLeft: 's', ShiftRight: 's', KeyX: 's', KeyC: 'c' }; // (F or E: the ultimate form)
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || sceneOn()) return; const m = MAP[e.code]; if (G.mode === 'race' && (m || e.code === 'Space')) e.preventDefault();
  if (m) keys.add(m); if (e.repeat) return; if (e.code === 'KeyM') toggleSound(); if ((e.code === 'KeyF' || e.code === 'KeyE') && G.mode === 'race' && !cinema.kind) ultraMine(); if (e.code === 'KeyV' && G.mode === 'race') G.cycleView(); if (e.code === 'Escape') { if (!$('gfx').hidden) $('gfx').hidden = true; else if (!$('snd').hidden) $('snd').hidden = true; else if (!$('help').hidden) $('help').hidden = true; else if (!$('set').hidden) $('set').hidden = true; else if (G.mode === 'lobby') G.open('home'); else if (cinema.kind === 'photo') cinema.photo(false); else if (cinema.kind === 'replay') cinema.end(); else if (cinema.kind === 'intro') skipIntro(); else if (G.mode === 'race' && $('sheet').hidden) pause($('pause').hidden); }
  if (e.code === 'Space' && G.mode === 'race' && cinema.kind === 'intro') skipIntro(); else if (e.code === 'Space' && G.mode === 'race' && !G.spec && !cinema.kind) { if (G.arms && !G.my?.p.item) keys.add('f'); else fireMine(); } if (G.mode === 'race' && G.spec && (m === 'l' || m === 'r')) { const l = ranking(); G.focus = l[mod(l.indexOf(G.focus) + (m === 'r' ? 1 : -1), l.length)]; }
});
addEventListener('keyup', (e) => { const m = MAP[e.code]; if (m) keys.delete(m); if (e.code === 'Space') keys.delete('f'); }); addEventListener('blur', () => keys.clear());
const fireMine = () => { if (G.my && G.t > 0 && !G.my.fin) useItem(G.my, ranking()); };
const ultraMine = () => { const e = G.my; if (!e || G.t <= 0 || e.fin || G.paused) return; if (e.p.ul > 0) { if (!wieldPower(e)) G.sound.play('click'); return; } if (!transform(e.p, (k, v) => cue(e, k, v)) && e.p.ug && e.p.ul <= 0) { G.sound.play('click'); if (e.p.ult < 1) say(`${FORMS[e.kind].name}: ${Math.floor(e.p.ult * 100)}%`, 700); } };
const st = $('stick'), knob = (x) => st.style.setProperty('--x', x * 50 + 'px');
st.onpointerdown = (e) => { tch.id = e.pointerId; tch.o = e.clientX; tch.x = 0; st.setPointerCapture(e.pointerId); }; st.onpointermove = (e) => { if (e.pointerId === tch.id) { tch.x = clamp((e.clientX - tch.o) / 55, -1, 1); knob(tch.x); } }; st.onpointerup = st.onpointercancel = () => { tch.id = null; tch.x = 0; knob(0); };
for (const [id, k] of [['tDrift', 'drift'], ['tBrake', 'brake']]) { $(id).onpointerdown = (e) => { e.preventDefault(); tch[k] = true; }; $(id).onpointerup = $(id).onpointercancel = $(id).onpointerleave = () => (tch[k] = false); } $('tItem').onpointerdown = (e) => { e.preventDefault(); if (G.arms && !G.my?.p.item) { tch.fire = true; $('tItem').setPointerCapture?.(e.pointerId); } else fireMine(); }; $('tItem').onpointerup = $('tItem').onpointercancel = () => { tch.fire = false; }; $('ult').onpointerdown = (e) => { e.preventDefault(); ultraMine(); };
// free look: drag on the picture (mouse or a finger clear of the controls), or the right stick of a gamepad
const gz = director.gaze, looking = () => G.mode === 'race' && !cinema.kind && !G.done && !G.paused, vw = $('view'); let gid = null, gx0 = 0, gy0 = 0;
vw.addEventListener('pointerdown', (e) => { if (!looking() || gid !== null) return; gid = e.pointerId; gx0 = e.clientX; gy0 = e.clientY; gz.on = true; vw.setPointerCapture(gid); });
vw.addEventListener('pointermove', (e) => { if (e.pointerId !== gid) return; const k = 3.4 / Math.min(innerWidth, 900); gz.y = clamp(gz.y - (e.clientX - gx0) * k, -Math.PI, Math.PI); gz.p = clamp(gz.p + (e.clientY - gy0) * k * 0.6, -0.1, 1.1); gx0 = e.clientX; gy0 = e.clientY; });
for (const n of ['pointerup', 'pointercancel']) vw.addEventListener(n, (e) => { if (e.pointerId === gid) { gid = null; gz.on = false; } });
const skipIntro = () => { if (cinema.kind === 'intro' && alone()) { G.go = now() + COUNT * 1000; G.t = -COUNT; } };
function readInput() {
  let s = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0), gas = keys.has('u') || touch, brake = keys.has('d') || tch.brake, drift = keys.has('s') || tch.drift, look = keys.has('c'), shoot = keys.has('f') || !!tch.fire, push = keys.has('u') || tch.drift; if (tch.id !== null) s = tch.x;
  const g = [...(navigator.getGamepads?.() || [])].find(Boolean); if (g) { const b = (i) => g.buttons[i]?.pressed, ax = g.axes[0] || 0; if (Math.abs(ax) > 0.12) s = ax; if (b(14)) s = -1; if (b(15)) s = 1; if (b(0) || b(7)) gas = push = true; brake ||= b(1) || b(6); drift ||= b(5); if (b(4) && !padB[4]) ultraMine(); padB[4] = b(4); look ||= b(3); if (b(2) && G.arms && !G.my?.p.item) shoot = true; else if (b(2) && !padB[2]) fireMine(); padB[2] = b(2); if (b(8) && !padB[8] && G.mode === 'race') G.cycleView(); padB[8] = b(8); const gx = g.axes[2] || 0, gy = g.axes[3] || 0; if (Math.hypot(gx, gy) > 0.18 && looking()) { gz.y = gx * 2.7; gz.p = clamp(gy * 0.7, -0.1, 0.9); gz.pad = gz.on = true; } else if (gz.pad) gz.pad = gz.on = false; }
  Object.assign(inp, { steer: s, gas: gas && !brake, brake, drift, look, shoot, push });
}

// ------------------------------------------------------------------ race flow
const ranking = () => [...G.ents.values()].sort((a, b) => (a.fin && b.fin ? a.fin - b.fin : a.fin ? -1 : b.fin ? 1 : b.p.d - a.p.d));
const humans = () => [...G.net.peers].filter(([, q]) => q.pr?.v === 4);
const flying = (pr) => !!pr.R && pr.s && !pr.fin && !pr.w; // mid-race, so leave them to it
G.waiting = () => (G.race && G.my?.fin && G.t * 1000 - G.my.fin < 30000 ? humans().filter(([, { pr }]) => pr.R === G.race.i && flying(pr)).map(([, { pr }]) => String(pr.n || 'Pilot').slice(0, 16)) : []);
G.pilots = () => humans().map(([, { pr }]) => ({ n: String(pr.n || 'Pilot').slice(0, 16), c: clamp(pr.c | 0, 0, 7), pts: num(pr.pts) | 0, busy: !!pr.R }));
G.watchable = () => { if (G.mode !== 'lobby') return null; for (const [, { pr }] of humans()) if (pr.race && pr.R === pr.race.i && COURSES[pr.race.c] && Array.isArray(pr.race.g) && flying(pr) && num(pr.race.e) > 2500 && num(pr.race.e) < 900000) return pr.race; return null; };
const missionNow = () => settle(MISSIONS[G.misN], G.career.picks);
G.pick = (key, v) => { G.career.picks[key] = v; saveCareer(); };
function newRace(c = G.sel.c, solo = '') {
  const id = Math.floor(Math.random() * 1e9) + 1, R = rng(id), cup = solo === 'cup' && CUPS.find((q) => q.id === G.career.run.cup), go = now() + (COUNT + (G.calm || (solo === 'trial' && G.solo === 'trial' && G.race?.c === c) || (solo === 'story' && G.solo === 'story' && G.mis?.m.n === G.misN) ? 0 : INTRO)) * 1000;
  if (solo === 'story') { const m = missionNow(), ids = (m.who || []).map((_, i) => 'b' + i); if (m.kind === 'race' || m.kind === 'boss') ids.push(G.net.id); else ids.unshift(G.net.id); return begin({ i: id, c, l: m.laps, k: m.skill > 0.97 ? 2 : m.skill > 0.9 ? 1 : 0, g: ids, o: G.net.id }, go, false, solo); }
  if (solo === 'test') return begin({ i: id, c, l: G.testLong ? 99 : 9, k: 1, g: [G.net.id, 'b0', 'b1', 'b2', 'b3', 'b4'], o: G.net.id }, now() + 1200, false, solo);
  if (cup || solo === 'trial') { const ids = cup ? [0, 1, 2, 3, 4].map((i) => 'b' + i) : []; ids.splice(cup ? Math.floor(R() * 4) + 2 : 0, 0, G.net.id); return begin({ i: id, c, l: cup ? (COURSES[c].kind === 'route' ? 1 : 2) : G.sel.l, k: cup ? cup.k : G.sel.k, g: ids, o: G.net.id }, go, false, solo); } // (in a cup you start somewhere in the pack)
  const ids = [G.net.id, ...humans().filter(([, q]) => !q.pr.w && !flying(q.pr)).map(([k]) => k)].slice(0, 10), nb = Math.min(G.sel.b, 12 - ids.length); for (let i = 0; i < nb; i++) ids.push('b' + i);
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; } begin({ i: id, c, l: G.sel.l, k: G.sel.k, u: G.sel.u ? 1 : 0, w: G.sel.w ? 1 : 0, g: ids, o: G.net.id }, go);
}
function begin(race, go, watch, solo = '') {
  { const T = new Track(COURSES[race.c]); if (lacking(T)) { // pressed in the first moments, before every world's code has arrived
    if (G.awaits !== race.i) { G.awaits = race.i; needAll(T).then(() => { if (G.awaits !== race.i) return; G.awaits = 0; begin(race, race.o === G.net.id ? Math.max(go, now() + COUNT * 1000) : go, watch, solo); }); } return; } }
  cinema.end(); G.ghost?.drop(); G.ghost = null; G.laps = []; G.news = []; G.won = []; G.solo = solo; G.mis = solo === 'story' ? new Mission(missionNow(), (G.fails ||= {})[MISSIONS[G.misN].id] || 0) : null; G.view = 'race'; $('hud').dataset.solo = solo; $('hud').classList.toggle('one', race.g.length === 1 && !!solo); radio(null); G.medal0 = medal(COURSES[race.c].id, G.best[COURSES[race.c].id]);  $('sheet').hidden = $('pause').hidden = $('help').hidden = $('set').hidden = $('gfx').hidden = $('snd').hidden = true; G.open('home'); clearEnts(); clearObjs();
  G.T = new Track(COURSES[race.c]); G.worlds = []; G.mode = 'race'; G.race = race; setActive(0); G.buildQ = aheadOf(G.T); G.world.taken.fill(0);
  G.openHad = opened(); cinema.podDone = false; Object.assign(G, { mode: 'race', race, go, t: (now() - go) / 1000, my: null, evq: [], done: false, paused: false, cd: 9, acc: 0, sl: 0, rocket: 0, slow: 0, awarded: false, hyFade: 0, rear: false, calmTill: 12, calmP: 8, auth: race.o });
  G.seen.clear(); for (const [k, q] of humans()) G.seen.set(k, Math.max(0, ...(q.pr.ev || []).filter(() => q.pr.R === race.i).map((e) => num(e[0]))));
  const used = new Set([G.me.color, ...race.g.map((id) => G.net.peers.get(id)?.pr.c)]), free = COLORS.map((_, i) => i).filter((i) => !used.has(i));
  race.g.forEach((id, n) => {
    let e; if (id === G.net.id) { if (watch) return; e = G.my = ent(id, G.me.name, G.me.kind, G.me.color, false, G.me.skin); }
    else if (/^b\d$/.test(id)) { const i = +id[1], turn = solo === 'cup' ? CUPS.findIndex((q) => q.id === G.career.run.cup) : race.i % 8, who = RIVALS[G.mis ? G.mis.m.who[i] : (i + turn) % 8]; e = ent(id, who.name, who.kind, free[(i + turn) % free.length] ?? i, true); if (G.mis?.m.echo) { e.name = 'Echo'; e.kind = e.p.kind = 12; e.color = G.me.color; } if (G.mis?.m.as) { e.name = G.mis.m.as; e.kind = e.p.kind = 13; e.color = 5; } e.who = who; e.lane = ((i * 0.37 + 0.2) % 1) * 2 - 1; e.sk = [0.9, 0.955, 1.0][race.k] * (1 - i * 0.004); if (G.mis) e.sk = G.mis.m.skill * (1 - i * 0.006); }
    else { const q = G.net.peers.get(id)?.pr || {}; e = ent(id, q.n, q.k, q.c, false, q.f); }
    e.p.ug = solo === 'trial' || G.noForms ? 0 : e.bot ? [0.45, 0.8, 1][race.k] : formOpen(G.career, e.kind) ? 1 : 0; // how fast its ultimate meter fills
    if (race.u) { e.p.ug = 0; e.p.ua = 0.01 + n * 0.7; e.p.ul = 1; e.p.pw = e.bot ? 6 + n * 1.3 : 3; } // an ultimate race: every ship is in its form from the grid to the flag
    if (G.mis) { const m = G.mis.m; if (e.bot) { e.p.ug = m.kind === 'boss' ? 1.1 : m.kind === 'chase' ? 0 : 0.7; e.p.ult = m.kind === 'boss' ? 0.55 : 0; } else if (e.p.ug) e.p.ult = m.charge || 0; }
    if (G.mis?.m.kind === 'chase' && e.bot) { place(e.p, G.T, G.mis.m.lead, 0); } else if (solo === 'trial') { place(e.p, G.T, -300, 0); e.lap = -1; } else place(e.p, G.T, -14 - n * 8, n % 2 ? 6.5 : -6.5); /* (alone against the clock you cross the line already at speed) */ G.ents.set(id, e);
  });
  if (G.my && COURSES[race.c].kind === 'single' && !G.mis && !race.u && !race.w) G.ghost = new Ghost(COURSES[race.c].id, solo === 'trial');
  G.spec = !G.my; G.focus = G.my || [...G.ents.values()][0]; $('lobby').hidden = true; $('hud').hidden = false; $('touch').hidden = G.spec; $('rear').hidden = true; frameView(); director.cue('cut'); G.sound.drive = 0; G.sound.boot(); document.activeElement?.blur(); send(true);
  arm(race);
  if (G.mis?.m.kind === 'escape' || G.mis?.m.front) { G.front = new Front(G.mis.m.front); post.warmWith(G.front.o, G.world.scene); }
  cinema.start(); if (go - now() > (COUNT + 1) * 1000) { /* the fly-past has its own title */ } else if (G.spec) say(touch ? 'Watching the race' : 'Watching. Left or Right changes ship', 3000); else say(G.mis ? G.mis.m.name : COURSES[race.c].name, Math.max(600, Math.min(1800, go - now() - 3100))); // gone before the countdown numbers appear
}
function toLobby(view) {
  G.arms?.dispose(); G.arms = null; tch.fire = false;   G.wx?.end(); G.wx = null; G.ghost?.drop(); G.ghost = null; const solo = G.solo; G.solo = ''; if (!solo && G.race && G.sel.c === G.race.c && G.done) setSel({ c: (G.sel.c + 1) % COURSES.length }); cinema.end(); clearObjs(); radio(null); G.mis = null; if (solo) G.careerTab = solo === 'cup' ? 'cups' : solo === 'story' ? 'story' : G.careerTab; clearEnts(); Object.assign(G, { mode: 'lobby', race: null, my: null, focus: null, spec: false, rear: false });
  $('sheet').hidden = $('pause').hidden = true; $('hud').hidden = true; $('lobby').hidden = false; $('dil').style.opacity = 0; $('rear').hidden = true; G.sound.rest(); showCourse(G.sel.c, solo === 'cup'); frameView(); lobbyShips(); drawLobby(G); send(true); if (view) G.open(view);
}
// Weapons, where a race or a mission has them (combat.js)
function arm(race) {
  G.arms?.dispose(); G.arms = null; tch.fire = false; $('hud').classList.toggle('armed', !!(race.w || G.mis?.m.foes || G.mis?.m.lamp)); if (!race.w && !G.mis?.m.foes) return; const at = (p) => p && p.distanceToSquared(cam.position) < 160000;
  G.arms = new Combat({ mode: race.w ? 'battle' : 'story', foes: G.mis?.m.foes, first: 4, T: G.T, warm: true }, {
    ents: () => G.ents.values(), me: () => G.my, focus: () => G.focus, mine: isMine, sec: () => G.sec, world: () => G.world, cue: (e, k, v) => cue(e, k, v), sound: (k, v) => G.sound.play(k, v), note: (k, v) => G.mis?.note(k, v), arrive: () => { say(G.mis.m.foe, 2200); G.sound.play('hush'); director.cue('hole'); }, colour: (e) => (e.p.ul > 0 ? FORMS[e.kind].c2 : COLORS[e.color]),
    fire: (e, d, x, t) => fire(e, 'bolt', d, x, t), flash: (p, c, k, r, l) => at(p) && flash(p, c, k, r, l), ring: (p, c, a, b) => { if (at(p) && G.focus.ship) fx.ring(p, G.focus.ship.o.quaternion, c, a, b, 0.4, 1.8); },
    burst: (p, c, n, dir, v, spread = 16) => { if (at(p)) fx.burst(p, c, Math.round(n * [0.5, 0.8, 1][post.q]), spread, 0.7, 0.5, P2.copy(dir || G.focus.fwd || cam.up).multiplyScalar((v || 0) * 0.9)); }, spark: (p, dir, c) => { if (at(p)) fx.spark(P1.copy(p).addScaledVector(dir, 3), P2.copy(dir).multiplyScalar(170), c, 0.9, 0.09, 2.6); } });
  G.arms.draw(); post.warmWith(G.arms.g, G.world.scene); G.arms.o.warm = false; G.arms.settle(); if (G.arms.lm) G.arms.lm.visible = false;
}
const alone = () => ![...G.ents.values()].some((e) => !e.bot && e !== G.my && !e.gone);
function pause(on) { G.paused = on && alone(); $('pause').hidden = !on; $('pNote').textContent = on ? (G.paused ? 'The race is paused.' : 'Other pilots are still racing, so the clock keeps running.') : ''; }
// The race is over for you: points, medals, and what they open.
function award(l, me) {
  const id = COURSES[G.race.c].id, got = medal(id, G.best[id]), had = G.openHad; G.view = 'race';
  if (!G.solo) { if (l.length > 1) G.pts += POINTS[l.indexOf(me)] || 0; }
  if (G.mis) G.fails[G.mis.m.id] = G.mis.stars ? 0 : (G.fails[G.mis.m.id] || 0) + 1;
  if (G.mis?.stars) {
    const m = G.mis.m, s = G.career, was = starsOf(s, m); s.story[m.id] = Math.max(was, G.mis.stars); if (m.kind === 'boss') { const k = RIVALS[m.who[0]].kind; if (!s.forms.includes(k)) s.forms.push(k); } // (its ship is won in a cup; the ships of the story are in career.js, TALES)
    if (!was && m.n === MISSIONS.length - 1) G.news.push('The Long Race is yours'); saveCareer();
  }
  if (G.solo === 'cup') {
    const r = G.career.run, cup = CUPS.find((c) => c.id === r.cup); G.order = l.map((e) => e.id); G.cup = { cup, i: r.i, pts: r.pts, done: r.i + 1 >= cup.tracks.length }; l.forEach((e, i) => { r.pts[e === me ? 'me' : e.id] += POINTS[i] || 0; }); r.i++;
    if (G.cup.done) { const place = Object.entries(r.pts).filter(([k, v]) => k !== 'me' && v > r.pts.me).length + 1, was = G.career.cups[cup.id] || 9; G.cup.place = place; if (place < was && place <= 8) G.career.cups[cup.id] = place; G.career.run = null; }
    saveCareer();
  }
  if (got > G.medal0) G.news.push(`${MEDALS[got]} medal`);
  if (had) { for (let k = 0; k < SHIPS.length; k++) if (!had.ships[k] && shipOpen(G.career, k)) (G.won ||= []).push(k); for (let k = 0; k < SHIPS.length; k++) if (!had.forms[k] && formOpen(G.career, k) && !(k in TALES)) G.news.push(`Ultimate form: ${FORMS[k].name}`); for (let i = 0; i < FINISH.length; i++) if (!had.fins[i] && finishOpen(G.career, G.best, i)) G.news.push(`New paint: ${FINISH[i].name}`); }
}
const opened = () => ({ forms: SHIPS.map((_, k) => formOpen(G.career, k)), ships: SHIPS.map((_, k) => shipOpen(G.career, k)), fins: FINISH.map((_, i) => finishOpen(G.career, G.best, i)) });
G.startCup = (id, fresh, b) => { const c = CUPS.find((q) => q.id === id); if (!c || !cupOpen(G.career, CUPS.indexOf(c))) return; const r = G.career.run; if (fresh || r?.cup !== id) { G.career.run = { cup: id, i: 0, pts: { me: 0, b0: 0, b1: 0, b2: 0, b3: 0, b4: 0 } }; saveCareer(); } const t = course(c.tracks[G.career.run.i]); if (full.want) full.enter(); G.sound.boot(); if (b) whenReady(t, b, () => { if (G.mode === 'lobby') newRace(t, 'cup'); }); else newRace(t, 'cup'); };
G.showForm = () => { const e = G.ents.get(G.net.id); if (G.mode !== 'lobby' || !e) return; e.p.ul = 1; G.sound.boot(); G.sound.play('ultra', 0.8); clearTimeout(G.formT); G.formT = setTimeout(() => { e.p.ul = 0; if (G.mode === 'lobby') G.sound.play('ultoff'); }, 4500); }; // in the lobby: what your ship turns into
// ---- story: start a mission (its scene first, the world getting ready behind it), and what happens while it is flown
G.misBrief = (q) => { const m = settle(q, G.career.picks); return brief(m, m.as || m.echo ? [m.as || 'Echo'] : (m.who || []).map((i) => RIVALS[i].name)); };
G.lookAt = (c) => { if (G.mode === 'lobby' && G.shownC !== c) { showCourse(c, true); frameView(); } }; // the world behind the menu
G.startMission = (n, b, talk = true) => { const m = MISSIONS[n]; if (!m || !storyOpen(G.career, n)) return; const c = course(m.at), from = G.mode; G.misN = n; if (full.want) full.enter(); G.sound.boot(); G.lookAt(c);
  const fly = () => { const go = () => { if (G.mode === from) newRace(c, 'story'); }; if (b) whenReady(c, b, go); else go(); }; const talkOf = settle(m, G.career.picks); if (talk && m.before) playScene(G, talkOf.before, fly); else fly(); };
function missionTick(dt) {
  const M = G.mis, me = G.my; if (!M || !me || G.t <= 0) return; if (G.front) { G.front.update(G.T, me.p.sec, M.wall, dt, G.world.scene, M.gap < 900); if (M.gap < 120 && Math.random() < 0.5) { const F = G.front.F; G.T.pos(me.p.d - 8 - Math.random() * 14, me.p.sec, (Math.random() - 0.5) * 26, Math.random() * 7, P1, fr); P2.copy(fr.T).multiplyScalar(me.p.vs * 0.8 + 14); if (F.solid) fx.puff(P1, P2, F.c2, 5 + Math.random() * 5, 1, 0.6); else fx.spark(P1, P2, F.c2, 0.7, 0.6, 2.4); } }
  if (me.fin) return; if (M.won && !M.end) M.end = G.t + 0.9; if (M.end && G.t > M.end) { M.finish({ rank: 1, t: G.t, by: 9 }); me.fin = Math.round(G.t * 1000); say('Mission complete', 2600); G.sound.play('win'); G.sound.play('cheer', 1); return; }
  const foe = [...G.ents.values()].find((e) => e !== me), why = M.tick({ t: G.t, dt, d: me.p.d, L: G.T.L, total: G.race.l * G.T.L, foe: foe ? foe.p.d : 0 });
  const R = M.m.radio || [], at = [3, 0]; if (M.said < R.length && (M.said === 0 ? G.t > at[0] : me.p.d > G.race.l * G.T.L * (0.25 + 0.3 * M.said))) { radio(R[M.said]); G.sound.play('radio'); M.said++; }
  if (why) { me.fin = Math.round(G.t * 1000); me.p.ul = 0; me.p.inv = 0; if (M.m.kind === 'escape') { me.p.spin = 1.05; me.p.vs *= 0.4; cue(me, 'spin'); } say(why, 2400); G.sound.play('done'); }
}
G.setRules = (v) => { G.trial = v === 3; store.set('trial', G.trial); if (v < 3 && (+!!G.sel.u !== +(v === 1) || +!!G.sel.w !== +(v === 2))) return G.setSel({ u: +(v === 1), w: +(v === 2) }); drawLobby(G); G.sound.boot(); G.sound.play('click'); }; // 0 a race, 1 an ultimate race, 2 a battle (these are shared with the grid, like laps and rivals), 3 a time trial
function finishCheck() {
  const me = G.my, wait = G.T.multi ? HYPER * 1000 + 1100 : 1400; // on a route, come out of light speed first
  if (me?.fin && !G.awarded && G.t * 1000 > me.fin + wait) { G.awarded = true; const l = ranking(); award(l, me); G.done = true; getNext(); $('sheet').hidden = false; drawResults(G, l, me); frameView(); send(true); }
  if (G.done && G.solo !== 'trial' && !(G.mis && (!G.mis.stars || G.ents.size < 4)) && G.view !== 'table' && !cinema.kind && !cinema.pod && !cinema.podDone && !$('sheet').hidden) { const l = ranking().filter((e) => !e.gone); if (l.slice(0, 3).every((e) => e.fin) && l[0]?.fin && G.t * 1000 > (me?.fin || 0) + wait + 5000 && G.focus.p.hyp <= 0) { cinema.podDone = true; cinema.podium(l); frameView(); } }
  if (G.spec && !G.done && ranking().every((e) => e.fin || e.gone)) { G.done = true; $('sheet').hidden = false; drawResults(G, ranking(), null); }
}

// ------------------------------------------------------------------ multiplayer state
G.peekAt = (k) => { G.peek = k; lobbyShips(true); drawLobby(G); }; // a ship you have not won yet: shown on the stage, but not yours to fly
// A ship has just been won: out to the stage with it, and let it show what it can do
G.reveal = () => { const k = G.won?.pop(); G.won = []; if (k === undefined) return; G.hang = HANGAR.find((h) => h[2].includes(k))[0]; G.peek = -1; if (G.mode !== 'lobby') { G.skip = G.race?.i; toLobby('ship'); } else G.open('ship'); G.setMe({ kind: k }); say(`${SHIPS[k].name} is yours`, 2600); G.sound.play('ultra', 0.8); setTimeout(() => { const e = G.ents.get(G.net.id); if (G.mode === 'lobby' && e?.pos) { const q = e.ship.o.quaternion; for (const [a, b] of [[1, 14], [0.5, 9]]) fx.ring(e.pos, q, FORMS[k].c2, a, b, 0.7, 2.4); fx.burst(e.pos, FORMS[k].c, 60, 22, 1.2, 0.6); } G.showForm(); }, 700); };
G.setMe = (o) => { if (o.kind !== undefined) G.peek = -1; Object.assign(G.me, o); for (const k in o) store.set(k, o[k]); lobbyShips(true); drawLobby(G); send(true); G.sound.play('click'); };
function setSel(o) { if ('c' in o && !('l' in o)) o.l = COURSES[o.c].laps; Object.assign(G.sel, o); G.sel.t++; store.set('sel', { ...G.sel, id: COURSES[G.sel.c].id }); }
G.setSel = (o) => { const c = G.sel.c; setSel(o); if (G.sel.c !== c && G.mode === 'lobby') showCourse(G.sel.c, true); drawLobby(G); frameView(); send(true); G.sound.boot(); G.sound.play('click'); };
let lastSend = 0;
const flags = (e) => { const p = e.p; return (p.boost > 0) | ((p.shield > 0) << 1) | ((p.spin > 0) << 2) | ((p.warp > 0) << 3) | ((p.drift > 0) << 4) | ((p.drift < 0) << 5) | ((p.fall > 0) << 6) | ((p.ground ? 1 : 0) << 7) | ((p.hyp > 0) << 8) | ((p.fly ? 1 : 0) << 9) | ((p.ul > 0) << 10); };
const pack = (e) => [r2(e.p.d), r2(e.p.x), r2(e.p.h), r2(e.p.psi), r2(e.p.vs), r2(e.p.vx), flags(e), Math.round(e.fin), e.p.sec];
function send(force) {
  const n = now(); if (!force && n - lastSend < (G.mode === 'race' ? 50 : 900)) return; lastSend = n; const R = G.mode === 'race' ? G.race : null;
  G.net.send({ v: 4, n: G.me.name, k: G.me.kind, c: G.me.color, f: G.me.skin, jt: G.jt, w: G.away ? 1 : 0, pts: G.pts, sel: G.sel, R: R?.i || 0, race: R && !G.solo ? { ...R, e: Math.round(G.t * 1000) } : null, s: G.my ? pack(G.my) : null, fin: G.my?.fin ? 1 : 0, ev: R ? G.evq : null, b: R && G.auth === G.net.id ? [...G.ents.values()].filter((e) => e.bot).map((e) => [e.id, ...pack(e)]) : null });
}
// everything a peer publishes is untrusted: clamp it before it touches a ship
function take(e, s, at) {
  if (!Array.isArray(s)) return; const [d, x, h, psi, vs, vx, f, fin, sec] = s.map((v) => num(v)), p = e.p;
  e.tgt = { d, x: clamp(x, -80, 80), h: clamp(h, -200, 200), psi: clamp(psi, -2, 2), vs: clamp(vs, 0, 230), vx: clamp(vx, -200, 200), at }; if (fin && !e.fin) e.fin = fin;
  const ns = clamp(sec | 0, 0, G.T.n - 1); if (ns !== p.sec) { p.sec = ns; p.d = d; p.x = e.tgt.x; e.trail?.reset(); }
  p.boost = f & 1 ? 0.3 : 0; p.shield = f & 2 ? 2 : 0; p.spin = f & 4 ? 0.3 : 0; p.warp = f & 8 ? 0.3 : 0; p.drift = f & 16 ? 1 : f & 32 ? -1 : 0; p.fall = f & 64 ? 0.3 : 0; p.ground = !!(f & 128); p.hyp = f & 256 ? 0.3 : 0; p.fly = !!(f & 512); p.ul = f & 1024 ? 0.3 : 0;
}
function pull() { // read what every peer last published
  const hs = humans(); let sel = null;
  for (const [id, q] of hs) {
    const pr = q.pr; if (pr.sel && num(pr.sel.t) > (sel || G.sel).t) sel = pr.sel;
    const r = pr.race; if (r && !pr.w && pr.R === r.i && Array.isArray(r.g) && r.g.length <= 16 && num(r.e, 9e9) < 2500 && r.i !== G.race?.i && r.i !== G.skip && COURSES[r.c] && !(G.mode === 'race' && G.solo) && !(G.mode === 'race' && !G.done && !G.spec && (G.t >= 0 || G.race.i < r.i))) begin({ i: r.i | 0, c: r.c | 0, l: clamp(r.l | 0, 1, 9), k: clamp(r.k | 0, 0, 2), u: r.u === 1 ? 1 : 0, w: r.w === 1 ? 1 : 0, g: r.g.map((v) => String(v).slice(0, 64)), o: String(r.o) }, q.at - r.e);
    if (G.mode !== 'race' || pr.R !== G.race.i) continue; if (q.used === q.at) continue; q.used = q.at;
    if (G.t < -0.2 && r?.i === G.race.i && G.go - q.at + num(r.e, -9e9) < 1500) G.go = Math.min(G.go, q.at - num(r.e, -9e9)); // the least delayed message sets the clock
    const e = G.ents.get(id); if (e && !e.bot) take(e, pr.s, q.at); if (id === G.auth && Array.isArray(pr.b)) for (const b of pr.b) { const o = Array.isArray(b) && G.ents.get(b[0]); if (o?.bot) take(o, b.slice(1), q.at); }
    let s = G.seen.get(id) || 0; for (const ev of pr.ev || []) if (Array.isArray(ev) && num(ev[0]) > s) { s = ev[0]; apply(ev); } G.seen.set(id, s);
  }
  if (sel) { const c = G.sel.c; G.sel = { c: clamp(sel.c | 0, 0, COURSES.length - 1), b: clamp(sel.b | 0, 0, 7), k: clamp(sel.k | 0, 0, 2), u: sel.u === 1 ? 1 : 0, w: sel.w === 1 ? 1 : 0, l: clamp(sel.l | 0, 1, 9), t: num(sel.t) }; if (G.mode === 'lobby') { if (c !== G.sel.c) showCourse(G.sel.c, true); drawLobby(G); } }
  if (G.mode === 'race') { // who flies the rivals: the pilot who started, or the longest-present racer left
    const own = G.race.o, inR = hs.filter(([, q]) => q.pr.R === G.race.i && !q.pr.w && q.pr.s).map(([k, q]) => [k, num(q.pr.jt)]); if (G.my) inR.push([G.net.id, G.jt]);
    const was = G.auth; G.auth = inR.some(([k]) => k === own) ? own : inR.sort((x, y) => x[1] - y[1] || (x[0] < y[0] ? -1 : 1))[0]?.[0] ?? G.net.id;
    if (G.auth === G.net.id && was !== G.auth && G.t > 0) adopt();
    for (const e of G.ents.values()) if (!e.bot && e !== G.my) { const q = G.net.peers.get(e.id)?.pr, on = q?.R === G.race.i && !!q.s; e.miss = on ? 0 : (e.miss || 0) + 1; if (!e.fin && e.miss > 300 && !e.gone) { e.gone = true; dropMesh(e); } else if (on) e.gone = false; }
  }
}
let lobbySig = ''; G.net.onpeers = () => { lobbySig = ''; };
function lobbySync() { const g = JSON.stringify([G.net.state, !!G.watchable(), humans().map(([k, { pr }]) => [k, pr.n, pr.k, pr.c, pr.f, pr.pts, pr.R, pr.w])]); if (g === lobbySig) return; lobbySig = g; lobbyShips(); drawLobby(G); }
G.net.onid = (old, id) => { if (G.ents.has(old)) { const e = G.ents.get(old); G.ents.delete(old); e.id = id; G.ents.set(id, e); } if (G.race) { G.race.g = G.race.g.map((v) => (v === old ? id : v)); if (G.race.o === old) G.race.o = id; } if (G.auth === old) G.auth = id; };
function lobbyShips(re) { // everyone on the grid is parked on the start line
  if (G.mode !== 'lobby') return; const want = [[G.net.id, G.me.name, G.peek >= 0 && !shipOpen(G.career, G.peek) ? G.peek : G.me.kind, G.me.color, G.me.skin], ...humans().map(([k, { pr }]) => [k, pr.n, pr.k, pr.c, pr.f])].slice(0, 9), ids = new Set(want.map((w) => w[0]));
  for (const [k, e] of G.ents) if (!ids.has(k)) { dropMesh(e); G.ents.delete(k); }
  want.forEach(([id, n, k, c, f], i) => { let e = G.ents.get(id); const q = ent(id, n, k, c, false, f); if (!e || e.name !== q.name || e.skin !== q.skin || e.kind !== q.kind || e.color !== q.color || (re && !i)) { if (e) dropMesh(e); e = q; G.ents.set(id, e); } place(e.p, G.T, 40 + Math.ceil(i / 2) * 9, i ? (i % 2 ? 1 : -1) * 8 : 0); });
  G.focus = G.ents.get(G.net.id);
}
// This pilot has just become the one who flies the rivals: the pilot who was doing it left. Until now their ships
// were only shown here, following what that pilot published, so the books the simulation keeps for each ship are
// stale: which gate comes next, where to put it back after a fall, which lap it is on. With the old gate, a rival
// that had already been through one would be pulled back to it and sent to light speed a second time.
// A rival caught inside a wormhole comes out where it is: only the pilot who was flying it knew where the wormhole led.
function adopt() {
  const T = G.T;
  for (const e of G.ents.values()) if (e.bot) { const p = e.p; p.gate = T.gateAfter(Math.max(p.d, T.S[p.sec]), p.sec); p.safe = p.d; e.lap = Math.floor(p.d / T.L); if (p.warp > 0) { p.warp = 0; p.inv = Math.max(p.inv || 0, 1); } }
}
function catchUp() { // someone else flew the rivals while this tab was hidden, so take their positions before flying them again
  if (G.mode !== 'race') return; for (const [, { pr }] of humans()) if (pr.R === G.race.i && Array.isArray(pr.b)) for (const b of pr.b) { const e = Array.isArray(b) && G.ents.get(b[0]); if (!e?.bot || num(b[1]) <= e.p.d) continue; take(e, b.slice(1), now()); Object.assign(e.p, { d: e.tgt.d, x: e.tgt.x, h: e.tgt.h, psi: e.tgt.psi, vs: e.tgt.vs, vx: 0, safe: e.tgt.d, gate: G.T.gateAfter(e.tgt.d, e.p.sec) }); e.lap = Math.floor(e.p.d / G.T.L); }
}

// ------------------------------------------------------------------ simulation
const DT = 1 / 120;
function simulate(dt) {
  const T = G.T, list = ranking(), all = [...G.ents.values()].filter((e) => !e.gone), lead = list.find((e) => !e.bot && !e.fin); for (const e of all) e.own = isMine(e); G.acc = Math.min(G.acc + dt, 0.12 * Math.max(1, G.ts));
  while (G.acc >= DT) {
    G.acc -= DT; const t = G.t - G.acc;
    for (const e of all) {
      if (!isMine(e)) continue; const p = e.p, me = e === G.my, cb = (k, v) => cue(e, k, v), auto = !me || e.fin || G.auto; p.top = e.bot ? e.sk * (lead ? 1 + clamp((lead.p.d - p.d) / 1600, -0.07, 0.07) : 1) : (G.auto && G.autoTop) || 1;
      const i = auto ? drive(p, T, t, me ? (G.arms?.safe(e) ?? 0.2) : e.lane, me ? 1 : e.sk, e.fin ? null : e.who, G.race.k, all) : inp; if (e.fin) { p.top = 0.7; p.item = null; } step(p, i, DT, T, t, cb); if (!e.fin) interact(p, e.id, G.objs, all, DT, T, cb);
      const lap = Math.floor(p.d / T.L); if (lap > e.lap) { const lt = t - e.lapT; let note = ''; if (e.lap >= 0 && t > 3) { e.best = Math.min(e.best || 9e9, lt * 1000); if (me) { const id = COURSES[G.race.c].id, ms = Math.round(lt * 1000), m = e.skip || G.race.u || G.race.w ? 0 : medal(id, ms), old = G.ghost?.g?.ms; G.laps.push(ms); note = G.solo === 'trial' ? fmtTime(ms) + (old ? `, ${ms < old ? '-' : '+'}${(Math.abs(ms - old) / 1000).toFixed(2)}` : '') : ''; if ((!G.auto || G.labKeep) && !e.skip && !G.race.u && !G.race.w) { if (m > medal(id, G.best[id])) note = `${MEDALS[m]} lap` + (note ? `, ${fmtTime(ms)}` : ''); if (ms < (G.best[id] || 9e9)) { G.best[id] = ms; store.set('best', G.best); } G.ghost?.lap(ms, p.kind, T.L); } } if (me && lap < G.race.l) { G.sound.play(lap === G.race.l - 1 ? 'final' : 'lap'); G.sound.play('cheer', 1); say(note || (lap === G.race.l - 1 ? 'Final lap' : `Lap ${lap + 1}`), note ? 2000 : 1300); } } e.lap = lap; e.lapT = t; if (me) { e.skip = false; if (G.ghost) G.ghost.tape = []; } }
      if (!e.fin && p.d >= G.race.l * T.L) { e.fin = Math.round(t * 1000); if (me) { const r = 1 + all.filter((q) => q !== e && q.fin && q.fin < e.fin).length; if (G.mis) { const o = Math.max(-1e9, ...all.filter((q) => q !== e).map((q) => (q.fin ? 1e9 : q.p.d))); G.mis.finish({ rank: r, t, by: o < -1e8 ? 9 : (p.d - o) / Math.max(60, p.vs) }); } say(G.mis ? (G.mis.stars ? 'Mission complete' : G.mis.failed) : G.solo === 'trial' ? 'Time' : r === 1 ? 'You win' : `Finished ${r}${[, 'st', 'nd', 'rd'][r] || 'th'}`, 2600); G.sound.play(r === 1 ? 'win' : 'done'); G.sound.play('cheer', 1); send(true); } }
    }
  }
  for (const e of all) { if (e.bot && isMine(e) && e.p.item && G.t > e.use && !e.fin) useItem(e, list); if (e.p.ul > 0 && e.p.pw <= 0 && isMine(e) && !e.fin && (e.bot || (G.auto && e === G.my)) && G.t > (e.pwT || 0) && wield(e.p, T, all, G.race.k)) { // rivals take turns with what touches a pilot: one every 7 s at most
      const near = e.bot && e.kind !== 5 && all.some((q) => !q.bot && !q.fin && q.p.sec === e.p.sec && Math.abs(q.p.d - e.p.d) < 200); if (near && G.t < G.calmP) e.pwT = G.calmP + Math.random() * 3; else { if (near) G.calmP = G.t + 7; e.pwT = G.t + 1.5 + Math.random() * 2; wieldPower(e); } }
    if (e.p.ult >= 1 && isMine(e) && !e.fin && (e.bot || (G.auto && e === G.my)) && G.t > (e.ulT || 0) && unleash(e.p, T, all, G.race.k)) transform(e.p, (k, v) => cue(e, k, v)); if (G.auto && e === G.my && e.p.item && G.t > e.use) useItem(e, list); if (!isMine(e)) glide(e, dt); }
  if (G.arms) { if (G.t > 1.5) for (const e of all) if (isMine(e) && !e.fin && (e === G.my ? !G.mis?.m.hold && (G.auto ? G.arms.wants(e, 2) : inp.shoot || (touch && G.arms.wants(e, 1))) : (G.race.w ? G.t > 9 : G.mis?.m.wing) && G.arms.wants(e, G.race.k))) G.arms.trigger(e, dt); G.arms.update(dt); }
}
function glide(e, dt) { const g = e.tgt, p = e.p; if (!g) return; const a = Math.min((now() - g.at) / 1000 + 0.04, 0.6), d = g.d + (p.hyp > 0 ? 0 : g.vs * a), x = g.x + g.vx * Math.min(a, 0.25), k = 1 - Math.exp(-dt * 11); if (p.hyp <= 0) p.d += g.vs * dt; if (Math.abs(d - p.d) > 70) p.d = d; else p.d += (d - p.d) * k; p.x += (x - p.x) * k; p.h += (g.h - p.h) * k; p.steer = clamp((g.psi - p.psi) * 6, -1, 1); p.psi += (g.psi - p.psi) * k; p.vs = g.vs; p.vx = g.vx; p.yr = 0; p.ax += ((p.boost > 0 ? 70 : 0) - p.ax) * Math.min(1, dt * 8); for (let q = Math.min(dt, 0.1); q > 1e-4; q -= 1 / 60) attitude(p, Math.min(q, 1 / 60)); }

// ------------------------------------------------------------------ frame
let last = now(), hudT = 0, warpA = 0;
const ctx = { mode: 'lobby', T: null, e: null, t: 0, now: 0, calm: false, finished: false, lookBack: false, aspect: 1, lobbyR: 14 };
function frame() { const t = performance.now(); paint(); G.work = performance.now() - t; } // (how long the game's own code took: for the speed test)
function paint() {
  requestAnimationFrame(frame); const n = now(), raw = (n - last) / 1000, dt = Math.min(raw, 0.05); last = n; if (raw < 0.5) G.fps += (1 / Math.max(raw, 0.001) - G.fps) * 0.06; if (!$('gfx').hidden && n - (G.gfxT || 0) > 500) { G.gfxT = n; drawGfx(G); } if (!G.world) return; pull(); let t = n / 1000;
  if (G.mode === 'race') {
    if (G.slow > 0 && !G.paused) G.slow = Math.max(0, G.slow - raw); G.stop = Math.max(0, (G.stop || 0) - raw); const ts = G.ts * (G.stop > 0 ? 0.06 : G.slow > 0 ? 0.42 : 1); // (a beat of slow motion as your ship transforms)
    if (G.paused || cinema.frozen || (raw > 0.3 && alone())) G.go += raw * 1000; else if (ts !== 1) G.go -= raw * 1000 * (ts - 1); // the lab can run the clock fast
    G.t = (n - G.go) / 1000; cinema.play(dt); t = cinema.clock ?? Math.max(0.001, G.t); readInput(); const p = G.focus.p;
    const c = Math.ceil(-G.t); if (c !== G.cd && c <= 3 && G.cd > 0) { G.cd = c; if (c > 0) { count(c); G.sound.play('beep'); } else { count('Go'); G.sound.play('go'); setTimeout(() => count(''), 700); if (G.my && G.rocket > 0) { G.my.p.boost = 1.1; G.my.p.vs = 40; say('Rocket start', 1100); G.sound.play('pad'); director.cue('rocket'); } } } if (c > 3 && $('count').textContent) count('');
    if (G.t < 0) { if (inp.push) { if (!G.held) G.rocket = G.t > -1 ? 1 : 0; G.held = true; } else { G.held = false; G.rocket = 0; } }
    if (touch) { const r = G.t < 0 && c <= 3 && !G.spec; if (r !== G.rk) { G.rk = r; $('tDrift').textContent = r ? 'Rocket' : 'Drift'; } $('tDrift').classList.toggle('now', r && c === 1 && !tch.drift); } // on a phone the ship thrusts by itself, so the start is on the Drift button
    if (G.t >= 0 && !G.paused && !cinema.frozen) { G.simDt = dt * ts; simulate(G.simDt); if (G.ghost && G.my && !G.my.fin && G.my.lap >= 0) G.ghost.note(G.t - G.my.lapT, G.my.p.d - G.my.lap * G.T.L, G.my.p); updateObjs(); missionTick(G.simDt); if (!G.done) cinema.record(G.t, ranking()); finishCheck(); }
    if (G.focus.p.sec !== G.sec) { setActive(G.focus.p.sec); if (G.T.multi) { const nx = (G.sec + 1) % G.T.n; if (!G.worlds[nx] && !G.buildQ.includes(nx)) G.buildQ.push(nx); trimWorlds(); } }
    if (p.sling > 0.1 && !G.paused) { // sparks streaming toward the gravity well you are skimming
      G.sl += dt; const lp = G.T.loops[p.sec], s = G.T.local(p.d, p.sec), q = lp.wells.reduce((a, b) => (Math.abs(mod(s - b.s + lp.L / 2, lp.L) - lp.L / 2) < Math.abs(mod(s - a.s + lp.L / 2, lp.L) - lp.L / 2) ? b : a));
      lp.pos(s + Math.random() * 12, p.x + q.side * 3, 1 + Math.random() * 2, P1, fr); lp.pos(q.s, q.side * (lp.sample(q.s).w + 30), 3, P2); fx.spark(P1, P2.sub(P1).normalize().multiplyScalar(40).addScaledVector(fr.T, p.vs * 0.7), G.world.look.pad, 0.6, 0.5, 2.2);
    } else if (G.sl) { if (G.sl > 1 && G.focus === G.my && !G.my.fin) say(`Slingshot, ${Math.round(p.vs * 10)} km/h`, 1200); G.sl = 0; }
    { // the rush of air off each frame and arch as it goes by: a beat that quickens with your speed
      const lp = G.T.loops[p.sec], s = G.T.local(p.d, p.sec); let k = 0; for (const [s0, len] of G.world.runs || []) if (s > s0 - 1 && s < s0 + len + 20) k = 1 + Math.floor((s - s0 + 1) / 21) + Math.round(s0) * 100;
      for (const a of lp.arches) if (s > a && s < a + 40) k = -1 - Math.round(a); if (k !== G.gate0) { G.gate0 = k; if (k && p.vs > 50 && p.hyp <= 0 && !G.paused) G.sound.play('gate', clamp(p.vs / 130, 0.3, 1.2)); }
    }
    { // what the ears get: your engine, the wind, the rail, the two rivals nearest to you
      const riv = []; for (const e of G.ents.values()) { const o = e.p, q = o.d - p.d; if (e !== G.focus && !e.gone && o.sec === p.sec && Math.abs(q) < 110 && o.hyp <= 0 && o.warp <= 0) riv.push({ id: e.id, kind: e.kind, q, x: o.x - p.x, dv: o.vs - p.vs, v: o.vs }); } riv.sort((a, b) => Math.abs(a.q) - Math.abs(b.q));
      G.sound.frame({ on: !G.paused && $('sheet').hidden && p.hyp <= 0 && cinema.kind !== 'photo' && cinema.kind !== 'intro', t: G.t, v: p.vs, boost: p.boost > 0, air: !p.ground && !p.fly, thr: G.t < 0 ? (inp.gas && !touch ? 0.9 : 0.15) : cinema.kind === 'replay' ? 1 : p.thr, drift: p.drift, charge: p.charge, scr: p.scr, kind: G.focus.kind, draft: p.draft, last: G.race.l > 1 && p.d >= (G.race.l - 1) * G.T.L && !G.done, hyper: p.hyp > 0, quiet: G.paused, riv });
    }
  } else { G.t = 0; lobbySync(); }
  // Worlds that will be needed soon are prepared where a pause cannot be seen: the lobby, the countdown, the
  // light-speed tunnel. One at a time: the build blocks for a moment, the shaders then compile in the background,
  // and the first draw waits for the next quiet frame after they are ready.
  if (G.mode !== 'race' || G.t < -0.4 || G.focus.p.hyp > 0.3) {
    if (!G.busy && G.world?.ready) post.rehearse(G.world);
    const pend = G.worlds.find((w) => w && !w.ready);
    if (pend) { if (pend.warmed) finish(pend); }
    else if (G.buildQ.length && n - (G.buildT || 0) > 250) { G.buildT = n; if (!locs.has(G.T.loops[G.buildQ[0]].id)) need([G.T.loops[G.buildQ[0]].id]); else { const k = G.buildQ.shift(); if (!G.worlds[k]) prepare(k); } }
  }
  // Physics runs in fixed steps of 1/120 s, and a frame rarely ends on one. Everything drawn is moved on by the part of
  // a step left over, then put back: without that the road jerks along by up to a metre from one frame to the next.
  const over = G.mode === 'race' && G.t > 0 && cinema.clock === null ? Math.min(G.acc, DT) : 0; for (const e of G.ents.values()) { const p = e.p; e.held = 0; if (over && isMine(e) && p.warp <= 0 && p.hyp <= 0 && p.fall <= 0) { e.held = 1; e.d0 = p.d; e.x0 = p.x; e.h0 = p.h; p.d = Math.min(p.d + p.vs * over, p.gate); p.x += p.vx * over; p.h += p.vh * over; } }
  for (const e of G.ents.values()) if (!e.gone) poseShip(e, dt, n / 1000);
  if (G.arms && G.mode === 'race') G.arms.draw();
  if (G.ghost?.show && G.mode === 'race' && G.my) G.ghost.pose(G.world.scene, G.T.loops[0], G.t - G.my.lapT, fr, M4, G.my.lap >= 0 && !G.my.fin && !cinema.kind);
  // camera
  const f = G.focus, fp = f?.p; Object.assign(ctx, { mode: G.mode, T: G.T, e: f, t: G.t, now: n / 1000, calm: G.calm, finished: G.mode === 'race' && !!G.done && !!f?.fin && fp.hyp <= 0, lookBack: G.mode === 'race' && inp.look && !G.spec && fp.hyp <= 0, aspect: page.w / page.h, lobbyR: G.lobbyR || 14, hangar: G.mode === 'lobby' && $('lobby').dataset.view === 'ship' });
  { const hold = G.paused || (cinema.kind === 'photo' && cinema.still) ? 0 : dt; if (!cinema.camera(hold, n / 1000)) director.update(hold, ctx); else { const L = director.lens; L.flash = Math.max(0, L.flash - dt * 2.4); L.bloom *= 0.95; L.tint = 0; } }
  { const l = G.arms?.lock, L = $('lock'), on = !!l && !cinema.kind && !G.done && G.mode === 'race' && !G.mis?.m.hold; if (on) { const q = l.p || l; G.T.pos(q.d + (l.p ? 0 : Math.max(0, G.focus.p.d - (G.arms.pd || 0))), G.sec, q.x, q.h + 0.4, P1); P1.project(cam); L.style.transform = `translate(${((P1.x * 0.5 + 0.5) * page.w).toFixed(1)}px,${((0.5 - P1.y * 0.5) * page.h).toFixed(1)}px)`; } if (L.hidden === on) L.hidden = !on; }
  { const fill = G.world.fill; fill.position.copy(cam.position).addScaledVector(cam.up, 14); fill.target.position.copy(f?.pos || cam.position); }
  { // tell the road which ships are over it
    const U = G.world.shipU; if (U) { const n = U.uShP.value.length, l = nearS; l.length = 0; for (const e of G.ents.values()) if (e.pos && !e.gone && e.p.sec === G.sec && e.ship?.o.visible && !(e.p.hyp > 0)) l.push(e); if (l.length > Math.min(n, 4)) l.sort((a, b) => cam.position.distanceToSquared(a.pos) - cam.position.distanceToSquared(b.pos));
      { const M = (post.movers ||= []); M.length = 0; for (const e of l) if (M.length < 4) { const b = e.ship.o.children[0]; b.userData.taaK = 1 + 0.35 * (e.ship.ultra.k || 0); M.push(b); } }
      const sd = G.world.sunDir; U.uShO.value.set(sd.x, 0, sd.z).multiplyScalar(Math.min(1.2, 0.5 / Math.max(0.3, sd.y)));
      { const e = G.focus, v = G.world.u.uNight.value; if (e?.pos && e.fwd && v > 0.02 && !e.p.fall && l.includes(e)) { U.uHd.value.set(e.pos.x, e.pos.y, e.pos.z, v * 2.1 * Math.exp(-Math.max(0, e.p.h) * 0.12)); U.uHdF.value.copy(e.fwd); } else U.uHd.value.w = 0; } // (its headlight, at night)
      for (let i = 0; i < n; i++) { const e = l[i], P = U.uShP.value[i], F = U.uShF.value[i]; if (!e) { P.set(0, -1e5, 0, 0); continue; } const p = e.p, lit = p.fall > 0 ? 0 : G.mode === 'race' ? clamp(p.vs / 110, 0.1, 1) * 0.24 + (p.boost > 0 ? 1.1 : 0) : 0.08; P.set(e.pos.x, e.pos.y, e.pos.z, Math.max(0, p.h)); const c = Math.cos(p.psi), s = Math.sin(p.psi); P2.copy(e.fwd); F.set(P2.x * c + e.rt.x * s, P2.y * c + e.rt.y * s, P2.z * c + e.rt.z * s, p.fly ? 0 : 1 + e.kind + (e.ship.ultra.k > 0.5 ? SHIPS.length : 0)); cK.set(p.ul > 0 ? FORMS[e.kind].c : p.boost > 0 ? '#ffa04a' : '#58c8ff').multiplyScalar(p.ul > 0 ? lit + 1.1 : lit); U.uShC.value[i].set(cK.r, cK.g, cK.b); } } }
  lampsTick(G.paused || cinema.frozen ? 0 : dt);
  if (G.wx) { const hold = G.paused || cinema.frozen; if (f?.fwd) P2.copy(f.fwd).multiplyScalar(fp.vs); else P2.set(0, 0, 0); if (fp && G.mode === 'race' && !cinema.frozen) G.hourNow = G.wx.hour(G.lab.hour ?? (G.solo === 'trial' || G.T.multi || !G.race ? 0 : fp.d / (G.T.L * G.race.l))); const k = G.wx.update(G.mode === 'race' ? Math.max(0, G.t) : 0, hold ? 0 : dt, cam, P2, G.calm); if (G.wx.boom) { G.wx.boom = false; setTimeout(() => G.sound.play('thunder'), 250 + Math.random() * 900); } G.sound.air?.(k * (G.wx.K.air || 0)); } else G.sound.air?.(0);
  G.world.update(t, cam, f && fp.sec === G.sec ? { s: G.T.local(fp.d, fp.sec), x: fp.x, gateDist: G.mode === 'race' ? fp.gate - fp.d : 1e9 } : null);
  for (const e of G.ents.values()) if (e.held) { e.p.d = e.d0; e.p.x = e.x0; e.p.h = e.h0; }
  // overlays: wormhole tunnel, light-speed tunnel and its white-out
  const wv = fp?.warp > 0 && fp.wT > 1 && cinema.kind !== 'photo' ? Math.min(1, (WARP - fp.warp) * 6 + 0.2) : 0; warpA += (wv - warpA) * Math.min(1, dt * (wv ? 16 : 7));
  const hy = G.mode === 'race' && fp?.hyp > 0; if (hy) G.hyFade = 1; else G.hyFade = Math.max(0, G.hyFade - dt * 2.6);
  G.world.veil(hy); fx.hyper.material.depthTest = hy; // inside the tunnel the world is hidden and the ship flies in front of the streaks
  const hv = hy ? 1 : G.hyFade, hk = hy ? Math.max(clamp(1 - (HYPER - fp.hyp) / 0.5, 0, 1) * 0.6, clamp(1 - fp.hyp / 0.4, 0, 1)) : G.hyFade * G.hyFade;
  fx.update(G.paused || (cinema.kind === 'photo' && cinema.still) ? 0 : dt, cam, { speed: G.mode === 'race' && fp ? fp.vs + (fp.boost > 0 ? 25 : 0) : 0, warp: warpA, hyper: hv, hyperK: hk, dir: f?.fwd, color: fp?.ul > 0 && G.mode === 'race' ? FORMS[f.kind].c2 : G.world.look.streak || '#dfeaff', q: post.q, px: (post.h / 720) * post.s, mobile: page.w < 600 });
  // heads-up display
  if (G.mode === 'race') {
    hudT += dt; if (hudT > 0.06) { hudT = 0; const l = ranking(); if (!l.includes(G.focus)) G.focus = l[0]; drawHud(G, l, G.focus); mapDraw(G.T, l.filter((e) => !e.gone && e.p.sec === G.sec), G.focus); $('dil').style.opacity = fp.dil > 0 ? 1 : G.front && G.my && !G.my.fin ? clamp((80 - G.mis.gap) / 70, 0, 0.9) : 0; if (!$('sheet').hidden && G.view !== 'table') drawResults(G, l, G.my); }
    const chased = !!G.front && !!G.my && !G.my.fin && G.mis.gap < 150, threat = chased || !!G.my && !G.my.fin && G.objs.some((o) => o.k === 'comet' && o.target === G.net.id && !o.dead); if ($('rear').hidden === threat) $('rear').hidden = !threat; G.rear = threat;
  }
  { // the lens: rain where it rains, a splash from a spout, grit from a dust devil. It clears in a few seconds
    const L = director.lens, w = G.world.look, hush = G.calm || director.nose || cinema.kind === 'podium' || G.mode !== 'race' || !fp || fp.hyp > 0; G.splash = Math.max(0, (G.splash || 0) - dt * 0.33); const rain = Math.max(G.world.id === 'titan' && !(fp?.cover) ? 0.1 : 0, G.wx && G.wx.K.wet > 0.6 ? G.wx.k * 0.22 : 0); L.wet += ((hush ? 0 : Math.max(rain, G.splash)) - L.wet) * Math.min(1, dt * 5); if (G.splash <= 0) L.wetC.set(0, 0, 0, 0); void w;
  }
  { // hot air: just behind the engines of the ship you are flying
    const H = (director.lens.heat ||= new THREE.Vector4()), on = G.mode === 'race' && fp && f.pos && f.fwd && !director.nose && fp.hyp <= 0 && !G.calm && !cinema.kind && !G.done ? (fp.boost > 0 ? 1 : 0.32) * clamp(fp.vs / 90, 0, 1) : 0; H.w += (on - H.w) * Math.min(1, dt * 6);
    if (H.w > 0.01 && f.pos) { P1.copy(f.pos).addScaledVector(f.fwd, -6.2); const z = Math.max(2, cam.position.distanceTo(P1)); P1.project(cam); H.x = P1.x * 0.5 + 0.5; H.y = P1.y * 0.5 + 0.5; H.z = clamp(1.7 / z, 0.05, 0.3); }
  }
  send();
  shipSky.tSky.value = G.world.u.tSky.value || dark(); shipSky.tSkyP.value = G.world.u.tSkyP.value || dark();
  let inset = null; if (G.rear && G.mode === 'race' && fp.hyp <= 0) { director.updateRear(ctx); if (!(G.rearN-- > 0) || G.rearW !== page.w) { const b = $('rear').getBoundingClientRect(); G.rearN = b.width ? 40 : 0; G.rearW = page.w; G.rearAt = [b.left + 3, b.top + 3, b.width - 6, b.height - 6]; } inset = { cam: director.rear, rect: G.rearAt }; } else G.rearN = 0;
  // Paused, nothing moves: the last picture stays up and the graphics chip rests. (A new size or level draws it again.)
  { const k = G.paused && G.mode === 'race' && !cinema.kind ? `${post.w}|${post.h}|${post.q}|${G.world.key}|${page.w}|${director.view}` : ''; if (k && k === G.still) { if (++G.stills > 24) return; } else { G.still = k; G.stills = 0; } }
  // In the menu and on the results page nobody is steering. A few seconds after the last touch the picture behind them is drawn 30 times a second,
  // and after two minutes 15 times, whatever the screen can do: it only turns slowly, and the device stays cooler and lasts longer.
  if ((G.mode === 'lobby' || (G.mode === 'race' && G.done && !cinema.kind && !$('sheet').hidden)) && !G.testing && !G.lab.awake) { const idle = n - G.touchAt, gap = idle > 120000 ? 64 : idle > 4000 ? 31 : 0; if (gap && n - G.drawnAt < gap) return; } G.drawnAt = n;
  const draw = () => post.render(G.world, director.lens, G.world.look.expo ?? 0.85, inset); draw(); cinema.shutter(draw); if (!cinema.kind) post.watch(raw);
}

// ------------------------------------------------------------------ page wiring
G.touchAt = now(); G.drawnAt = 0; for (const k of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'scroll', 'focusin']) addEventListener(k, () => { G.touchAt = now(); }, { passive: true, capture: true });
const saveSound = () => store.set('snd', { on: G.sound.on, ...G.sound.vol });
function setSound(on) { G.sound.mute(!on); G.sound.boot(); saveSound(); drawSound(G); if (on) G.sound.play('click'); }
const toggleSound = () => setSound(!G.sound.on);
for (const id of ['mute']) $(id).onclick = () => { $('snd').hidden = false; drawSound(G); $('sndX').focus({ preventScroll: true }); }; $('sndX').onclick = () => { $('snd').hidden = true; }; $('sndOn').onclick = () => setSound(true); $('sndOff').onclick = () => setSound(false);
for (const k of ['music', 'fx', 'engine']) { $('v_' + k).oninput = (e) => { G.sound.boot(); G.sound.setVol({ [k]: e.target.value / 100 }); if (!G.sound.on) setSound(true); drawSound(G); }; $('v_' + k).onchange = () => { saveSound(); if (k === 'fx') G.sound.play('crate'); if (k === 'engine') G.sound.play('turbo', 2); }; }
for (const n of ['pointerdown', 'keydown']) addEventListener(n, () => { if (G.sound.on) G.sound.boot(); }, { passive: true }); // browsers allow sound only after a tap or a key
// ---- full screen. A browser allows it only in answer to a tap, so with the setting on (as it is on a phone until you
// say otherwise) Start asks for it. An iPhone has no such thing for web pages: there the row says how to get it.
const full = { can: !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen) && document.fullscreenEnabled !== false, app: matchMedia('(display-mode:fullscreen),(display-mode:standalone)').matches || navigator.standalone === true, phone: /iPhone|iPod/.test(navigator.userAgent),
  get on() { return !!(document.fullscreenElement || document.webkitFullscreenElement); },
  want: store.get('full', touch),
  enter() { if (!full.can || full.app || full.on) return; const d = document.documentElement; try { (d.requestFullscreen ? d.requestFullscreen({ navigationUI: 'hide' }) : d.webkitRequestFullscreen())?.catch?.(() => {}); } catch { /* embedded pages may not allow it */ } },
  leave() { if (full.on) try { (document.exitFullscreen || document.webkitExitFullscreen).call(document)?.catch?.(() => {}); } catch { /* already gone */ } },
  draw() { $('full').hidden = full.app || !(full.can || full.phone); $('vFull').textContent = full.can ? (full.want ? 'On' : 'Off') : 'How to'; } };
$('full').onclick = () => { if (!full.can) { $('fullNote').hidden = !$('fullNote').hidden; $('fullNote').scrollIntoView({ block: 'center' }); return; } full.want = !full.want; store.set('full', full.want); if (full.want) full.enter(); else full.leave(); full.draw(); }; full.draw();
drawSound(G); const ready = async (b, then) => { const t = b.textContent, m = G.mode; if (G.busy) { b.textContent = 'Loading the track'; b.disabled = true; await settled(); b.textContent = t; b.disabled = false; if (G.mode !== m) return; } then(); };
$('go').onclick = () => { if (full.want) full.enter(); G.sound.boot(); ready($('go'), launch); }; const launch = () => { if (G.trial) return newRace(G.sel.c, 'trial'); const w = G.watchable(); if (w) begin({ ...w, g: w.g.map(String) }, now() - w.e, true); else newRace(); };
$('camBtn').onclick = () => G.cycleView(); $('menu').onclick = () => pause(true); $('resume').onclick = () => pause(false); $('leave').onclick = () => { G.skip = G.race?.i; toLobby(); }; $('back').onclick = () => { if (G.won?.length) return G.reveal(); G.skip = G.race?.i; toLobby(G.solo === 'cup' || G.solo === 'story' ? 'career' : ''); }; $('again').onclick = () => { if (full.want) full.enter(); if (G.mis) { const m = G.mis.m; if (!G.mis.stars) { whenReady(G.race.c, $('again'), () => { if (G.mode === 'race' && G.done) { G.misN = m.n; newRace(G.race.c, 'story'); } }); return; } if (cinema.kind) { cinema.end(); cinema.podDone = true; } $('sheet').hidden = true; G.misSel = nextMission(G.career); const on = () => { G.skip = G.race?.i; toLobby('career'); }; if (m.after) playScene(G, settle(MISSIONS[m.n], G.career.picks).after, on); else on(); return; } if (G.solo === 'cup' && G.view === 'race') { G.view = 'table'; if (cinema.kind === 'podium') { cinema.end(); cinema.podDone = true; } drawTable(G); frameView(); G.sound.play(G.cup.done && inThree(G.cup.place) ? 'win' : 'click'); return; } if (G.solo === 'cup' && G.cup.done) { toLobby('career'); return; } const solo = G.solo, c = nextCourse(), go = () => { if (G.mode === 'race' && G.done) { if (solo) newRace(c, solo); else { setSel({ c }); newRace(c); } } }; whenReady(c, $('again'), go); };
$('replay').onclick = () => { cinema.replay(); frameView(); }; $('filmX').onclick = () => { if (cinema.kind === 'photo') cinema.photo(false); else if (cinema.kind === 'replay') cinema.end(); frameView(); }; $('photo').onclick = $('photo2').onclick = $('filmPhoto').onclick = () => cinema.photo(true); $('card').onclick = () => skipIntro();
for (const id of ['setBtn', 'set2']) $(id).onclick = () => { $('set').hidden = false; drawLobby(G); drawSound(G); $('setX').focus({ preventScroll: true }); }; $('setX').onclick = () => { $('set').hidden = true; $('fullNote').hidden = true; };
for (const id of ['gfxBtn']) $(id).onclick = () => { $('gfx').hidden = false; drawGfx(G); $('gfxX').focus({ preventScroll: true }); }; $('gfxX').onclick = () => { $('gfx').hidden = true; };
$('fresh').onclick = () => location.reload();
// The speed test: twenty seconds of a race the game flies by itself, and what it took to draw
// `mins`: the long one, which shows whether the device slows down as it gets warm
const speedTest = (b, mins) => { if (G.mode !== 'lobby' || G.testing) return; G.testing = true; G.testLong = !!mins; const LEN = mins ? mins * 60 + 1 : 21, M = []; let awake = null; if (mins) navigator.wakeLock?.request('screen').then((w) => { awake = w; if (!G.testing) w.release(); }).catch(() => {}); $('gfx').hidden = true; G.sound.boot(); const c = course('earth'), was = G.auto, sel = { ...G.sel };
  whenReady(c, b, () => { if (G.mode !== 'lobby') { G.testing = false; return; } G.auto = true; newRace(c, 'test'); say('Speed test', 1500); const WK = []; let slow = 0, ours = 0; G.work = 0; const T = [], n0 = { t: 0 };
    const look = () => { if (G.solo !== 'test') return done(false); const t = now(); if (n0.t && G.t > 1 && !G.paused) { const d = t - n0.t; if (d < 400) { T.push(d); if (mins) (M[Math.min(mins - 1, ((G.t - 1) / 60) | 0)] ||= []).push(d); if (G.work) WK.push(G.work); if (d > 33) { slow++; if (G.work > 20) ours++; } } } n0.t = t; if (G.t > LEN) return done(true); requestAnimationFrame(look); };
    const done = (ok) => { G.testing = false; G.auto = was; awake?.release(); if (!ok) return; T.sort((a, b) => a - b); const avg = T.reduce((a, b) => a + b, 0) / T.length, worst = T.slice(-Math.max(1, Math.round(T.length / 100))), low = worst.reduce((a, b) => a + b, 0) / worst.length, X = post.parts() || { full: 0, js: 0, mirror: 0, scene: 0, rest: 0, way: '-' }, own = X.full, f1 = (v) => v.toFixed(1), WS = WK.sort((a, b) => a - b), wk = (q) => f1(WS[Math.min(WS.length - 1, (WS.length * q) | 0)] || 0), gl = post.gl.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'), ua = navigator.userAgent;
      G.testOut = `${Math.round(1000 / avg)} frames a second, ${Math.round(1000 / low)} in the slowest moments\nOne picture takes ${f1(own)} ms to draw (${X.way} way${X.other ? `, ${f1(X.other)} the other way, kept the ${X.keep}` : ''})\nReflections ${f1(X.mirror)}, world ${f1(X.scene)}, finish ${f1(X.rest)}, of it ${f1(X.js)} in the game's code\nThe game's code each frame: ${wk(0.5)} ms, at worst ${wk(0.99)}\nUsual gap between frames ${f1(T[T.length >> 1])} ms, ${slow} long ones of ${T.length}, ${ours} of them ours\n${['Low', 'Medium', 'High'][post.q]}${G.pic === 'auto' ? ' (Auto)' : ''}, drawn at ${post.w} × ${post.h}, shown at ${post.gl.domElement.width} × ${post.gl.domElement.height}\n${x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : 'Unknown graphics chip'}\n${(ua.match(/\(([^)]*)\)/) || [, ''])[1]}, ${(ua.match(/(Edg|OPR|Firefox|CriOS|FxiOS|SamsungBrowser|Chrome|Version)\/[\d]+/) || ['browser'])[0].replace('Version', 'Safari')}`;
      if (mins) G.testOut = `${mins} minutes without a break\n${M.map((m, i) => { m.sort((a, b) => a - b); const n = Math.max(1, Math.round(m.length / 100)); return `Minute ${i + 1}: ${Math.round((1000 * m.length) / m.reduce((a, b) => a + b, 0))}, slowest ${Math.round((1000 * n) / m.slice(-n).reduce((a, b) => a + b, 0))}`; }).join('\n')}\n${G.testOut}`;
      if (X.keep) store.set('way', { id: G.fitId, w: X.keep }); toLobby(); G.sel = { ...sel }; showCourse(G.sel.c, true); drawLobby(G); $('gfx').hidden = false; drawGfx(G); $('testCopy').focus({ preventScroll: true }); };
    requestAnimationFrame(look); }); };
$('testGo').onclick = () => speedTest($('testGo'), 0); $('testLong').onclick = () => speedTest($('testLong'), 10);
$('testCopy').onclick = async () => { const b = $('testCopy'); try { await navigator.clipboard.writeText('Slingshot speed test\n' + G.testOut); b.textContent = 'Copied'; } catch { const r = document.createRange(); r.selectNodeContents($('testOut')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent = 'Press copy'; } setTimeout(() => { b.textContent = 'Copy result'; }, 2000); };
$('helpBtn').onclick = $('help2').onclick = $('help3').onclick = () => { drawGuide(G, { ICON, formIcon }); $('help').hidden = false; $('helpX').focus({ preventScroll: true }); $('help').firstElementChild.scrollTop = 0; }; $('helpX').onclick = () => { $('help').hidden = true; };
$('pilot').value = G.me.name; $('pilot').oninput = (e) => { G.me.name = e.target.value.trim().slice(0, 16) || 'Pilot'; store.set('name', G.me.name); drawLobby(G); send(true); };
const clean = (s) => s.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 20), goGrid = (g) => { G.net.switch(g || 'open'); try { history.replaceState(null, '', g && g !== 'open' ? '#' + g : location.pathname + location.search); } catch { /* embedded pages may not allow it */ } $('code').value = ''; G.pts = 0; drawLobby(G); };
$('priv').onclick = () => goGrid(G.net.grid === 'open' ? `${pick(['vega', 'rigel', 'altair', 'deneb', 'mira', 'spica', 'atlas', 'lyra'])}-${100 + Math.floor(Math.random() * 900)}` : 'open'); $('join').onsubmit = (e) => { e.preventDefault(); const g = clean($('code').value); if (g) goGrid(g); };
$('invite').onclick = async () => { const g = G.net.grid, t = window.claude?.use ? (g === 'open' ? 'Race me in Slingshot: open the game page and press Start.' : `Race me in Slingshot: open the game page and join grid ${g}`) : location.href; try { await navigator.clipboard.writeText(t); $('invite').textContent = 'Copied'; } catch { $('invite').textContent = g === 'open' ? 'Share this page' : 'Grid code: ' + g; } setTimeout(() => ($('invite').textContent = 'Copy invite'), 2500); };
addEventListener('hashchange', () => { const g = clean(location.hash.slice(1)) || 'open'; if (g !== G.net.grid) G.net.switch(g); });
document.addEventListener('visibilitychange', () => { G.away = document.hidden; G.sound.sleep(document.hidden); if (!G.away) catchUp(); send(true); });

cinema = new Cinema(G, director, fx, post, { alone, frameView, pause });

// ------------------------------------------------------------------ lab hooks: start races, move ships, free the camera (used by tools/ and tests)
G.lab = {
  start({ course = 0, laps, bots = 5, skill = 1, ultimate = 0, battle = 0, auto = true, skip = true, solo = '' } = {}) { const c = typeof course === 'string' ? Math.max(0, COURSES.findIndex((q) => q.id === course)) : course; if (G.mode === 'race') toLobby(); setSel({ c, b: bots, k: skill, u: ultimate ? 1 : 0, w: battle ? 1 : 0, l: laps ?? COURSES[c].laps }); G.auto = auto; newRace(c, solo); if (skip) G.go = now() - 50; return G.lab.state(); },
  goto(to, x = 0) { const T = G.T, e = G.my || G.focus, sec = typeof to === 'object' ? (to.sector ?? e.p.sec) : e.p.sec, u = typeof to === 'object' ? to.u : to, lapBase = Math.floor(Math.max(0, e.p.d) / T.L) * T.L; place(e.p, T, lapBase + T.S[sec] + u * T.loops[sec].L, x, sec); e.p.vs = 100; e.lap = Math.floor(e.p.d / T.L); director.cue('cut'); return G.lab.state(); },
  mission(id) { const n = typeof id === 'number' ? id : MISSIONS.findIndex((m) => m.id === id); if (G.mode === 'race') toLobby(); G.auto = true; for (let i = 0; i < n; i++) G.career.story[MISSIONS[i].id] ||= 1; G.misN = n; newRace(course(MISSIONS[n].at), 'story'); G.go = now() - 50; return MISSIONS[n].name; },
  cup(id, fresh = true) { if (G.mode === 'race') toLobby(); G.auto = true; G.startCup(id, fresh); G.go = now() - 50; }, unlock(on) { for (const c of CUPS) { if (on) G.career.cups[c.id] = 1; else delete G.career.cups[c.id]; } saveCareer(); drawLobby(G); },
  pack(gap = 10) { const e = G.my || G.focus; let i = 0; for (const q of G.ents.values()) if (q !== e && isMine(q)) { i++; place(q.p, G.T, e.p.d + (i % 2 ? 1 : -1) * gap * Math.ceil(i / 2), ((i % 3) - 1) * 7, e.p.sec); q.p.vs = e.p.vs; q.lap = e.lap; } },
  weather(kind, at = 0) { G.wx?.end(); G.wx = new Weather(G.world, 1, kind); G.wx.t0 = G.t - at; return G.wx.kind; },
  power(e = G.my) { e.p.pw = 0; return wieldPower(e); }, ultra(on = true) { const e = G.my || G.focus; e.p.ug = 1; e.p.ult = 1; if (on) transform(e.p, (k, v) => cue(e, k, v)); return e.p.ul; },
  give(item) { (G.my || G.focus).p.item = item; }, use() { fireMine(); }, auto(on) { G.auto = !!on; },
  items(on) { G.noItems = !on; if (!on) for (const e of G.ents.values()) e.p.item = null; }, // off: nobody picks anything up (clean screenshots)
  freecam(f) { director.free = f || null; director.cue('cut'); },
  quality(q) { post.setTier(q); }, pause(on) { pause(!!on); }, timescale(k) { G.ts = clamp(+k || 1, 0.1, 12); },
  state() { const e = G.focus, p = e?.p; return { mode: G.mode, t: r2(G.t), course: G.race ? COURSES[G.race.c].id : COURSES[G.sel.c].id, sector: G.sec, place: G.world?.id, d: p ? Math.round(p.d) : 0, lap: e ? e.lap : 0, speed: p ? Math.round(p.vs) : 0, rank: e ? ranking().indexOf(e) + 1 : 0, ships: G.ents.size, fin: e?.fin || 0, done: !!G.done, tier: post.q, build: G.world?.buildMs, errors: G.errors.slice(-5) }; },
  bench(n = 30) { return post.bench(G.world, director.lens, n); },
  ships() { return [...G.ents.values()].map((e) => ({ id: e.id, name: e.name, d: Math.round(e.p.d), x: r2(e.p.x), sec: e.p.sec, hyp: e.p.hyp > 0, fin: e.fin, gone: e.gone })); },
};

// Keep a copy of the game on this device: it opens at once next time, and without a connection (sw.js)
if ('serviceWorker' in navigator && !window.claude?.use && /^https?:$/.test(location.protocol) && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then((r) => { G.allIn.then(() => setTimeout(() => r.active?.postMessage({ refresh: [location.href, ...performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /^http/.test(n))] }), 3000)); }).catch(() => {});
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data === 'new-version') { G.fresh = true; drawLobby(G); } });
}

G.dev = { post, director, fx, cam, cinema }; // for the lab and the console

// ------------------------------------------------------------------ boot
$('bootMsg').textContent = 'Charting the worlds';
// a world that fails to load must not take the game down: it gets a plain sky, and the reason is kept for the lab
const PLAIN = { look: { top: '#04060f', mid: '#10182e', hor: '#2a3558', low: '#141a2c', sun: '#fff1d8', sunDir: [0.4, 0.5, -0.5], stars: 1, fog: 0.0002, track: '#2a2e3a', edge: '#ff5a36', glow: '#ff6a3c', pad: '#46b7ff', prop: '#888', ui: '#1a2348', ink: '#f4eee0', accent: '#ff5a36', on: '#160603' }, build(w, kit) { kit.sky(w, this.look); } };
G.broken = {};
// Only the worlds of the track you are about to see are fetched now; the rest follow while you are in the menu (see below).
await need(new Track(COURSES[G.sel.c]).loops.map((l) => l.id).slice(0, 2));
$('bootMsg').textContent = 'Raising the first world'; await new Promise((r) => setTimeout(r, 30)); // let the line paint: the build below blocks
buildLobby(G); { const id = (() => { const c = post.gl.getContext(), x = c.getExtension('WEBGL_debug_renderer_info'); return `5|${x ? c.getParameter(x.UNMASKED_RENDERER_WEBGL) : ''}|${Math.min(innerWidth, innerHeight)}`; })(), known = store.get('fit', null); G.fitId = id; { const y = store.get('way', null); if (y?.id === id && y.w === 'old') post.setWay(false); } if (known?.id === id && [0, 1, 2].includes(known.q)) post.fit = known; }
if (G.pic === 'auto' && !post.fit) { try { post.fit = { ...post.fitFor(post.gauge()), id: G.fitId }; store.set('fit', post.fit); } catch (e) { console.warn('speed test skipped: ' + e); } } // a new device: time it once
post.choose(G.pic); showCourse(G.sel.c, true, (n, of) => { $('bootMsg').textContent = `Preparing the first world, ${n} of ${of}`; }); await settled();
for (const id of Object.keys(LOCATIONS)) coming.has(id) || (restOf = restOf.then(() => need([id]))); restOf.then(allIn);
frameView(); lobbyShips(); drawLobby(G); try { warmExtras(); } catch (e) { console.warn('warm-up skipped: ' + e); } frameView(); G.net.start(clean(location.hash.slice(1)) || 'open'); requestAnimationFrame(frame); document.body.classList.remove('boot');
document.fonts?.ready.then(() => { frameView(); for (const e of G.ents.values()) dropMesh(e); });
