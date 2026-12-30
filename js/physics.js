// Ship physics in the track's own moving frame: d = race distance, x = metres right of centre (measured along the
// deck surface), h = height off the deck, psi = yaw relative to the track, vs / vx / vh = speed along, across, up.
// Because the frame turns with the track, bends throw you outward, crests launch you and dips press you down.
// The hull is a rigid body on a hover field: it has weight and turning inertia, its weight shifts onto the nose under
// braking and onto the tail under thrust, it leans and pitches on springs, its sideways grip builds, peaks and lets go
// as it slides, and it trades momentum with whatever it hits.
// Fixed step, no randomness, no clocks: the same inputs always give the same result.
import { clamp, lerp, mod } from './util.js';
import { FLY_H } from './track.js';
import { FORMS, GAIN, fxOf } from './forms.js';

export const HOVER = 1.1; // ride height
export const WARP = 1.3; // seconds inside a wormhole
export const MACH = 148; // faster than this and a ship breaks through its own shock wave
export const HYPER = 2.6; // seconds at light speed between sectors: the same for every ship
export const ASSIST = 0.55; // share of the track's turning that the nose follows by itself
export const HOLD = 3.5; // how firmly the nose swings back to the track line (tuned with test/keys.mjs)
export const FLY_W = 30; // half-width of the free-flight corridor
export { FLY_H };

export const SHIPS = [
  { name: 'Kestrel', note: 'Balanced', top: 118, acc: 50, turn: 1.95, grip: 6.2, lat: 104, boost: 1, mass: 1 },
  { name: 'Anvil', note: 'Fastest flat out, heavy', top: 124, acc: 42, turn: 1.7, grip: 5.8, lat: 98, boost: 0.95, mass: 1.35 },
  { name: 'Mayfly', note: 'Quick off the line, light', top: 115, acc: 62, turn: 2.2, grip: 6.8, lat: 112, boost: 1, mass: 0.8 },
  { name: 'Halo', note: 'Long boosts', top: 116, acc: 48, turn: 2.0, grip: 5.4, lat: 100, boost: 1.28, mass: 0.95 },
  { name: 'Manta', note: 'Holds any bend', top: 116, acc: 47, turn: 2.05, grip: 7.2, lat: 118, boost: 0.95, mass: 1.05 },
  { name: 'Stiletto', note: 'Top speed, hard to hold', top: 125, acc: 46, turn: 1.85, grip: 5.2, lat: 95, boost: 1.05, mass: 0.85 },
  { name: 'Rook', note: 'Shoves rivals aside', top: 119, acc: 52, turn: 1.65, grip: 6.0, lat: 102, boost: 0.9, mass: 1.6 },
  { name: 'Seraph', note: 'Turns on a point, short boosts', top: 117, acc: 56, turn: 2.3, grip: 6.4, lat: 106, boost: 0.88, mass: 0.85 },
  // the ships that are won in the story (career.js), and the one for the Grand Final
  { name: 'Magpie', note: 'Quick off the line, long boosts', top: 117.5, acc: 57, turn: 1.95, grip: 5.9, lat: 101, boost: 1.12, mass: 1.1 },
  { name: 'Caravel', note: 'Light and fast, drifts wide', top: 121, acc: 47, turn: 2.05, grip: 5.6, lat: 101, boost: 1.08, mass: 0.78 },
  { name: 'Gemini', note: 'Wide and steady, holds bends', top: 117.5, acc: 51, turn: 1.95, grip: 7.0, lat: 115, boost: 0.98, mass: 1.25 },
  { name: 'Lamplighter', note: 'Fills its ultimate meter fastest', top: 118, acc: 50, turn: 2.0, grip: 6.3, lat: 105, boost: 1.02, mass: 1.0, fill: 1.35 },
  { name: 'Echo', note: 'Turns like a thought, weighs nothing', top: 119, acc: 58, turn: 2.35, grip: 5.8, lat: 103, boost: 0.92, mass: 0.66 },
  { name: 'Dawn', note: 'Good at everything', top: 120.5, acc: 53, turn: 2.1, grip: 6.4, lat: 107, boost: 1.05, mass: 0.98 },
  { name: 'Monarch', note: 'Fast and heavy: others make way', top: 122.5, acc: 50, turn: 1.9, grip: 6.1, lat: 103, boost: 1.05, mass: 1.4 },
];
export const ITEMS = {
  worm: { name: 'Wormhole', hint: 'Opens ahead of you and skips 400 m' },
  burn: { name: 'Afterburner', hint: 'Two seconds of full thrust' },
  comet: { name: 'Comet', hint: 'Homes in on the ship ahead' },
  shield: { name: 'Magnetosphere', hint: 'Blocks one hit and rams rivals' },
};
export function rollItem(rank, n, r = Math.random()) {
  const back = n > 1 ? rank / (n - 1) : 0.5; // 0 leader, 1 last
  const w = { worm: 0.2 + back * 1.2, burn: 1.6, comet: rank === 0 ? 0 : 0.8, shield: 1.4 - back * 0.6 };
  let s = 0; for (const k in w) s += w[k]; r *= s; for (const k in w) if ((r -= w[k]) <= 0) return k; return 'burn';
}

// Steering gets calmer with speed, so a tap at 1200 km/h is a lane change and not a spin.
export const turnRate = (K, v) => K.turn * 0.92 * (0.55 + 0.45 * Math.min(1, v / 60)) * (1 - 0.2 * clamp((v - 50) / 60, 0, 1));
// Drift: the nose swings in by itself (swing / hold radians), grip drops, steering widens or tightens the slide.
export const DR = { turn: 1.4, hold: 3, grip: 0.42, lat: 0.85, base: 0.6, swing: 0.5 };

// Sideways grip against slip (1 = about 17 m/s of slide for Kestrel): rises quickly, peaks near 2, then lets go by up
// to a quarter. So a ship breaks away gradually, slides, and is caught again, instead of hitting a flat limit.
const CURVE = 1.45, BITE = 0.86;
export const gripAt = (x) => Math.sin(CURVE * Math.atan(BITE * x));
const YAW = 17; // how fast the nose takes up a new turning speed (1/s, for mass 1): turning inertia

export const newShip = (kind = 0) => ({
  yr: 0, thr: 0, ax: 0, slide: 0, pit: 0, pitV: 0, rol: 0, rolV: 0, // turning speed, engine spool, felt thrust, how far past the grip peak, hull pitch and roll with their speeds
  kind, d: 0, x: 0, h: HOVER, psi: 0, vs: 0, vx: 0, vh: 0, steer: 0,
  sec: 0, gate: Infinity, hyp: 0, // sector, race distance of its light-speed gate, seconds of light speed left
  boost: 0, over: 0, shield: 0, spin: 0, dil: 0, inv: 0, got: 0, scr: 0, bumpT: 0, rollCd: 0, // timers (seconds)
  charge: 0, drift: 0, draft: 0, air: 0, fall: 0, warp: 0, wa: 0, wb: 0, roll: 0, dk: false,
  ult: 0, ug: 1, ul: 0, uk: 0, ua: 0, pw: 0, ram: 0, slamT: 0, burnT: 0, phase: 0, mach: 0, wT: WARP, // ultimate form: the meter (1 is full), how fast it fills (0: not for this ship), seconds left of the form, ships passed in it, and above 0 in an ultimate race (always in its form; counts up), seconds until its power is ready, seconds left of a ram
  ab: 0, tk: 0, tr: 0, wake: 0, hv: 0, hvV: 0, // air brake in use (-1 left to 1 right), seconds left of a roll in the air, rolls done in this jump, time spent in a wake, the hull's bounce on its field and its speed
  item: null, safe: 0, sling: 0, top: 1, lift: 1, ground: true, fly: false, falls: 0,
});
const TIMERS = ['boost', 'shield', 'spin', 'dil', 'inv', 'got', 'scr', 'bumpT', 'rollCd', 'pw', 'ram', 'slamT', 'burnT', 'phase', 'mach'];

const settle = (p) => { p.yr = p.ax = p.slide = p.pit = p.pitV = p.rol = p.rolV = p.ab = p.tk = p.tr = p.wake = p.hv = p.hvV = 0; };
// put a ship on the track (grid slots, respawns in tests): sets its sector bookkeeping
export function place(p, T, d, x = 0, sec = 0) { settle(p); p.d = d; p.x = x; p.sec = sec; p.gate = T.gateAfter(Math.max(d, T.S[sec]), sec); p.safe = d; p.h = HOVER; p.hyp = 0; p.warp = 0; p.fall = 0; return p; } // (a ship that is put somewhere is no longer in a wormhole or falling)

export const hazardOn = (z, t) => (z.per ? mod(t + z.ph, z.per) / z.per < z.duty : true);
export const hazardX = (z, t) => z.x + (z.amp ? z.amp * Math.sin(t * z.w + z.ph) : 0);
export const riftOpen = (q, t) => mod(t, 7) < 4.2;
const crossed = (a, b, s, L) => Math.floor((b - s) / L) > Math.floor((a - s) / L);
const near = (d, s, L) => mod(d - s + L / 2, L) - L / 2; // signed distance along the loop

// The ultimate form in use, if any; filling the meter; and letting go of it.
export const form = (p) => (p.ul > 0 ? FORMS[p.kind] : null);
export function gain(p, v, cb) { if (p.ul > 0 || p.ult >= 1 || !p.ug) return; p.ult = Math.min(1, p.ult + v * p.ug * (SHIPS[p.kind].fill || 1)); if (p.ult >= 1) cb?.('ready'); }
export function transform(p, cb) {
  if (p.ult < 1 || p.ul > 0 || p.warp > 0 || p.fall > 0 || p.hyp > 0) return false;
  p.ult = 0; p.uk = 0; p.pw = 1; p.ul = FORMS[p.kind].time; p.spin = 0; p.dil = 0; if (p.vs < 90) p.vs = Math.max(p.vs, 60); cb('ultra'); return true;
}
// The power of the form in use. What it does to other ships is worked out where they are flown (main.js sends word).
export const POW_UA = 11; // seconds between powers in an ultimate race
export function power(p, cb) {
  if (p.ul <= 0 || p.pw > 0 || p.warp > 0 || p.fall > 0 || p.hyp > 0 || p.spin > 0) return false; const F = FORMS[p.kind], fx = fxOf(p);
  if (fx === 'blink') { if (p.gate - p.d < 160) return false; enterWarp(p, 70, () => {}, 0.3); }
  if (fx === 'ram') p.ram = 1.5;
  if (fx === 'well' || fx === 'shock' || fx === 'dawn' || fx === 'beam') p.boost = Math.max(p.boost, 1); if (fx === 'steal') p.boost = Math.max(p.boost, 1.6); if (fx === 'rush') { p.boost = Math.max(p.boost, 2.5); p.over = 1; p.phase = 2.6; }
  if (fx === 'well' || fx === 'tide' || fx === 'still' || fx === 'beam') p.phase = 3; // it slips through the ships it has just slowed
  p.pw = p.ua ? POW_UA : F.cd; cb('power'); return true;
}
export function hit(p, cb) {
  { const U = form(p); if (U && (U.tank || U.ghost || (!p.ua && p.ul > U.time - 1.2))) { if (p.bumpT <= 0) { p.bumpT = 0.6; cb('block'); } return false; } }
  if (p.inv > 0 || p.warp > 0 || p.fall > 0 || p.hyp > 0) return false;
  if (p.shield > 0) { p.shield = 0; p.inv = 0.8; cb('block'); return false; }
  p.spin = 1.05; p.inv = 2.6; p.vs *= 0.42; p.vx *= 0.3; p.boost = 0; p.over = 0; p.drift = 0; p.charge = 0; gain(p, GAIN.hit, cb); cb('spin'); return true;
}
// A wormhole or rift carries the ship `len` metres on, but never through a light-speed gate.
export function enterWarp(p, len, cb, secs = WARP) {
  if (p.warp > 0 || p.fall > 0 || p.hyp > 0) return;
  const to = Math.min(p.d + len, p.gate - 10); if (to - p.d < 40) return;
  p.warp = p.wT = secs; p.wa = p.d; p.wb = to; p.drift = 0; p.charge = 0; cb('warpin');
}
// Changing places: a ship is carried to where the other one was, forwards or back, in the blink of an eye.
export function swapTo(p, T, d, x, cb) {
  if (p.warp > 0 || p.fall > 0 || p.hyp > 0) return false; if (!(Math.abs(d - p.d) < 420)) return false; // (further than its reach: not a real one)
  const to = Math.min(Number.isFinite(p.gate) ? Math.max(d, p.gate - T.loops[p.sec].L + 5) : d, p.gate - 10); // (a world on its own has no gate: Infinity)
  p.warp = p.wT = 0.38; p.wa = p.d; p.wb = to; p.inv = Math.max(p.inv, 1); p.drift = 0; p.charge = 0; cb('traded', x); return true;
}
function respawn(p, T, cb) {
  const lp = T.loops[p.sec]; let d = p.safe;
  const a = lp.gapLeft(T.local(p.safe + 6, p.sec));
  if (a) d = p.safe + 6 + a; else { const b = lp.gapLeft(T.local(p.d, p.sec)); if (b) d = Math.max(p.d + b, p.safe); }
  p.d = Math.min(d, p.gate - 6); p.x = 0; p.h = HOVER + 3; p.psi = 0; p.vs = 62; p.vx = 0; p.vh = 0; p.inv = 2; p.fall = 0; p.air = 0; p.drift = 0; p.charge = 0; p.safe = p.d; p.falls++; settle(p); cb('respawn');
}
// leaving light speed: the ship is now in the next sector, just past its gate
function arrive(p, T, cb) {
  p.hyp = 0; p.sec = (p.sec + 1) % T.n; const lp = T.loops[p.sec], w = lp.w[0] - 4;
  p.d = p.gate + 2; p.gate += lp.L; p.x = clamp(p.x, -w, w); p.h = HOVER; p.vh = 0; p.vx = 0; p.psi = 0; p.steer = 0; settle(p);
  p.vs = Math.max(p.vs, 100); p.boost = Math.max(p.boost, 0.7); p.inv = Math.max(p.inv, 1.2); p.safe = p.d; p.air = 0; cb('arrive', p.sec);
}

// The hull on its springs: pitch from thrust, braking and flight path, roll from cornering. Sprung, so it leans in,
// overshoots a touch and settles, and a knock rocks it. (Also used for ships flown by other players.)
export function attitude(p, dt) {
  const pt = p.ground || p.fly ? clamp(p.ax * 0.0011, -0.11, 0.13) : clamp(p.vh * 0.012, -0.35, 0.35), m = Math.sqrt(SHIPS[p.kind].mass);
  const rt = clamp(-p.steer * 0.4 - p.vx * 0.006 - p.yr * 0.09 - p.drift * 0.2 - (p.ab || 0) * 0.16, -0.95, 0.95), w = 10.5 / m;
  p.pitV += ((pt - p.pit) * w * w - p.pitV * 1.15 * w) * dt; p.pit = clamp(p.pit + p.pitV * dt, -0.5, 0.5);
  if (p.hv || p.hvV) { p.hvV -= (p.hv * w * w * 1.4 + p.hvV * 0.75 * w) * dt; p.hv = clamp(p.hv + p.hvV * dt, -0.62, 0.7); if (Math.abs(p.hv) + Math.abs(p.hvV) < 0.004) p.hv = p.hvV = 0; } // it sinks into its field and comes back up, twice or so: a heavy ship slower than a light one
  p.rolV += ((rt - p.rol) * w * w - p.rolV * 1.2 * w) * dt; p.rol = clamp(p.rol + p.rolV * dt, -1.2, 1.2);
}

const O = {};
export function step(p, inp, dt, T, t, cb) {
  const K = SHIPS[p.kind];
  for (const k of TIMERS) if (p[k] > 0) p[k] = Math.max(0, p[k] - dt);
  if (p.hyp > 0) { p.hyp -= dt; p.pit *= 0.97; p.rol *= 0.97; if (p.hyp <= 0) arrive(p, T, cb); return; } // in transit: nothing else happens
  if (p.ua) { const was = p.ua; p.ul = 1; p.ua += dt; if (p.uk && Math.floor(p.ua / 4) > Math.floor(was / 4)) p.uk--; } // an ultimate race: it never runs out
  else if (p.ul > 0) { p.ul = Math.max(0, p.ul - dt); if (!p.ul) cb('ultoff'); } else gain(p, GAIN.time * dt, cb);
  const U = form(p); if (U?.burn && !p.ua) p.boost = Math.max(p.boost, 0.15); if (p.ram > 0) p.boost = Math.max(p.boost, 0.12);
  if (p.dil > 0) dt *= 0.55;
  const lp = T.loops[p.sec], F = lp.phys, L = lp.L, d0 = p.d;
  if (p.warp > 0) {
    p.warp -= dt; p.d = lerp(p.wb, p.wa, clamp(p.warp / p.wT, 0, 1)); p.x *= 1 - dt * 3; p.psi *= 1 - dt * 5; p.h = HOVER + 1; p.vh = 0;
    if (p.warp <= 0) { p.warp = 0; p.d = Math.min(p.wb + lp.gapLeft(T.local(p.wb, p.sec)), p.gate - 4); p.vx = 0; if (p.wT > 1) { p.vs = Math.max(p.vs, 128); p.boost = Math.max(p.boost, 0.5); p.inv = 1; } p.safe = p.d; cb('warpout'); }
    return;
  }
  if (p.fall > 0) { p.fall -= dt; p.vh -= 40 * dt; p.h += p.vh * dt; p.d = Math.min(p.d + p.vs * 0.5 * dt, p.gate - 6); if (p.fall <= 0) respawn(p, T, cb); return; }

  const s0 = T.local(p.d, p.sec), o = lp.sample(s0, O), fly = (p.fly = o.fly === 1);
  const th = p.x * o.cs; // wall angle under the ship on a curled deck
  // Over the deck, unless it has dropped well below it (falling past the lip of a gap): then the deck cannot catch it.
  const onDeck = o.surf && Math.abs(p.x) < o.w + 0.4 && p.h > -1.5;
  if (onDeck && p.h < 0.3) { p.h = 0.3; if (p.vh < 0) p.vh = 0; } // clipped the deck from below: sit on it
  const z = p.h - HOVER;
  // Hover field, relative to the ship's weight: 1 at ride height, stiffer as it is squeezed, gone 1.2 m up.
  const lift = (p.lift = !onDeck ? 0 : z <= 0 ? Math.exp(-z / 0.35) : z < 1.2 ? (1 - z / 1.2) ** 2 : 0);
  const g = (p.ground = lift > 0.08);
  // Traction follows how hard the deck is pushing back: dips, banked bends and half-pipe walls grip, crests go light.
  const trac = fly ? 0.7 : g ? clamp(0.45 + 0.55 * lift, 0.45, 1.7) : 1;

  // ---- steering and drift
  const st = p.spin > 0 ? 0 : clamp(inp.steer, -1, 1); p.steer += (st - p.steer) * Math.min(1, dt * 14);
  let cs = Math.cos(p.psi), sn = Math.sin(p.psi), vF = p.vs * cs + p.vx * sn, vL = -p.vs * sn + p.vx * cs;
  if (fly) { // no deck to slide on: the drift key is a barrel-roll dodge
    p.drift = 0; p.charge = 0;
    if (inp.drift && !p.dk && p.rollCd <= 0 && p.spin <= 0) { const sd = Math.sign(st) || (p.x > 0 ? -1 : 1); p.vx += sd * 26; p.roll = 0.55 * sd; p.rollCd = 1.1; p.inv = Math.max(p.inv, 0.4); cb('roll', sd); }
  } else {
    if (inp.drift && !p.drift && g && Math.abs(st) > 0.25 && vF > 55 && p.spin <= 0) { p.drift = Math.sign(st); p.charge = 0; cb('drift', p.drift); }
    if (p.drift && (!inp.drift || vF < 42 || p.spin > 0)) {
      const tier = p.charge > 1.9 ? 3 : p.charge > 1.15 ? 2 : p.charge > 0.5 ? 1 : 0;
      if (tier && p.spin <= 0) { const neat = Math.abs(p.psi) < 0.11 && Math.abs(p.slide) < 0.2; addBoost(p, [0, 0.5, 0.9, 1.4][tier] * K.boost * (neat ? 1.3 : 1)); if (neat) { p.vs += 2.5; cb('neat', tier); } gain(p, GAIN.turbo[tier], cb); cb('turbo', tier); }
      p.drift = 0; p.charge = 0;
    }
    // A roll in the air. Finish it before you touch down and the landing pays; land half way round and it costs you.
    if (inp.drift && !p.dk && !g && p.air > 0.1 && p.tk <= 0 && p.tr < 3 && p.spin <= 0) { const sd = Math.sign(st) || (p.x > 0 ? -1 : 1); p.tk = 0.56; p.roll = 0.55 * sd; cb('roll', sd); }
    if (p.tk > 0) { p.tk -= dt; if (p.tk <= 0) { p.tk = 0; if (!g) { p.tr++; cb('trick', p.tr); } } }
    if (p.drift && g) p.charge = Math.min(2.4, p.charge + dt * (DR.base + Math.abs(vL) / 26));
  }
  p.dk = !!inp.drift; if (p.roll) p.roll = Math.abs(p.roll) <= dt ? 0 : p.roll - Math.sign(p.roll) * dt;
  // how fast the surface under the ship turns, and how far the ship is from the centre of the bend
  const xh = o.cs > 1e-6 ? Math.sin(th) / o.cs : p.x, sdot = p.vs / Math.max(0.55, 1 - xh * o.kh), om = (o.kh * Math.cos(th) + o.kv * Math.sin(th)) * sdot;
  // Air brakes: brake and steer together and only the brake on that side opens. It swings the nose round and slows the ship far less than both do.
  { const side = inp.brake && (g || fly) && Math.abs(st) > 0.3 && vF > 45 ? Math.sign(st) : 0; p.ab += (side - p.ab) * Math.min(1, dt * 11); if (Math.abs(p.ab) < 0.01) p.ab = 0; } const ab = Math.abs(p.ab);
  const load = g ? clamp(1 - p.ax * 0.0021, 0.92, 1.16) : 1; // weight on the nose: lift off or brake into a bend and it turns in harder
  const turn = turnRate(K, vF) * load * (g ? 1 : fly ? 0.9 : 0.6) * (p.drift ? DR.turn : 1) * (U ? U.turn : 1) * (1 + 0.36 * ab);
  const follow = fly ? 0.8 : ASSIST; // in free flight the nose follows the flight path more
  p.yr += (p.steer * turn + p.drift * DR.swing - p.psi * (Math.abs(st) < 0.1 ? 4 : p.drift ? DR.hold : HOLD) - p.yr) * Math.min(1, (dt * YAW) / Math.sqrt(K.mass));
  p.psi += (p.yr - om * (1 - follow)) * dt;
  const pm = p.drift ? 0.95 : 0.7; if (Math.abs(p.psi) > pm) { p.psi = clamp(p.psi, -pm, pm); if (p.yr * p.psi > 0) p.yr = 0; }

  // ---- engine
  if (p.over > 0) p.over = Math.max(0, p.over - dt * 0.5);
  const bo = p.boost > 0, top = K.top * F.top * p.top * (bo ? 1.34 + 0.1 * p.over : 1) * (1 + 0.09 * p.draft) * (U ? (p.ua ? U.all : U.top) * (1 + (U.feed || 0) * p.uk) : 1), A = K.acc * (bo ? 2.5 : 1) * (U ? U.acc : 1) * (g || fly ? 1 : 0.7);
  p.thr += ((inp.gas ? 1 : 0) - p.thr) * Math.min(1, dt * (inp.gas ? 9 : 7)); // the engine spools up and down
  let a = p.spin > 0 ? -vF * 0.5 : p.thr * A * (1 - (vF * vF) / (top * top)) - (1 - p.thr) * vF * 0.3;
  if (inp.brake && (g || fly) && vF > 0) a -= 75 - 57 * ab;
  p.ax += (clamp(a, -110, 110) - p.ax) * Math.min(1, dt * 12);
  // ---- grip: the ship's sideways speed is pulled back to its nose, up to what traction allows
  let gr = K.grip * F.grip * (p.drift ? DR.grip : 1) * (g || fly ? 1 : 0.12) * (fly ? 0.6 : 1), lat = K.lat * F.grip * (p.drift ? DR.lat : 1) * trac * (inp.brake && g ? 0.9 + 0.22 * ab : 1); // hard braking uses up some of the grip
  { const q = vF / 120; lat *= 0.94 + 0.085 * q * q; } // air over the hull presses it down: fast bends hold better, slow ones let the tail go
  if (U) { gr *= Math.sqrt(U.grip); lat *= U.grip; }
  for (const zn of lp.hazards) if (zn.t === 'ice' && g) { const q = near(s0, zn.s, L); if (q > 0 && q < zn.len && Math.abs(p.x - zn.x) < zn.hw) { gr *= 0.25; lat *= 0.4; } }
  const sl = (vL * gr) / lat; p.slide = g ? clamp(Math.abs(sl) - 1.8, 0, 2) : 0; // past the peak: sliding, and scrubbing speed off
  vL -= gripAt(sl) * lat * dt; if (!p.drift) a -= p.slide * 9; vF += a * dt;

  cs = Math.cos(p.psi); sn = Math.sin(p.psi); p.vs = vF * cs - vL * sn; p.vx = vF * sn + vL * cs;
  const vs = p.vs; p.vs += om * p.vx * dt - (fly ? 0 : F.G * o.ty * 0.5 * dt); p.vx -= om * vs * dt * (g ? 1 : fly ? 0.6 : 0.35);
  // Deck gravity across the surface: a banked bend leans you into the turn, a half-pipe pulls you back to its trough.
  const Gd = F.G + F.mag, tilt = o.bk - th;
  if (!fly) p.vx += Gd * Math.sin(tilt) * (g ? 1 : 0.3) * dt;
  // gravity wells: they drag you sideways, and pay you in speed for skimming them
  p.sling = 0;
  for (const q of lp.wells) {
    const k = Math.abs(near(s0, q.s, L)) / (q.len / 2); if (k >= 1) continue;
    const f = (1 - k * k) * (1 - k * k); p.vx += q.side * q.str * f * dt * 0.62;
    const c = clamp((q.side * p.x) / o.w, 0, 1); if (c > 0.15) { p.vs += 72 * c * f * dt; p.sling = c * f; gain(p, GAIN.sling * p.sling * dt, cb); }
  }
  if (F.pull) { const P = lp.P[o.i], R = lp.R[o.i], r = Math.hypot(P.x, P.y, P.z); p.vx += (-(P.x * R.x + P.y * R.y + P.z * R.z) / r) * F.pull * (g ? 1 : 0.5) * dt; }
  for (const zn of lp.hazards) {
    if (zn.t === 'wind') { const q = near(s0, zn.s, L); if (q > 0 && q < zn.len) p.vx += Math.sin(t * 0.9 + zn.ph) * zn.str * dt * (g ? 1 : 1.6); continue; }
    if (zn.t === 'ice') continue;
    if (Math.abs(near(s0, zn.s, L)) > zn.r + 1.5 || Math.abs(p.x - hazardX(zn, t)) > zn.r + 1.4 || !hazardOn(zn, t)) continue;
    if (zn.t === 'geyser') { if (p.h < 7 && p.vh < 5) { p.vh = Math.sqrt(2 * F.G * 9); p.h = Math.max(p.h, HOVER + 1.3); addBoost(p, 0.4); cb('geyser'); } }
    else if (zn.t === 'devil' || zn.t === 'spout') {
      if (p.inv <= 0 && p.h < 9) { p.vx += (p.x > hazardX(zn, t) ? 1 : -1) * 20; p.vs *= 0.86; p.psi += 0.35 * Math.sign(p.vx); p.inv = 0.7; if (zn.t === 'spout') { p.vh = Math.max(p.vh, 8); p.h = Math.max(p.h, HOVER + 1.3); } cb(zn.t); }
    } else if (zn.t === 'asteroid' ? Math.abs(p.h - FLY_H) < zn.r + 2 : p.h < 5) hit(p, cb); // rock, jet, bomb, asteroid
  }
  p.vs = clamp(p.vs, 0, 215);
  if (p.vs > MACH && p.vs - a * dt <= MACH + 0.01 && p.mach <= 0 && a > 0) { p.mach = 9; cb('mach'); } // through the wall
  p.d += (p.vs / Math.max(0.55, 1 - xh * o.kh)) * dt; p.x += p.vx * dt;

  // ---- edges
  if (fly) { // a corridor, not a wall: outside it you lose speed and are nudged back
    const ex = Math.abs(p.x) - FLY_W; if (ex > 0) { p.vx -= Math.sign(p.x) * ex * 2.4 * dt; p.vs *= 1 - Math.min(0.5, ex * 0.025) * dt; }
  } else {
    const lim = o.w - 2.1, side = Math.sign(p.x);
    if (Math.abs(p.x) > lim && (side > 0 ? o.rr : o.rl)) {
      const im = p.vx * side; p.x = side * lim; p.scr = 0.12;
      if (im > 0) { // glancing contact scrapes along the rail; only a square hit costs real speed
        p.vx = -im * 0.14 * side; if (!U?.tank) p.vs -= Math.min(p.vs * 0.2, im * 0.6); if (p.psi * side > 0) p.psi *= 0.55; p.yr -= side * Math.min(1.1, im * 0.035); p.rolV += side * Math.min(5, im * 0.16); // friction along the rail, and the nose is turned away from it
        if (im > 6) cb('wall', im);
      }
      if (!U?.tank) p.vs *= 1 - 0.1 * dt;
    }
  }

  // ---- height: a sprung hover field over the deck, ballistic above it, a soft flight line in free flight
  if (fly) {
    const fl = lp.flightAt(s0), ease = fl ? Math.min(1, fl[0] / 70, fl[1] / 70) : 1; // settle toward ride height near each end
    p.vh += ((lerp(HOVER + 0.5, FLY_H + 2.2 * Math.abs(p.steer), ease) - p.h) * 7 - p.vh * 4) * dt; p.h += p.vh * dt; p.air = 0;
  } else {
    const m = onDeck ? 1 - clamp((z - 0.4) / 1.2, 0, 1) : 0; // how strongly the deck's pull and its curvature still act up here
    const curv = sdot * sdot * (o.kv * Math.cos(th) - o.kh * Math.sin(th)); // the deck curving up into the ship (or away from it)
    const pull = (F.G * (!g && inp.brake ? 2.6 : 1) + F.mag * m) * Math.cos(tilt) + lerp(clamp(curv * 0.2, -F.G / 2, F.G / 2), curv, m);
    const soar = U?.glide && !g && Math.abs(p.x) < o.w + 7 && !inp.brake; // Archangel: half its weight in the air, and wings that catch it over a gap or past an edge
    p.vh += (Gd * lift - pull * (soar ? 0.5 : 1) - (lift > 0 ? 9 * p.vh : 0)) * dt; if (soar && p.h < HOVER + 1.6 && !onDeck) p.vh += ((HOVER + 1.8 - p.h) * 26 - p.vh * 7) * dt + F.G * 0.5 * dt; if (soar && Math.abs(p.x) > o.w) p.vx -= Math.sign(p.x) * 40 * dt; p.h += p.vh * dt;
    if (onDeck && p.h < 0.3) { if (p.vh < -7) { cb('bottom', -p.vh); p.hvV += p.vh * 0.12; p.pitV -= Math.min(3, -p.vh * 0.12); } p.h = 0.3; p.vh = Math.max(0, p.vh); }
    if (g) {
      if (p.air > 0.35) { cb('land', p.air); p.pitV -= clamp(-p.vh * 0.1, 0.4, 2.2); const off = Math.abs(p.psi); if (off < 0.15 && p.spin <= 0) { addBoost(p, 0.35); gain(p, GAIN.clean, cb); cb('clean'); } else if (off > 0.25) p.vs *= 1 - Math.min(0.1, (off - 0.25) * 0.3); p.hvV += clamp(p.vh, -26, -4) * 0.16;
        if (p.tk > 0) { p.vs *= 0.93; p.rolV += Math.sign(p.roll || 1) * 5; cb('sloppy'); } else if (p.tr) { addBoost(p, (0.25 + 0.4 * p.tr) * K.boost); p.vs += 2 * p.tr; gain(p, GAIN.clean * p.tr, cb); cb('stunt', p.tr); } } // nose straight on touchdown: a small kick. Crooked: it scrubs speed
      p.air = 0; p.safe = p.d; p.tr = 0; p.tk = 0;
    } else { p.air += dt; if (p.h < -3) { p.fall = 0.85; p.drift = 0; p.boost = 0; cb('fall'); return; } }
  }

  attitude(p, dt);

  // ---- things on the deck
  const s1 = s0 + (p.d - d0);
  for (const q of lp.jumps) if (crossed(s0, s1, q.s, L) && p.h < HOVER + 1.5) { p.vh = q.vh; p.h = HOVER + 1.3; cb('jump'); }
  if (p.h < HOVER + 2) for (const q of lp.pads) if (crossed(s0, s1, q.s, L) && Math.abs(p.x - q.x) < 5.5) { addBoost(p, 0.85 * K.boost); gain(p, GAIN.pad, cb); cb('pad'); }
  for (const q of lp.rings) if (crossed(s0, s1, q.s, L) && Math.hypot(p.x - q.x, p.h - FLY_H) < 9) { addBoost(p, 0.9 * K.boost); gain(p, GAIN.ring, cb); cb('ring', q.i); }
  if (!p.item && p.got <= 0) for (let r = 0; r < lp.items.length; r++) if (crossed(s0, s1, lp.items[r].s, L)) { const xs = lp.items[r].xs; for (let c = 0; c < xs.length; c++) if (Math.abs(p.x - xs[c]) < 2.8 && p.h < 5) { p.got = 0.5; cb('crate', r * 8 + c); break; } }
  for (const q of lp.rifts) if (crossed(s0, s1, q.s, L) && Math.abs(p.x - q.x) < 4.6 && p.h < 7 && riftOpen(q, t)) enterWarp(p, q.jump, cb);
  // ---- the light-speed gate at the end of the sector
  if (p.d >= p.gate) { p.d = p.gate; p.hyp = HYPER; p.drift = 0; p.charge = 0; p.spin = 0; cb('hyper', p.sec); }
}
// boosts stack: a second boost while one is burning lifts the top speed a little further for a moment
export function addBoost(p, s) { if (p.boost > 0.05) p.over = Math.min(1, p.over + 0.5); p.boost = Math.max(p.boost, s); }
export const boost = addBoost;

// Things other pilots put on the track, and the other ships. `mine` is the id of ship p. Objects carry the sector
// they are in (o.sec); ships only meet what is in their own sector, and nothing touches a ship at light speed.
export function interact(p, mine, objs, others, dt, T, cb) {
  p.draft = Math.max(0, p.draft - dt * 1.5); let towed = 0, beside = 0;
  if (p.hyp > 0) return;
  for (const o of objs) {
    if (o.dead || o.sec !== p.sec) continue; const q = o.d - p.d;
    if (o.k === 'worm' && Math.abs(q) < 3.5 && Math.abs(p.x - o.x) < 6 && p.h < 9) enterWarp(p, o.len, cb);
    if (o.k === 'hole' && o.owner !== mine && p.warp <= 0 && p.fall <= 0) {
      const r = Math.hypot(q, p.x - o.x); if (r < 55 && p.inv <= 0) { const f = 1 - r / 55; p.vx += Math.sign(o.x - p.x) * 70 * f * dt; if (q < 0) p.vs -= 60 * f * dt; if (r < 5) hit(p, cb); }
    }
    if (o.k === 'comet' && o.target === mine && Math.abs(q) < 5 && Math.abs(p.x - o.x) < 5) { o.dead = 1; hit(p, cb); }
    if (o.owner === mine || p.inv > 0) continue; // what follows are the powers of other ships' ultimate forms
    if (o.k === 'drone' && o.target === mine && Math.abs(q) < 5 && Math.abs(p.x - o.x) < 5) { o.dead = 1; if (guard(p, cb)) { p.dil = Math.max(p.dil, 1.6); cb('stung'); } }
    if (o.k === 'tide' && Math.abs(q) < 5 && p.h < 7 && !o.met[mine]) { o.met[mine] = 1; shove(p, o.d, p.x > 0 ? p.x - 4 : p.x + 4, cb, 1.6); }
    if (o.k === 'well' && q < -4 && q > -140 && p.vs > 70) p.vs -= 46 * (1 + q / 170) * (form(p)?.tank ? 0.5 : 1) * dt;
    if (o.k === 'fire' && p.h < 6 && p.shield <= 0 && !form(p)?.ghost && o.pts.some((f) => Math.abs(f.d - p.d) < 7 && Math.abs(f.x - p.x) < 3.4)) { p.vs -= p.vs * (form(p)?.tank ? 0.15 : 0.3) * dt; p.boost = Math.max(0, p.boost - dt * 2); if (p.burnT <= 0) { p.burnT = 0.7; cb('burnt'); } }
  }
  if (p.warp > 0 || p.fall > 0) return;
  const heavy = (q) => SHIPS[q.kind].mass * (form(q)?.mass || 1), ma = heavy(p), U = form(p);
  for (const e of others) {
    const b = e.p; if (b === p || b.sec !== p.sec || b.warp > 0 || b.fall > 0 || b.hyp > 0) continue; const dq = b.d - p.d, dx = b.x - p.x, dh = b.h - p.h;
    if (dq <= 0 && dq + (p.vs - b.vs) * dt > 0) { gain(p, GAIN.pass, cb); if (Math.abs(dx) < 5.6 && Math.abs(dh) < 3 && p.vs - b.vs > 5) { gain(p, GAIN.near, cb); p.vs += 1.5; cb('near', dx); } if (U?.feed && p.uk < (p.ua ? 3 : 6)) { p.uk++; p.ul = Math.min(U.time, p.ul + 1); cb('feed', p.uk); } } // past it, this very step
    if (dq > 6 && dq < 50 && Math.abs(dx) < 3.6 && Math.abs(dh) < 5 && p.vs > 60) { p.draft = Math.min(1, p.draft + dt * 3); gain(p, GAIN.draft * dt, cb); if (p.draft > 0.9) towed = 1; } else if (dq > 1 && dq < 34 && Math.abs(dx) >= 3.6 && Math.abs(dx) < 9) beside = 1;
    if (p.ram > 0 && p.slamT <= 0 && Math.abs(dq) < 10 && Math.abs(dx) < 6.5 && Math.abs(dh) < 4) { p.slamT = 0.35; cb('slam', e.id); }
    if (Math.abs(dq) < 7 && Math.abs(dx) > HULL_W && Math.abs(dx) < 8.5 && Math.abs(dh) < 2 && p.ground && p.vs > 70) p.vx += Math.sign(dx) * 7 * (1 - (Math.abs(dx) - HULL_W) / 4.3) * (1 - Math.abs(dq) / 7) * dt; // side by side the air between two hulls is thin, and draws them together
    if (Math.abs(dq) >= HULL_L || Math.abs(dx) >= HULL_W || Math.abs(dh) >= 3) continue;
    if (U?.ghost || form(b)?.ghost || p.phase > 0 || b.phase > 0) continue;
    if (b.shield > 0 && p.shield <= 0) { hit(p, cb); continue; }
    collide(p, b, ma, heavy(b), dq, dx, mine > e.id ? 1 : -1, e.own !== false, dt, cb);
  }
  // The slingshot: ride a wake long enough, then pull out beside the ship that made it, and what you saved up throws you past
  if (towed) p.wake = Math.min(1.4, p.wake + dt); else if (p.wake > 0) { if (beside && p.wake > 0.6 && p.spin <= 0) { const k = p.wake / 1.4; p.vs += 3 + 5 * k; addBoost(p, 0.3 + 0.55 * k); p.hvV -= 1.2; gain(p, GAIN.pass, cb); p.wake = 0; cb('slingshot', k); } else p.wake = Math.max(0, p.wake - dt * 0.9); }
}
const HULL_L = 5.8, HULL_W = 4.2; // two hulls touch within this distance, nose to tail and side to side
// Two hulls in contact: momentum passes between them along the side that touches, shared by weight, so a heavy ship
// shoves a light one, a hit from behind pushes the ship in front on, and a knock on the tail turns it round.
// `own`: ship b is flown on this machine too, so it gets its half here. A ship flown elsewhere works its own half out.
function collide(p, b, ma, mb, dq, dx, tie, own, dt, cb) {
  const sa = mb / (ma + mb), sb = own ? 1 - sa : 0, px = HULL_W - Math.abs(dx), pd = HULL_L - Math.abs(dq); let J = 0;
  if (px / HULL_W < pd / HULL_L) { // side by side
    const s = dx ? -Math.sign(dx) : tie, rel = (p.vx - b.vx) * s, out = px * Math.min(1, dt * 14); p.x += s * out * sa; b.x -= s * out * sb;
    J = Math.max(0, -1.4 * rel) + px * 34 * dt; p.vx += s * J * sa; b.vx -= s * J * sb;
    const tw = s * clamp(dq / HULL_L, -1, 1) * Math.min(16, J) * 0.09; p.yr += tw * sa; b.yr += tw * sb; // off-centre: it turns both hulls
    const f = (b.vs - p.vs) * Math.min(0.15, J * 0.012); p.vs += f * sa; b.vs -= f * sb; p.rolV += s * Math.min(3, J * 0.14); // paint on paint
  } else { // nose to tail
    const s = dq ? -Math.sign(dq) : tie, rel = (p.vs - b.vs) * s, out = pd * Math.min(1, dt * 10); p.d += s * out * sa; b.d -= s * out * sb;
    J = Math.max(0, -1.25 * rel); p.vs = Math.max(0, p.vs + s * J * sa); b.vs = Math.max(0, b.vs - s * J * sb); p.vx -= Math.sign(dx || tie) * 14 * dt; // and slide off it to one side
    p.pitV += s * Math.min(1.5, J * 0.05);
  }
  if (J > 1.5 && p.bumpT <= 0) { p.bumpT = 0.4; cb('bump', J); }
}
// a shield takes one power for you
const guard = (p, cb) => { if (p.shield > 0) { p.shield = 0; p.inv = 0.8; cb('block'); return false; } return true; };
// A shock wave, a tidal wave or a ram, felt by ship p: thrown away from (d, x) and slowed, less with distance.
export function shove(p, d, x, cb, S = 1) {
  const dq = p.d - d, dx = p.x - x, r = Math.hypot(dq * 0.6, dx); if (r > 30 || p.hyp > 0 || p.warp > 0 || p.fall > 0 || form(p)?.tank || !guard(p, cb)) return; const k = 1 - r / 36;
  p.vx += (Math.sign(dx) || 1) * 24 * k; p.vs *= 1 - 0.22 * k * S; p.yr += (Math.sign(dx) || 1) * 1.1 * k; p.rolV += (Math.sign(dx) || 1) * 5 * k; p.boost *= 0.4; p.drift = 0; p.charge = 0; cb('bump', 12 * k);
}
