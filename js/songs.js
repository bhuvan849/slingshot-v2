// The music, written for this game: one tune for each world. A song is a tempo, a key (note number of its lowest root),
// a scale, four chords (steps of the scale, two bars each), and patterns. `arp` and `hook` count steps of the scale up
// from the chord, so every phrase fits every chord. hook: [sixteenth in two bars, step, length in sixteenths].
export const SCALES = { minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], phrygian: [0, 1, 3, 5, 7, 8, 10], lydian: [0, 2, 4, 6, 7, 9, 11], major: [0, 2, 4, 5, 7, 9, 11], harmonic: [0, 2, 3, 5, 7, 8, 11] };
export const DRUMS = { // k kick, s snare or clap (o soft), h hi-hat
  four: { k: 'x...x...x...x...', s: '....x.......x...', h: '..x...x...x...x.' }, broken: { k: 'x.....x...x.....', s: '....x..o....x..o', h: 'x.x.x.x.x.x.x.x.' },
  gallop: { k: 'x..xx..xx..xx..x', s: '....x.......x...', h: 'x.ox.ox.ox.ox.ox' }, half: { k: 'x.........x.....', s: '........x.......', h: 'x.o.x.o.x.o.x.oo' }, rush: { k: 'x.........x..x..', s: '....x..o.o..x...', h: 'x.x.x.x.x.x.x.x.' }, tribal: { k: 'x..x..x...x..x..', s: '....x..o..o.x...', h: '..x...x...x...x.' },
};
export const BASS = { off: '..x...x...x...x.', drive: 'x.xxx.xxx.xxx.xo', long: 'x.......x.......', roll: 'xxoxxxoxxxoxxxox', step: 'x..x..x.x..x..5.', pump: 'x.x.x.x.x.x.x.5.' };
const _ = null;
export const SONGS = {
  titan: { bpm: 122, key: 33, sc: 'minor', ch: [0, 5, 2, 6], drum: 'four', bass: 'off', clap: 1, arp: [0, 2, 4, 7, 4, 2, 7, 4], hook: [[0, 4, 3], [3, 4, 3], [6, 7, 4], [12, 6, 4], [16, 4, 6], [22, 2, 2], [24, 3, 6]] },
  mercury: { bpm: 138, key: 35, sc: 'minor', ch: [0, 3, 5, 4], drum: 'four', bass: 'roll', arp: [0, 4, 7, 9, 7, 4], hook: [[0, 7, 2], [4, 7, 2], [8, 9, 4], [14, 8, 2], [16, 7, 4], [20, 4, 8]] },
  neptune: { bpm: 110, key: 31, sc: 'lydian', ch: [0, 1, 5, 4], drum: 'half', bass: 'step', voice: 'bell', arp: [0, _, 4, 7, _, 4, 8, _], hook: [[0, 4, 6], [8, 6, 6], [16, 7, 8], [26, 4, 4]] },
  pulsar: { bpm: 144, key: 33, sc: 'phrygian', ch: [0, 1, 0, 6], drum: 'four', bass: 'drive', arp: [0, 0, 7, 0, 0, 7, 0, 4], hook: [[0, 4, 1], [2, 4, 1], [4, 4, 1], [6, 5, 3], [10, 4, 4], [16, 2, 1], [18, 2, 1], [20, 2, 1], [22, 1, 3], [26, 0, 5]] },
  sun: { bpm: 140, key: 29, sc: 'harmonic', ch: [0, 3, 5, 4], drum: 'gallop', bass: 'roll', arp: [0, 4, 7, 4, 9, 7, 4, 2], hook: [[0, 7, 4], [4, 6, 2], [6, 7, 6], [14, 9, 2], [16, 8, 4], [20, 7, 4], [24, 4, 7]] },
  venus: { bpm: 120, key: 32, sc: 'phrygian', ch: [0, 1, 6, 0], drum: 'tribal', bass: 'pump', swing: 0.08, arp: [0, _, 1, 4, _, 4, 1, _], hook: [[0, 4, 4], [5, 5, 2], [8, 4, 3], [12, 3, 3], [16, 1, 6], [24, 3, 2], [26, 0, 5]] },
  earth: { bpm: 124, key: 36, sc: 'major', ch: [0, 4, 5, 3], drum: 'four', bass: 'off', clap: 1, arp: [0, 2, 4, 7, 4, 2, 4, 9], hook: [[0, 4, 3], [3, 5, 1], [4, 7, 6], [12, 5, 3], [16, 4, 4], [20, 2, 3], [24, 4, 7]] },
  jupiter: { bpm: 128, key: 26, sc: 'dorian', ch: [0, 6, 3, 4], drum: 'rush', bass: 'drive', arp: [0, 4, 7, 11, 7, 4, 9, 7], hook: [[0, 0, 5], [6, 2, 4], [10, 4, 6], [16, 7, 6], [23, 6, 3], [26, 4, 6]] },
  uranus: { bpm: 112, key: 35, sc: 'lydian', ch: [0, 1, 4, 5], drum: 'broken', bass: 'step', voice: 'bell', arp: [0, 7, 3, 8, 4, 9, 6, 11], hook: [[0, 10, 4], [4, 8, 4], [8, 6, 7], [16, 7, 4], [20, 4, 4], [24, 3, 7]] }, // it climbs in two hands at once
  pluto: { bpm: 96, key: 31, sc: 'minor', ch: [0, 5, 3, 6], drum: 'half', bass: 'long', voice: 'bell', arp: [0, _, 4, _, 7, _, 9, _, 7, _, 4, _, 2, _, 4, _], hook: [[0, 4, 9], [10, 7, 5], [16, 9, 9], [26, 8, 5]] },
  moon: { bpm: 104, key: 36, sc: 'major', ch: [0, 4, 5, 3], drum: 'half', bass: 'step', voice: 'bell', arp: [0, 4, 2, 7, 4, 9, 7, 4], hook: [[0, 4, 4], [4, 5, 4], [8, 7, 7], [16, 4, 4], [20, 2, 4], [24, 1, 7]] },
  mars: { bpm: 118, key: 34, sc: 'dorian', ch: [0, 3, 6, 0], drum: 'tribal', bass: 'pump', arp: [0, _, 4, 2, _, 4, 7, _], hook: [[0, 4, 3], [4, 6, 2], [6, 7, 5], [14, 6, 2], [16, 4, 3], [20, 3, 2], [22, 2, 3], [26, 0, 6]] },
  europa: { bpm: 100, key: 29, sc: 'minor', ch: [0, 2, 5, 3], drum: 'broken', bass: 'long', voice: 'bell', arp: [0, 4, 7, _, 9, 7, 4, _], hook: [[0, 7, 7], [8, 4, 6], [16, 6, 7], [24, 3, 7]] },
  rings: { bpm: 126, key: 38, sc: 'lydian', ch: [0, 5, 1, 4], drum: 'four', bass: 'off', clap: 1, voice: 'bell', arp: [0, 2, 4, 6, 7, 6, 4, 2], hook: [[0, 4, 6], [6, 7, 6], [12, 8, 4], [16, 9, 8], [26, 7, 5]] },
  janssen: { bpm: 132, key: 28, sc: 'harmonic', ch: [0, 5, 3, 4], drum: 'gallop', bass: 'drive', arp: [0, 2, 4, 2, 7, 4, 2, 4], hook: [[0, 0, 3], [3, 2, 3], [6, 4, 5], [12, 5, 3], [16, 4, 3], [19, 2, 3], [22, 1, 3], [26, 0, 6]] },
  horizon: { bpm: 92, key: 26, sc: 'phrygian', ch: [0, 5, 1, 0], drum: 'half', bass: 'step', arp: [0, _, _, 4, _, _, 7, _, _, 8, _, _, 7, _, 4, _], hook: [[0, 4, 10], [12, 5, 4], [16, 2, 10], [28, 1, 4]] },
  trappist: { bpm: 114, key: 36, sc: 'dorian', ch: [0, 6, 3, 0], drum: 'tribal', bass: 'step', swing: 0.14, arp: [0, 4, _, 7, 4, _, 2, 4], hook: [[0, 7, 2], [3, 6, 2], [6, 4, 4], [12, 2, 4], [18, 4, 2], [21, 6, 2], [24, 7, 6]] },
  hycean: { bpm: 116, key: 33, sc: 'major', ch: [0, 5, 3, 4], drum: 'broken', bass: 'pump', clap: 1, swing: 0.1, arp: [0, 2, 4, 7, 9, 7, 4, 2], hook: [[0, 4, 2], [3, 4, 2], [6, 5, 2], [8, 7, 6], [16, 9, 4], [20, 7, 4], [24, 4, 7]] },
  belt: { bpm: 130, key: 31, sc: 'dorian', ch: [0, 0, 3, 6], drum: 'broken', bass: 'drive', arp: [0, 7, 4, _, 2, 7, _, 4], hook: [[0, 0, 2], [2, 2, 2], [4, 4, 4], [10, 6, 2], [12, 4, 4], [20, 3, 2], [22, 4, 2], [24, 2, 6]] },
  nebula: { bpm: 108, key: 34, sc: 'lydian', ch: [0, 4, 1, 5], drum: 'rush', bass: 'long', voice: 'bell', arp: [0, 4, 8, 4, 7, 4, 11, 7], hook: [[0, 8, 8], [10, 7, 6], [16, 4, 8], [26, 6, 6]] },
};
