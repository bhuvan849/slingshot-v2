// The rival pilot: looks ahead along its own loop, picks a line, steers to it. Returns the same input object a
// human produces, so rivals obey exactly the same physics.
import { clamp, mod } from './util.js';
import { FORMS, fxOf } from './forms.js';
import { SHIPS, ASSIST, HOLD, hazardX, turnRate } from './physics.js';

const A = {}, B = {}, D = {};
// The rivals. Each one always turns up with the same ship and the same way of flying:
//   drift  how keen it is to slide through bends for a boost (and how long it dares to hold the slide)
//   draft  how much it likes to sit in the wake of the ship in front before it pulls out to pass
//   push   whether it leans on whoever is beside it
export const RIVALS = [
  { name: 'Vesper', kind: 0, drift: 0.9, draft: 0.5, push: 0 }, { name: 'Okonkwo', kind: 6, drift: 0.35, draft: 0.4, push: 1 }, { name: 'Halley', kind: 3, drift: 0.7, draft: 1, push: 0 }, { name: 'Zubrin', kind: 1, drift: 0.2, draft: 0.8, push: 0.7 },
  { name: 'Lacaille', kind: 4, drift: 1, draft: 0.2, push: 0 }, { name: 'Tycho', kind: 5, drift: 0.8, draft: 0.9, push: 0.3 }, { name: 'Perseid', kind: 2, drift: 0.6, draft: 0.6, push: 0 }, { name: 'Quill', kind: 7, drift: 1, draft: 0.5, push: 0.4 },
];
const KEEN = [0.25, 0.75, 1]; // how much of that each level of skill dares to use: cadet, pilot, ace
const near = (d, s, L) => mod(d - s + L / 2, L) - L / 2;

// lane: -1..1, the rival's preferred side of the deck. skill: about 0.9 (cadet) to 1 (ace).
// who: one of RIVALS. k: the level of skill, 0 to 2. all: every ship in the race.
export function drive(p, T, t, lane, skill = 1, who = null, k = 1, all = null) {
  const lp = T.loops[p.sec], s = T.local(p.d, p.sec), L = lp.L;
  const look = clamp(p.vs * 0.5, 16, 70), a = lp.sample(s + look, A), n = lp.sample(s, B), lim = a.w - 4;
  // the racing line: inside of the bend, plus the rival's own lane
  let tx = clamp(a.kh * 2100, -0.5, 0.5) * a.w + lane * 0.26 * a.w;
  // on a half-pipe, ride a little up the outside wall instead: that is where the grip is
  const arc = a.cs * a.w; if (arc > 0.2) tx = tx * (1 - Math.min(1, arc)) - clamp(a.kh * 2600, -0.45, 0.45) * a.w * Math.min(1, arc) + lane * 2;
  if (n.fly || a.fly) { // free flight: aim for the next ring gate
    let best = 1e9, rx = lane * 5; for (const r of lp.rings) { const q = near(r.s, s, L); if (q > -4 && q < 260 && q < best) { best = q; rx = r.x + lane * 2.5; } }
    tx = rx;
  }
  for (const q of lp.wells) { const k = Math.abs(near(s + 40, q.s, L)); if (k < q.len * 0.6) tx = q.side * a.w * (0.12 + 0.2 * skill * Math.abs(lane)); }
  // the ships around: tuck in behind the one in front, then go round it on the side with more room; or lean on a neighbour
  let busy = false;
  if (who && all && p.inv <= 0) {
    let q = 1e9, f = null; for (const e of all) { const b = e.p; if (b === p || b.sec !== p.sec || b.warp > 0 || b.hyp > 0 || b.fall > 0) continue; const dq = b.d - p.d, dx = b.x - p.x; if (dq > 3 && dq < 62 && dq < q && Math.abs(dx) < 9) { q = dq; f = b; } if (who.push * KEEN[k] > 0.3 && Math.abs(dq) < 4.5 && Math.abs(dx) > 3.4 && Math.abs(dx) < 8 && p.boost <= 0) tx = clamp(b.x, -lim, lim); }
    if (f) { const pull = 11 + clamp(p.vs - f.vs, 0, 30) * 0.7; if (q < pull) { const side = f.x + 6 > lim ? -1 : f.x - 6 < -lim ? 1 : Math.abs(p.x - f.x) > 0.6 ? Math.sign(p.x - f.x) : f.x > 0 ? -1 : 1; tx = f.x + side * 6.4; busy = q < 9; } else if (Math.abs(a.kh) * p.vs * p.vs < 70) tx += (f.x - tx) * who.draft * KEEN[k] * 0.85; }
  }
  // hazards have the last word: step round whatever will be in the way when the ship gets there
  for (const z of lp.hazards) {
    if (z.t === 'ice' || z.t === 'wind' || z.t === 'geyser') continue; const q = near(z.s, s, L);
    if (q > 0 && q < 170) { const zx = hazardX(z, t + q / Math.max(40, p.vs)), room = z.r + 5; if (q < 110) busy = true; if (Math.abs(tx - zx) < room) {
      // pass on the side the ship is already on (so it never changes its mind half way), unless that side is against a rail
      let side = Math.abs(p.x - zx) > 2 ? Math.sign(p.x - zx) : tx >= zx ? 1 : -1;
      if (!(n.fly || a.fly) && Math.abs(zx + side * (room + 1.5)) > lim) side = -side;
      tx = zx + side * (room + 1.5);
    } }
  }
  if (!(n.fly || a.fly)) tx = clamp(tx, -lim, lim);
  const want = clamp(((tx - p.x) / look) * 1.5 - p.vx * 0.012, -0.5, 0.5), ff = (n.kh * p.vs * (1 - ASSIST) + want * HOLD) / turnRate(SHIPS[p.kind], p.vs);
  const v2 = Math.abs(a.kh) * p.vs * p.vs;
  const o = { steer: clamp((want - p.psi) * 3 + ff, -1, 1), gas: v2 < 150, brake: p.ground && v2 > 175, drift: false };
  // Slide through a real bend with room to spare, and let go once the boost is worth having. The bold hold on longer.
  const keen = who ? who.drift * KEEN[k] : 0;
  if (keen > 0.15 && !n.fly && !a.fly && p.ground && p.spin <= 0) {
    const c = lp.sample(s + p.vs * 0.25, D), kh = Math.abs(c.kh), hold = keen > 0.8 ? 1.95 : keen > 0.45 ? 1.2 : 0.55, in0 = p.drift ? 0.0022 : 0.0062 - keen * 0.0017;
    if (kh > in0 && Math.abs(p.x) < c.w - 5 && c.surf && !busy && p.charge < hold && c.cs * c.w < 0.25) { o.drift = true; if (!p.drift) o.steer = Math.sign(c.kh); }
  }
  // a roll off a jump, if it will be round in time: the good ones cannot resist
  if (who && k > 0 && !p.ground && !n.fly && !a.fly && p.air > 0.14 && p.tk <= 0 && p.tr < k && p.h > 3.4 && p.vh > (p.h > 7 ? -9 : -2)) o.drift = !p.dk;
  return o;
}
// When a rival lets its ultimate form out: once the meter is full and there is somewhere to use it. Rook waits for company, Manta for bends, the rest for a straight.
// ...and when to use the power of that form: when somebody is where it would tell
export function wield(p, T, all, k) {
  if (p.ul <= 0 || p.pw > 0 || p.spin > 0) return false; const near = (a, b) => all.some((e) => e.p !== p && !e.fin && e.p.sec === p.sec && e.p.d - p.d > a && e.p.d - p.d < b);
  switch (fxOf(p)) {
    case 'fire': return near(-70, -6); case 'ram': return near(-4, 40); case 'drones': case 'storm': return near(15, 260); case 'well': return near(8, 100); case 'tide': return near(10, 130); case 'still': return near(10, 200);
    case 'blink': return p.ground && p.gate - p.d > 260 && T.loops[p.sec].gapLeft(T.local(p.d + 110, p.sec)) === 0; case 'shock': return near(-22, 22); case 'dawn': return near(-60, 22);
    case 'steal': return near(6, 220); case 'beam': return near(8, 220); case 'swap': return near(18, 260); default: return p.ground; // rush: any time there is road
  }
}
export function unleash(p, T, all, k) {
  if (p.ult < 1 || p.spin > 0 || !p.ground) return false; const lp = T.loops[p.sec], s = T.local(p.d, p.sec), L = lp.L; let bend = 0; for (let q = 20; q <= 260; q += 40) bend = Math.max(bend, Math.abs(lp.sample(mod(s + q, L), A).kh)); const fx = FORMS[p.kind].fx;
  if (p.gate - p.d < 500) return false; if (fx === 'shock') return all.some((e) => e.p !== p && e.p.sec === p.sec && Math.abs(e.p.d - p.d) < 26); if (fx === 'tide' || fx === 'swap') return bend > 0.005; return bend < (k > 1 ? 0.0055 : 0.0075);
}
