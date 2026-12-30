// The ultimate forms, one for each ship, in the order of SHIPS (physics.js). A meter fills with good flying; when it is
// full the ship opens up into its form for a few seconds. Only tables here: physics.js applies the rules, ships.js
// builds the shapes, fx and camera do the rest.
//   time  seconds it lasts        top, acc  how much faster it flies and pulls        turn, grip  how much better it holds a bend
//   all   its top speed in an ultimate race, where every ship keeps its form from start to finish
//   tank  nothing knocks it about: hits, rails and rivals cost it no speed            ghost  passes through rivals; comets miss
//   burn  one long boost          glide  floats over gaps and edges
//   power, cd, does  what a second press does while the form is on, the seconds until it can be used again, and in words
//   feed  gains more for every ship it passes      c, c2  its two colours
export const FORMS = [
  { id: 'phoenix', name: 'Phoenix', time: 14, top: 1.18, all: 1.14, acc: 1.5, turn: 1.05, grip: 1.1, feed: 0.035, c: '#ff6a1f', c2: '#ffd23e', hint: 'Faster with every ship it passes', power: 'Firestorm', cd: 6.5, does: 'Leaves a burning trail that slows whoever flies through it' },
  { id: 'juggernaut', name: 'Juggernaut', time: 14, top: 1.18, all: 1.12, acc: 1.6, turn: 1.1, grip: 1.15, tank: 1, mass: 4, c: '#ff3b30', c2: '#ffb27a', hint: 'Nothing slows it: hits, rails or rivals', power: 'Battering ram', cd: 6.5, does: 'Charges ahead and throws aside every ship it touches' },
  { id: 'swarm', name: 'Swarm', time: 15, top: 1.17, all: 1.17, acc: 1.4, turn: 1.1, grip: 1.15, ghost: 1, c: '#7dff5a', c2: '#e8ff9a', hint: 'Splits into copies: comets miss, rivals pass through', power: 'Drones', cd: 6.5, does: 'Sends a drone after each of the three ships ahead to slow it' },
  { id: 'eclipse', name: 'Eclipse', time: 9, top: 1, all: 1.17, acc: 1.1, turn: 1, grip: 1.12, burn: 1, c: '#ffb52e', c2: '#fff3c4', hint: 'One very long boost', power: 'Gravity well', cd: 5, does: 'Drags the ships ahead back towards it' },
  { id: 'leviathan', name: 'Leviathan', time: 15, top: 1.17, all: 1.19, acc: 1.4, turn: 1.15, grip: 2.1, c: '#22d3c5', c2: '#a6fff0', hint: 'Full grip: no bend can slow it', power: 'Tidal wave', cd: 6.5, does: 'A wave rolls up the road and throws ships aside. Jump it to escape' },
  { id: 'lance', name: 'Lance', time: 9, top: 1.3, all: 1.12, acc: 2, turn: 0.96, grip: 1.25, c: '#ff3fa0', c2: '#ffd0ea', hint: 'The highest speed in the game', power: 'Blink', cd: 5, does: 'Leaps 70 m ahead in an instant' },
  { id: 'citadel', name: 'Citadel', time: 14.4, top: 1.19, all: 1.155, acc: 1.4, turn: 1.1, grip: 1.12, tank: 1, mass: 3, c: '#5a8bff', c2: '#cfe0ff', hint: 'A flying fortress: hits bounce off it', power: 'Shock wave', cd: 6.5, does: 'Throws every ship nearby aside' },
  { id: 'archangel', name: 'Archangel', time: 15, top: 1.18, all: 1.17, acc: 1.45, turn: 1.25, grip: 1.2, glide: 1, c: '#c9b8ff', c2: '#ffffff', hint: 'Glides over gaps and jumps', power: 'Stillness', cd: 6.5, does: 'Slows time for the ships just ahead' },
];
// What fills the meter (1 is full). A clean, busy minute of racing fills it about once.
export const GAIN = { turbo: [0, 0.045, 0.07, 0.1], draft: 0.035, pass: 0.04, near: 0.02, sling: 0.05, clean: 0.03, ring: 0.03, pad: 0.012, hit: 0.06, time: 0.0035 };
