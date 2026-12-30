// The ultimate forms, one for each ship, in the order of SHIPS (physics.js). A meter fills with good flying; when it is
// full the ship opens up into its form for a few seconds. Only tables here: physics.js applies the rules, ships.js
// builds the shapes, fx and camera do the rest.
//   time  seconds it lasts        top, acc  how much faster it flies and pulls        turn, grip  how much better it holds a bend
//   all   its top speed in an ultimate race, where every ship keeps its form from start to finish
//   tank  nothing knocks it about: hits, rails and rivals cost it no speed            ghost  passes through rivals; comets miss
//   burn  one long boost          glide  floats over gaps and edges
//   fx  which power it is (physics.js and main.js go by this)
//   power, cd, does  what a second press does while the form is on, the seconds until it can be used again, and in words
//   feed  gains more for every ship it passes      c, c2  its two colours
export const FORMS = [
  { id: 'phoenix', fx: 'fire', name: 'Phoenix', time: 14, top: 1.18, all: 1.14, acc: 1.5, turn: 1.05, grip: 1.1, feed: 0.035, c: '#ff6a1f', c2: '#ffd23e', hint: 'Faster with every ship it passes', power: 'Firestorm', cd: 6.5, does: 'Leaves a burning trail that slows whoever flies through it' },
  { id: 'juggernaut', fx: 'ram', name: 'Juggernaut', time: 14, top: 1.18, all: 1.12, acc: 1.6, turn: 1.1, grip: 1.15, tank: 1, mass: 4, c: '#ff3b30', c2: '#ffb27a', hint: 'Nothing slows it: hits, rails or rivals', power: 'Battering ram', cd: 6.5, does: 'Charges ahead and throws aside every ship it touches' },
  { id: 'swarm', fx: 'drones', name: 'Swarm', time: 15, top: 1.17, all: 1.17, acc: 1.4, turn: 1.1, grip: 1.15, ghost: 1, c: '#7dff5a', c2: '#e8ff9a', hint: 'Splits into copies: comets miss, rivals pass through', power: 'Drones', cd: 6.5, does: 'Sends a drone after each of the three ships ahead to slow it' },
  { id: 'eclipse', fx: 'well', name: 'Eclipse', time: 9, top: 1, all: 1.17, acc: 1.1, turn: 1, grip: 1.12, burn: 1, c: '#ffb52e', c2: '#fff3c4', hint: 'One very long boost', power: 'Gravity well', cd: 5, does: 'Drags the ships ahead back towards it' },
  { id: 'leviathan', fx: 'tide', name: 'Leviathan', time: 15, top: 1.17, all: 1.19, acc: 1.4, turn: 1.15, grip: 2.1, c: '#22d3c5', c2: '#a6fff0', hint: 'Full grip: no bend can slow it', power: 'Tidal wave', cd: 6.5, does: 'A wave rolls up the road and throws ships aside. Jump it to escape' },
  { id: 'lance', fx: 'blink', name: 'Lance', time: 9, top: 1.3, all: 1.12, acc: 2, turn: 0.96, grip: 1.25, c: '#ff3fa0', c2: '#ffd0ea', hint: 'The highest speed in the game', power: 'Blink', cd: 5, does: 'Leaps 70 m ahead in an instant' },
  { id: 'citadel', fx: 'shock', name: 'Citadel', time: 14.4, top: 1.19, all: 1.155, acc: 1.4, turn: 1.1, grip: 1.12, tank: 1, mass: 3, c: '#5a8bff', c2: '#cfe0ff', hint: 'A flying fortress: hits bounce off it', power: 'Shock wave', cd: 6.5, does: 'Throws every ship nearby aside' },
  { id: 'archangel', fx: 'still', name: 'Archangel', time: 15, top: 1.18, all: 1.17, acc: 1.45, turn: 1.25, grip: 1.2, glide: 1, c: '#c9b8ff', c2: '#ffffff', hint: 'Glides over gaps and jumps', power: 'Stillness', cd: 6.5, does: 'Slows time for the ships just ahead' },
  { id: 'hoard', fx: 'steal', name: 'Hoard', time: 14, top: 1.17, all: 1.16, acc: 1.6, turn: 1.1, grip: 1.15, feed: 0.025, c: '#ff9d2e', c2: '#7dffda', hint: 'Faster with every ship it passes', power: 'Light fingers', cd: 6.5, does: 'Takes the boost of the three ships ahead and burns it itself' },
  { id: 'clipper', fx: 'rush', name: 'Clipper', time: 15, top: 1.17, all: 1.16, acc: 1.4, turn: 1.15, grip: 1.3, glide: 1, c: '#4fd8ff', c2: '#fff2c8', hint: 'Every sail set: glides over gaps and jumps', power: 'Full sail', cd: 6.5, does: 'Two seconds and a half at full speed, through anything in the way' },
  { id: 'binary', fx: 'swap', name: 'Binary', time: 14, top: 1.18, all: 1.16, acc: 1.45, turn: 1.1, grip: 1.45, c: '#b4ff4a', c2: '#4affd2', hint: 'Two of everything: grips where others slide', power: 'Trade places', cd: 7, does: 'Changes places with the ship in front, wherever it is' },
  { id: 'lighthouse', fx: 'beam', name: 'Lighthouse', time: 15, top: 1.17, all: 1.165, acc: 1.45, turn: 1.12, grip: 1.2, c: '#ffd76a', c2: '#ffffff', hint: 'Seen from three worlds away, and hard to look at', power: 'Dazzle', cd: 6.5, does: 'A beam up the road: every ship in it loses speed and half its meter' },
  { id: 'chorus', fx: 'mimic', name: 'Chorus', time: 14, top: 1.17, all: 1.17, acc: 1.45, turn: 1.15, grip: 1.12, ghost: 1, c: '#a050ff', c2: '#50ffe0', hint: 'Many voices: comets miss, rivals pass through', power: 'Mimic', cd: 6, does: 'Uses the power of the nearest ship against it' },
  { id: 'daybreak', fx: 'dawn', name: 'Daybreak', time: 16, top: 1.18, all: 1.17, acc: 1.5, turn: 1.15, grip: 1.25, c: '#ff7a9a', c2: '#ffe0a0', hint: 'The longest form of all', power: 'Sunrise', cd: 7, does: 'Throws ships nearby aside and leaves the road burning behind it' },
  { id: 'crown', fx: 'storm', name: 'Crown', time: 14, top: 1.19, all: 1.16, acc: 1.5, turn: 1.1, grip: 1.2, tank: 1, mass: 2, c: '#ffc93a', c2: '#fff6d8', hint: 'Nothing slows it: hits, rails or rivals', power: 'Long live the king', cd: 7.5, does: 'Sends five drones after the ships ahead' },
];
// Which power a ship is about to use. Echo has none of its own: it borrows from whoever is nearest (main.js sets p.mim).
export const fxOf = (p) => { const f = FORMS[p.kind].fx; return f === 'mimic' ? p.mim || 'shock' : f; };
// What fills the meter (1 is full). A clean, busy minute of racing fills it about once.
export const GAIN = { turbo: [0, 0.045, 0.07, 0.1], draft: 0.035, pass: 0.04, near: 0.02, sling: 0.05, clean: 0.03, ring: 0.03, pad: 0.012, hit: 0.06, time: 0.0035 };
