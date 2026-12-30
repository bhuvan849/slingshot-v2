// What a pilot can win: medals for fast laps, cups for a run of races, and the ships and paint those open.
// Only tables and sums; main.js keeps the state (on this device) and ui.js draws it.
import { COURSES, LOCATIONS } from './courses.js';
import { readStory, readPicks, MISSIONS, CHAPTERS } from './story.js';

// The lap an ace rival flies on each course, in seconds, worked out by the game's own simulation without items or rifts.
export const PAR = { inner: 115.9, home: 120.2, planets: 370.8, giants: 167.5, ice: 83.2, garden: 79.2, deep: 128.9, neon: 80.3, light: 84.2, tour: 811.8, sun: 35.6, mercury: 37.4, venus: 37.2, earth: 42.3, moon: 35.8, mars: 36, belt: 35.1, jupiter: 40.3, europa: 39.8, rings: 38.7, titan: 36.3, uranus: 35.6, neptune: 40.2, pluto: 34.5, trappist: 35.9, hycean: 38.7, janssen: 41.9, nebula: 37, pulsar: 42.7, horizon: 42.6 };
export const MEDALS = ['', 'Bronze', 'Silver', 'Gold'], MEDAL_C = ['', '#d58a4c', '#d9dfe8', '#ffc83c'];
export const target = (id, m) => Math.round(PAR[id] * [0, 1.15, 1.06, 1][m] * 1000); // milliseconds
export const medal = (id, ms) => (!ms || !PAR[id] ? 0 : ms <= target(id, 3) ? 3 : ms <= target(id, 2) ? 2 : ms <= target(id, 1) ? 1 : 0);
export const countMedals = (best) => COURSES.reduce((n, c) => n + (medal(c.id, best[c.id]) ? 1 : 0), 0);

// Six cups, each opened by a trophy (a place in the first three) in the one before. You meet the same five rivals all through a cup. ship: what the trophy wins.
export const CUPS = [
  { id: 'near', name: 'Home Cup', tracks: ['earth', 'moon', 'mars', 'belt'], k: 0, ship: 3 },
  { id: 'fire', name: 'Fire Cup', tracks: ['venus', 'mercury', 'janssen', 'sun'], k: 0, ship: 4 },
  { id: 'cold', name: 'Ice Cup', tracks: ['europa', 'hycean', 'titan', 'pluto'], k: 1, ship: 5 },
  { id: 'big', name: 'Giants Cup', tracks: ['jupiter', 'rings', 'uranus', 'neptune'], k: 1, ship: 6 },
  { id: 'far', name: 'Deep Space Cup', tracks: ['trappist', 'nebula', 'pulsar', 'horizon'], k: 2, ship: 7 },
  { id: 'last', name: 'Grand Final', tracks: ['home', 'giants', 'planets'], k: 2, ship: 14 },
];
// The ships that are won in the story, and the mission each is won in. They are nobody's prize in a cup.
export const TALES = { 8: 'zubrin', 9: 'okonkwo', 10: 'quill', 11: 'eater', 12: 'echo', 13: 'dawn' };
// how the hangar is laid out (ui.js)
export const HANGAR = [['start', 'Yours from the start', [0, 1, 2]], ['cup', 'Won in cups', [3, 4, 5, 6, 7, 14]], ['story', 'Won in the story', [8, 9, 10, 11, 12, 13]]];
export const cupOpen = (s, i) => i === 0 || inThree(s.cups[CUPS[i - 1].id]);
export const inThree = (p) => p >= 1 && p <= 3;
export const LEVEL = ['Cadet', 'Pilot', 'Ace'], placeName = (id) => COURSES.find((c) => c.id === id).name, course = (id) => COURSES.findIndex((c) => c.id === id);
export const worldOf = (id) => { const c = COURSES.find((q) => q.id === id); return c.kind === 'single' ? LOCATIONS[c.sectors[0]].place : `${c.sectors.length} worlds`; };

// Three ships are there from the start; the rest are won. Whatever a pilot was flying before cups existed stays theirs (keep).
export const shipOpen = (s, k) => k < 3 || (k in TALES && !!s.story[TALES[k]]) || s.keep.includes(k) || CUPS.some((c) => c.ship === k && inThree(s.cups[c.id]));
export const shipHow = (k) => { if (k in TALES) { const m = MISSIONS.find((q) => q.id === TALES[k]); return `Story, ${CHAPTERS[m.ch].name}: win “${m.name}”`; } const c = CUPS.find((q) => q.ship === k); return c ? `Finish the ${c.name} in the top three to win it` : ''; };
// Kestrel's ultimate form is there from the start. The others are won in the story (story.js); a cup won outright gives its ship's too.
export const formOpen = (s, k) => k === 0 || (k in TALES && shipOpen(s, k)) || s.forms.includes(k) || CUPS.some((c) => c.ship === k && s.cups[c.id] === 1);
export const formHow = (k) => { if (k in TALES) return 'Comes with the ship'; const c = CUPS.find((q) => q.ship === k); return k === 14 ? 'Come first in the Grand Final to win it' : `Win it in Story mode${c ? `, or win the ${c.name}` : ''}`; };
export const FINISH = [{ name: 'Gloss' }, { name: 'Matt', need: 3 }, { name: 'Chrome', need: 8 }, { name: 'Aurora', need: 16 }, { name: 'Gold', cup: 'last' }, { name: 'Hush', story: 'keeper' }];
export const finishOpen = (s, best, i) => { const f = FINISH[i]; return f.need ? countMedals(best) >= f.need : f.cup ? s.cups[f.cup] === 1 : f.story ? !!s.story[f.story] : true; };
export const finishHow = (i, best) => { const f = FINISH[i]; return f.need ? `${f.name} paint: win ${f.need} medals (you have ${countMedals(best)})` : f.cup ? 'Gold paint: win the Grand Final' : f.story ? 'Hush paint: face the Keeper, near the end of the story' : ''; };

// What is stored comes from outside the code (a player can edit it), so it is checked before use.
export function readCareer(q, kind) {
  const s = { cups: {}, keep: [], forms: [], story: {}, picks: {}, run: null }; if (!q || typeof q !== 'object') { s.keep = [kind]; return s; }
  for (const c of CUPS) { const p = q.cups?.[c.id] | 0; if (p >= 1 && p <= 8) s.cups[c.id] = p; }
  s.story = readStory(q.story); s.picks = readPicks(q.picks); s.forms = (Array.isArray(q.forms) ? q.forms : []).filter((k, i, a) => Number.isInteger(k) && k >= 0 && k < 15 && a.indexOf(k) === i);
  s.keep = (Array.isArray(q.keep) ? q.keep : []).filter((k) => Number.isInteger(k) && k >= 0 && k < 15); const c = CUPS.find((x) => x.id === q.run?.cup);
  if (c && Number.isInteger(q.run.i) && q.run.i >= 0 && q.run.i < c.tracks.length && q.run.pts && typeof q.run.pts === 'object') { s.run = { cup: c.id, i: q.run.i, pts: {} }; for (const k of ['me', 'b0', 'b1', 'b2', 'b3', 'b4']) s.run.pts[k] = Math.max(0, Math.min(200, q.run.pts[k] | 0)); }
  return s;
}
export const table = (pts) => Object.entries(pts).sort((a, b) => b[1] - a[1] || (a[0] === 'me' ? -1 : b[0] === 'me' ? 1 : 0)); // level on points: you go first
