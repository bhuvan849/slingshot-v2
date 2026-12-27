// The rival pilot: looks ahead along its own loop, picks a line, steers to it. Returns the same input object a
// human produces, so rivals obey exactly the same physics.
import { clamp, mod } from './util.js';
import { SHIPS, ASSIST, HOLD, hazardX, turnRate } from './physics.js';

const A = {}, B = {};
const near = (d, s, L) => mod(d - s + L / 2, L) - L / 2;

// lane: -1..1, the rival's preferred side of the deck. skill: about 0.9 (cadet) to 1 (ace).
export function drive(p, T, t, lane, skill = 1) {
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
  // hazards have the last word: step round whatever will be in the way when the ship gets there
  for (const z of lp.hazards) {
    if (z.t === 'ice' || z.t === 'wind' || z.t === 'geyser') continue; const q = near(z.s, s, L);
    if (q > 0 && q < 170) { const zx = hazardX(z, t + q / Math.max(40, p.vs)), room = z.r + 5; if (Math.abs(tx - zx) < room) {
      // pass on the side the ship is already on (so it never changes its mind half way), unless that side is against a rail
      let side = Math.abs(p.x - zx) > 2 ? Math.sign(p.x - zx) : tx >= zx ? 1 : -1;
      if (!(n.fly || a.fly) && Math.abs(zx + side * (room + 1.5)) > lim) side = -side;
      tx = zx + side * (room + 1.5);
    } }
  }
  if (!(n.fly || a.fly)) tx = clamp(tx, -lim, lim);
  const want = clamp(((tx - p.x) / look) * 1.5 - p.vx * 0.012, -0.5, 0.5), ff = (n.kh * p.vs * (1 - ASSIST) + want * HOLD) / turnRate(SHIPS[p.kind], p.vs);
  const v2 = Math.abs(a.kh) * p.vs * p.vs;
  return { steer: clamp((want - p.psi) * 3 + ff, -1, 1), gas: v2 < 150, brake: p.ground && v2 > 175, drift: false };
}
