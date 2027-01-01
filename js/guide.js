// The pilot's guide: every control, move, item and ultimate form, told for the device in hand. Words only; what it says
// about the rules is taken from physics.js and forms.js, so look there first when something changes.
import { SHIPS, ITEMS, POW_UA } from './physics.js';
import { FORMS } from './forms.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
// [Shift] in a text becomes a key
const say = (text) => text.split(/(\[[^\]]+\])/).filter(Boolean).map((t) => (t[0] === '[' ? el('kbd', { textContent: t.slice(1, -1) }) : t));

const DEVICES = [['l', 'Laptop'], ['p', 'Phone'], ['g', 'Gamepad']];
const PAGES = [['controls', 'Controls'], ['moves', 'Moves'], ['items', 'Items'], ['forms', 'Ultimates'], ['types', 'Races']];

const CONTROLS = {
  l: [['Steer', '[←] [→] or [A] [D]'], ['Thrust', '[↑] or [W]'], ['Brake', '[↓] or [S]'], ['Drift', 'Hold [Shift] or [X]'], ['Use an item', '[Space]'], ['Ultimate form', '[F] or [E]. Press again for its power'], ['Fire, in battles', 'Hold [J] or [Q], or [Space] when you carry no item'], ['Change the view', '[V]'], ['Look back', 'Hold [C]'], ['Look around', 'Drag on the picture with the mouse'], ['Race menu', '[Esc]'], ['Sound on or off', '[M]']],
  p: [['Steer', 'Put your left thumb on the lower left of the screen and slide it sideways'], ['Thrust', 'The ship does it by itself'], ['Brake', 'Hold [Brake]'], ['Drift', 'Hold [Drift]'], ['Use an item', 'Tap the round button above Drift. It shows what you carry'], ['Ultimate form', 'Tap the ring with your ship’s sign when it is full. Tap again for its power'], ['Fire, in battles', 'Your lamp fires by itself at what is ahead. Hold the lamp button to fire yourself'], ['Change the view', 'Tap the camera at the top'], ['Look around or back', 'Drag a finger on the upper part of the picture'], ['Race menu', 'Tap the pause button at the top']],
  g: [['Steer', 'Left stick, or left and right on the cross'], ['Thrust', '[A] or [RT]'], ['Brake', '[B] or [LT]'], ['Drift', 'Hold [RB]'], ['Use an item', '[X]'], ['Ultimate form', '[LB]. Press again for its power'], ['Fire, in battles', 'Hold [X] when you carry no item'], ['Change the view', '[View]'], ['Look back', 'Hold [Y]'], ['Look around', 'Right stick']],
};
const line = (d) => `<g fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">${d}</g>`;
const SHIP = (x, y, a = 0) => `<path transform="translate(${x} ${y}) rotate(${a})" d="M0-8 6 7 0 3.5-6 7z" fill="var(--accent)"/>`;
// name, what it gives, picture, how: the same for all, or for each device
const MOVES = [
  ['Rocket start', 'Leave the line already boosting.', line('<path d="M13 43h22M24 32v5M17 30v4M31 30v4"/>') + SHIP(24, 18),
    { l: 'Press [↑] when the 1 appears and keep it down until Go.', p: 'In the countdown the Drift button says [Rocket]. Press it when the 1 appears and keep it down until Go.', g: 'Press [A] or [RT] when the 1 appears and keep it down until Go.' }, 'Pressed too early, it does nothing.'],
  ['Drift boost', 'Three lights fill while you slide. Each one makes the boost longer: about half a second, one second, then one and a half.', line('<path d="M10 42C10 24 20 12 40 10"/><path d="M20 43c0-7 3-13 7-16" stroke-dasharray="1 7"/>') + SHIP(21, 21, 62),
    { l: 'Steer into a bend, hold [Shift], let go on the way out.', p: 'Steer into a bend, hold [Drift], let go on the way out.', g: 'Steer into a bend, hold [RB], let go on the way out.' }, 'Point straight down the road as you let go: the boost lasts a third longer.'],
  ['Air brake', 'A much tighter turn that costs little speed.', line('<path d="M12 42V26a14 14 0 0 1 14-14h12M31 5l8 7-8 7"/><path d="M26 34h9"/>') + SHIP(19, 27, 35),
    { l: 'Hold [↓] and steer at the same time.', p: 'Hold [Brake] and steer at the same time.', g: 'Hold [B] and steer at the same time.' }],
  ['Slipstream', 'The air behind a ship is thin: you fly up to 9% faster in it.', line('<path d="M17 40V26M31 40V26M24 30v3" stroke-dasharray="5 6"/>') + SHIP(24, 13) + SHIP(24, 39),
    'Tuck in straight behind a rival, closer than 50 metres.'],
  ['Slingshot', 'Throws you past the ship in front.', line('<path d="M14 40c0-10 2-12 10-15s10-7 10-15M28 13l6-6 6 6"/>') + SHIP(14, 14) + SHIP(14, 41),
    'Stay in the slipstream for about a second, then pull out beside the ship.'],
  ['Roll in the air', 'A bigger boost when you land. Up to three rolls in one jump, and each adds more.', line('<path d="M5 42c8-2 10-8 19-8s11 6 19 8"/><path d="M13 20a11 7 0 1 0 5-6M20 8l-4 6 6 4"/>') + SHIP(24, 20, 90),
    { l: 'After a jump, tap [Shift].', p: 'After a jump, tap [Drift].', g: 'After a jump, tap [RB].' }, 'Finish the roll before you touch down. Half way round, the landing costs speed.'],
  ['Clean landing', 'A small boost after every jump.', line('<path d="M5 41h38M10 16c8-4 17 0 22 11"/>') + SHIP(33, 31, 160),
    'Land with the nose pointing straight down the road.'],
  ['Dive', 'Brings you back to the road sooner after a jump.', line('<path d="M6 42h36M24 6v9M15 9v4M33 9v4"/>') + SHIP(24, 27, 180),
    { l: 'Hold [↓] in the air.', p: 'Hold [Brake] in the air.', g: 'Hold [B] in the air.' }],
  ['Barrel roll', 'In open space it jumps you sideways, and for a moment nothing can hit you.', line('<path d="M8 24h13M14 17l-7 7 7 7"/><path d="M33 9c7 4 9 9 9 15s-2 11-9 15" stroke-dasharray="4 6"/>') + SHIP(31, 24),
    { l: 'Steer to a side and press [Shift].', p: 'Steer to a side and press [Drift].', g: 'Steer to a side and press [RB].' }],
  ['Close pass', 'A kick of speed, and some of your ultimate ring.', line('<path d="M35 42V12M29 17l6-7 6 7"/>') + SHIP(15, 17) + SHIP(24, 33),
    'Overtake a ship almost touching it, clearly faster than it is.'],
  ['Shove', 'Heavy ships push light ones aside, and a tap on the tail turns a rival round.', line('<path d="M36 12l6 6M40 8v6M44 22h-6"/>') + SHIP(17, 32, 45) + SHIP(31, 21, 75),
    'Lean on a rival from the side, or touch its tail from behind.'],
  ['Stacked boosts', 'A higher top speed for a moment.', line('<path d="M12 41l12-11 12 11M12 29l12-11 12 11M12 17 24 6l12 11"/>'),
    'Get a second boost while the first still burns: a pad in the middle of a drift boost, for example.'],
];
const TRACK = [
  ['Boost pads', 'Bright arrows on the road. Fly over them.'], ['Rings', 'In open space. Fly through the middle for a boost.'], ['Violet rifts', 'Open about four seconds out of every seven, and skip part of the lap.'],
  ['Small moons', 'Skim the edge of the road on the moon’s side and its gravity speeds you up. That side has no rail.'], ['Banked bends and half-pipes', 'They grip. Carry your speed through them.'], ['Ice', 'Almost no grip. Steer before it, not on it.'],
];
const ITEM_MORE = { worm: 'The further back you are, the more often you find one.', burn: 'Save it for a straight.', comet: 'Nothing to send it after when you are first.', shield: 'Also stops a comet or a drone.' };
const TYPES = [
  ['Story', '43 missions from Earth to the edge of space and back. Beat a boss to win its ship’s ultimate form. Six missions win a ship you can get nowhere else.'],
  ['Cups', 'A run of races against the same five rivals. Finish in the top three to win a ship and open the next cup.'],
  ['Time trial', 'You against the clock, with no rivals and no items. On a single world your best lap flies beside you as a ghost.'],
  ['Ultimate race', 'Every ship keeps its ultimate form from start to finish, even one you have not won yet.'],
  ['Battle race', 'Every ship has a lamp that shoots and six points of armour. Lose them all and you spin. Fire without a pause and the lamp gets too hot and stops for a while.'],
  ['Medals', 'Every track has a bronze, a silver and a gold lap time. Medals earn new paint. Laps in ultimate and battle races do not count.'],
  ['Routes', 'Several worlds in one race. Each lap ends at a gate that takes you to the next world at light speed.'],
];
const OPEN = { l: 'Press [F] or [E]', p: 'Tap the ring', g: 'Press [LB]' };

let dev = null, page = 'controls';
const card = (pic, name, ...rest) => { const li = el('li'); if (pic) li.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true">${pic}</svg>`; li.append(el('div', {}, el('b', { textContent: name }), ...rest)); return li; };
const p = (...kids) => el('p', {}, ...kids), list = (cls, rows) => el('ul', { className: cls }, ...rows), secs = (n) => `${n} seconds`;

const DRAW = {
  controls: () => { const t = el('dl'); for (const [k, v] of CONTROLS[dev]) t.append(el('div', {}, el('dt', { textContent: k }), el('dd', {}, ...say(v)))); return [t]; },
  moves: () => [list('cards', MOVES.map(([n, gives, pic, how, tip]) => card(pic, n, p(...say(how[dev] || how)), el('small', { textContent: gives + (tip ? ` ${tip}` : '') }))))],
  items: (G, art) => [p('Fly through a crystal to get an item. You carry one at a time. ', ...say({ l: 'Use it with [Space].', p: 'Tap the round button above Drift to use it.', g: 'Use it with [X].' }[dev])),
    list('cards', Object.entries(ITEMS).map(([k, v]) => card(art.ICON[k], v.name, p(`${v.hint}.`), el('small', { textContent: ITEM_MORE[k] || '' })))), el('h3', { textContent: 'On the track' }), list('cards plain', TRACK.map(([n, t]) => card('', n, p(t))))],
  forms: (G, art) => {
    const mine = G.me.kind, order = [mine, ...FORMS.map((_, i) => i).filter((i) => i !== mine)];
    return [el('ol', { className: 'steps' }, el('li', {}, 'Fill the ring. Drift boosts, slipstream, passing, rings, rolls and clean landings all fill it.'), el('li', {}, ...say(`${OPEN[dev]} when it is full. Your ship opens into its ultimate form.`)), el('li', {}, ...say(`${OPEN[dev]} again for its power. It comes back after a few seconds.`))),
      list('cards', order.map((i) => { const F = FORMS[i], li = card('', `${SHIPS[i].name}: ${F.name}`, p(`${F.hint}.`), p(el('strong', { textContent: `${F.power}:` }), ` ${F.does[0].toLowerCase()}${F.does.slice(1)}.`), el('small', { textContent: `Lasts ${secs(F.time === 14.4 ? 14 : F.time)}, power every ${secs(F.cd)}${i === mine ? '. Your ship' : ''}` })); li.insertAdjacentHTML('afterbegin', art.formIcon(i)); li.firstChild.style.color = F.c; if (i === mine) li.className = 'mine'; return li; })),
      el('h3', { textContent: 'When a rival uses one' }), p('Jump over a tidal wave. Steer round a trail of fire. A Magnetosphere stops a drone. Roll in open space to slip through a hit.'), p(`In an ultimate race the form never ends, and powers come back every ${secs(POW_UA)}. Time trials are flown without forms, and a lap flown partly in one wins no medal.`)];
  },
  types: () => [p('Choose one under Rules. Story and cups are under Story.'), list('cards plain', TYPES.map(([n, t]) => card('', n, p(t))))],
};
const seg = (box, list_, on, pick) => { box.replaceChildren(...list_.map(([k, n]) => { const b = el('button', { type: 'button', textContent: n, onclick: () => pick(k) }); b.setAttribute('aria-pressed', String(k === on)); return b; })); };
export function drawGuide(G, art) {
  dev ||= matchMedia('(pointer:coarse)').matches ? 'p' : [...(navigator.getGamepads?.() || [])].some(Boolean) ? 'g' : 'l';
  const again = (box) => { drawGuide(G, art); $('help').firstElementChild.scrollTop = 0; [...box.children].find((b) => b.getAttribute('aria-pressed') === 'true')?.focus({ preventScroll: true }); };
  seg($('gDev'), DEVICES, dev, (k) => { dev = k; again($('gDev')); }); seg($('gTabs'), PAGES, page, (k) => { page = k; again($('gTabs')); });
  $('gDev').hidden = page === 'types'; $('gBody').replaceChildren(...DRAW[page](G, art));
}
