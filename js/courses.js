// Gameplay data only: the fourteen locations (each with one closed circuit) and the courses that string them together.
// Colours and scenery live with the rendering code in world/loc/<id>.js.
//
// A circuit is a closed line of control points [x, y, z, halfWidth?] in metres (y is up), driven from the first
// point toward the second. Features are placed by fraction of the lap, u from 0 to 1:
//   jumps    { u, gap, air }      a ramp at u, then `gap` metres of no deck; `air` is seconds of flight
//   flights  { u, len, rings }    free flight: `len` metres with no deck and no gravity; rings = lateral offsets of ring gates
//   pipes    { a, b, arc }        half-pipe from a to b; `arc` is the wall angle at the deck edge, in radians
//   rolls    { a, b, turns }      corkscrew
//   wells    { u, len, str }      gravity well on the inside of the bend at u (that side has no rail)
//   pads     [u, x]               boost pad at lateral offset x
//   items    u                    a row of item crystals
//   rifts    { u, x, jump }       a timed shortcut portal that skips `jump` metres
//   hazards  { t, u, x, ... }     t: rock | devil | geyser | ice | wind | spout | bomb | jet | asteroid
//   arches   u                    trackside gantries (landmarks only)
//   zones    { a, b, tag }        scenery hints for the artists; no effect on driving
const polar = (deg, r, y, w) => { const a = (deg * Math.PI) / 180; return [Math.sin(a) * r, y, Math.cos(a) * r, w]; };
// the first six circuits were drawn at version 1's smaller scale: grow them
const big = (pts, k = 1.45, ky = 1.3) => pts.map((p) => (Array.isArray(p) ? [p[0] * k, p[1] * ky, p[2] * k, p[3]] : { loop: p.loop * 1.4, at: [p.at[0] * k, p.at[1] * ky, p.at[2] * k], dir: p.dir, shift: p.shift * k }));

export const LOCATIONS = {
  moon: {
    id: 'moon', name: 'Tranquility Leap', place: 'The Moon', gravity: '0.17 g', air: 'Vacuum', twist: 'Huge jumps, meteor rocks', space: false,
    phys: { G: 7, mag: 13, air: 0, grip: 1, top: 1.03 }, music: 0,
    circuit: {
      width: 18,
      points: big([[0, 20, 150], [0, 20, -150], [40, 24, -430], [200, 40, -640], [430, 34, -650], [570, 22, -480], [500, 34, -250], [570, 60, -40], [760, 50, 80], [790, 30, 320], [580, 20, 470], [290, 26, 450], [70, 21, 400]]),
      jumps: [{ u: 0.1, gap: 170, air: 3.3 }, { u: 0.6, gap: 150, air: 3 }],
      flights: [], pipes: [], rolls: [],
      wells: [{ u: 0.31, len: 260, str: 36 }, { u: 0.8, len: 260, str: 36 }],
      pads: [[0.045, 0], [0.42, -7], [0.52, 6], [0.9, 0]], items: [0.06, 0.26, 0.5, 0.74],
      rifts: [{ u: 0.4, x: 12.5, jump: 420 }], arches: [0.21, 0.46, 0.94],
      hazards: [{ t: 'rock', u: 0.24, x: 4.5, r: 3.4 }, { t: 'rock', u: 0.45, x: 0, amp: 10, w: 0.9, r: 3.6 }, { t: 'rock', u: 0.7, x: -6, r: 3.4 }, { t: 'rock', u: 0.725, x: 7, r: 3.4 }],
      zones: [{ a: 0.95, b: 1, tag: 'base' }, { a: 0, b: 0.08, tag: 'base' }, { a: 0.09, b: 0.18, tag: 'crater' }, { a: 0.25, b: 0.4, tag: 'ridge' }, { a: 0.42, b: 0.58, tag: 'domes' }, { a: 0.59, b: 0.7, tag: 'crater' }, { a: 0.72, b: 0.92, tag: 'plain' }],
    },
  },
  mars: {
    id: 'mars', name: 'Olympus Descent', place: 'Mars', gravity: '0.38 g', air: 'Thin air', twist: 'Canyon half-pipe, dust devils, a corkscrew', space: false,
    phys: { G: 14, mag: 16, air: 0.35, grip: 0.96, top: 1 }, music: 1,
    circuit: {
      width: 17.5,
      points: big([[0, 122, 210], [0, 118, -100], [-60, 92, -370], [-250, 62, -540], [-480, 38, -450], [-560, 26, -200], [-730, 20, 10], [-700, 18, 270], [-540, 20, 440], [-370, 30, 400], [-250, 58, 510], [-90, 94, 590], [35, 116, 460]]),
      jumps: [{ u: 0.16, gap: 125, air: 2.3 }],
      flights: [], pipes: [{ a: 0.54, b: 0.7, arc: 0.95 }], rolls: [{ a: 0.4, b: 0.5, turns: 1 }],
      wells: [{ u: 0.34, len: 250, str: 40 }],
      pads: [[0.05, 0], [0.27, 7], [0.52, 0], [0.62, -6], [0.8, 0]], items: [0.08, 0.3, 0.515, 0.74],
      rifts: [{ u: 0.72, x: -12, jump: 400 }], arches: [0.24, 0.53, 0.71, 0.88],
      hazards: [{ t: 'devil', u: 0.12, x: 0, amp: 11, w: 0.8, r: 4.6 }, { t: 'devil', u: 0.29, x: 0, amp: 11, w: 1.1, ph: 2, r: 4.6 }, { t: 'devil', u: 0.78, x: 0, amp: 11, w: 0.9, ph: 1, r: 4.6 }, { t: 'wind', u: 0.82, len: 340, str: 26 }],
      zones: [{ a: 0.93, b: 1, tag: 'summit' }, { a: 0, b: 0.06, tag: 'summit' }, { a: 0.07, b: 0.3, tag: 'descent' }, { a: 0.3, b: 0.52, tag: 'mesas' }, { a: 0.54, b: 0.7, tag: 'canyon' }, { a: 0.7, b: 0.93, tag: 'climb' }],
    },
  },
  europa: {
    id: 'europa', name: 'Cryo Rift', place: 'Europa', gravity: '0.13 g', air: 'Vacuum', twist: 'Sheet ice, geysers, a full loop', space: false,
    phys: { G: 6.5, mag: 18, air: 0, grip: 0.8, top: 1 }, music: 2,
    circuit: {
      width: 17.5,
      points: big([[0, 20, 220], [0, 20, 0], { loop: 50, at: [0, 20, -130], dir: [0, -1], shift: 40 }, [46, 20, -330], [130, 26, -560], [340, 40, -650], [530, 32, -520], [500, 22, -290], [580, 26, -90], [760, 36, 40], [770, 28, 280], [580, 18, 390], [390, 24, 300], [220, 24, 400], [70, 21, 440]]),
      jumps: [{ u: 0.52, gap: 125, air: 2.8 }],
      flights: [], pipes: [], rolls: [],
      wells: [{ u: 0.36, len: 250, str: 34 }, { u: 0.68, len: 260, str: 34 }],
      pads: [[0.04, 0], [0.24, 0], [0.48, 6], [0.94, 0]], items: [0.055, 0.27, 0.46, 0.76],
      rifts: [{ u: 0.31, x: -12, jump: 420 }], arches: [0.29, 0.44, 0.63, 0.9],
      hazards: [{ t: 'ice', u: 0.335, len: 100, x: 0, hw: 10 }, { t: 'ice', u: 0.6, len: 110, x: 3, hw: 10 }, { t: 'ice', u: 0.83, len: 100, x: -3, hw: 10 }, { t: 'geyser', u: 0.29, x: 6, r: 4.4, per: 3, duty: 0.45 }, { t: 'geyser', u: 0.575, x: -6, r: 4.4, per: 3.4, duty: 0.45, ph: 1 }, { t: 'geyser', u: 0.79, x: 0, r: 4.4, per: 2.8, duty: 0.45, ph: 2 }],
      zones: [{ a: 0.94, b: 1, tag: 'station' }, { a: 0, b: 0.05, tag: 'station' }, { a: 0.05, b: 0.2, tag: 'loop' }, { a: 0.2, b: 0.45, tag: 'spires' }, { a: 0.45, b: 0.6, tag: 'rift' }, { a: 0.6, b: 0.94, tag: 'plain' }],
    },
  },
  rings: {
    id: 'rings', name: 'Cassini Division', place: 'Rings of Saturn', gravity: 'Deck gravity', air: 'Vacuum', twist: 'Double corkscrew, tumbling ice, a dive through the gap', space: true,
    phys: { G: 11, mag: 20, air: 0, grip: 1, top: 1.04 }, music: 3,
    circuit: {
      width: 18,
      points: big([[0, 0, 330], [0, 0, 0], [0, 12, -330], [-120, 60, -590], [-380, 92, -690], [-640, 60, -540], [-720, 0, -240], [-610, -36, 30], [-670, -26, 300], [-520, 4, 560], [-240, 22, 650], [-50, 6, 560]]),
      jumps: [],
      flights: [{ u: 0.4, len: 620, rings: [-8, 9, -5] }], pipes: [], rolls: [{ a: 0.06, b: 0.19, turns: 2 }],
      wells: [{ u: 0.26, len: 270, str: 38 }, { u: 0.66, len: 260, str: 38 }, { u: 0.82, len: 260, str: 38 }],
      pads: [[0.03, 0], [0.2, -6], [0.36, 6], [0.72, 0], [0.92, 0]], items: [0.045, 0.22, 0.56, 0.76],
      rifts: [{ u: 0.58, x: 12.5, jump: 440 }], arches: [0.34, 0.6, 0.88],
      hazards: [{ t: 'rock', u: 0.33, x: 0, amp: 13, w: 0.7, r: 4 }, { t: 'rock', u: 0.375, x: 0, amp: 13, w: 0.8, ph: 2, r: 4 }, { t: 'asteroid', u: 0.44, x: 6, amp: 10, w: 0.35, r: 5 }, { t: 'asteroid', u: 0.48, x: -8, amp: 9, w: 0.3, ph: 2, r: 5 }, { t: 'rock', u: 0.73, x: 0, amp: 13, w: 0.9, ph: 1, r: 4 }],
      zones: [{ a: 0.95, b: 1, tag: 'station' }, { a: 0, b: 0.05, tag: 'station' }, { a: 0.06, b: 0.19, tag: 'corkscrew' }, { a: 0.2, b: 0.38, tag: 'ringplane' }, { a: 0.4, b: 0.52, tag: 'gap' }, { a: 0.54, b: 0.95, tag: 'ringplane' }],
    },
  },
  janssen: {
    id: 'janssen', name: 'Janssen Forge', place: '55 Cancri e', gravity: '2.2 g', air: 'Dense', twist: 'Crushing gravity, lava bombs, an obsidian half-pipe', space: false,
    phys: { G: 30, mag: 22, air: 1, grip: 1.12, top: 0.97 }, music: 4,
    circuit: {
      width: 17,
      points: big([[0, 30, 180], [0, 30, -110], [80, 36, -340], [280, 50, -420], [420, 60, -270], [360, 48, -60], [440, 38, 130], [630, 42, 90], [740, 58, -110], [920, 50, -90], [980, 34, 140], [840, 24, 340], [600, 20, 420], [390, 22, 350], [210, 26, 440], [50, 30, 430]], 1.42),
      jumps: [{ u: 0.5, gap: 95, air: 1.5 }],
      flights: [], pipes: [{ a: 0.62, b: 0.77, arc: 0.9 }], rolls: [],
      wells: [{ u: 0.2, len: 230, str: 38 }],
      pads: [[0.04, 0], [0.33, -6], [0.46, 0], [0.8, 6], [0.95, 0]], items: [0.055, 0.3, 0.56, 0.8],
      rifts: [{ u: 0.36, x: 11.5, jump: 400 }], arches: [0.14, 0.4, 0.6, 0.88],
      hazards: [{ t: 'jet', u: 0.11, x: -6, r: 4, per: 2.6, duty: 0.5 }, { t: 'jet', u: 0.125, x: 7, r: 4, per: 2.6, duty: 0.5, ph: 1.3 }, { t: 'bomb', u: 0.41, x: 0, r: 6, per: 4, duty: 0.3 }, { t: 'bomb', u: 0.58, x: 7, r: 6, per: 4.4, duty: 0.3, ph: 2 }, { t: 'jet', u: 0.86, x: -4, r: 4, per: 2.6, duty: 0.5 }],
      zones: [{ a: 0.94, b: 1, tag: 'forge' }, { a: 0, b: 0.06, tag: 'forge' }, { a: 0.08, b: 0.3, tag: 'lavafield' }, { a: 0.3, b: 0.48, tag: 'crystals' }, { a: 0.5, b: 0.6, tag: 'lavafall' }, { a: 0.62, b: 0.77, tag: 'obsidian' }, { a: 0.78, b: 0.94, tag: 'shore' }],
    },
  },
  horizon: {
    id: 'horizon', name: 'Event Horizon', place: 'A supermassive black hole', gravity: 'Rising', air: 'Vacuum', twist: 'The hole pulls you in all lap; free flight past the photon ring', space: true,
    phys: { G: 17, mag: 26, air: 0, grip: 1.02, top: 1.06, pull: 20 }, music: 5,
    circuit: {
      width: 18,
      points: [polar(0, 930, 52), polar(-24, 985, 44), polar(-48, 930, 65), polar(-74, 670, 124), polar(-104, 600, 143), polar(-132, 810, 78), polar(-156, 1000, 52), polar(-180, 970, 78), polar(-206, 680, 143), polar(-238, 600, 162), polar(-268, 810, 91), polar(-292, 985, 60), polar(-326, 930, 65)],
      jumps: [{ u: 0.86, gap: 125, air: 2 }],
      flights: [{ u: 0.52, len: 640, rings: [7, -9, 6] }], pipes: [], rolls: [{ a: 0.66, b: 0.76, turns: 1 }],
      wells: [{ u: 0.25, len: 280, str: 36 }, { u: 0.47, len: 240, str: 36 }],
      pads: [[0.04, 0], [0.18, 6], [0.43, 0], [0.7, -6], [0.95, 0]], items: [0.06, 0.31, 0.5, 0.78],
      rifts: [{ u: 0.38, x: -12.5, jump: 480 }], arches: [0.14, 0.4, 0.69, 0.8],
      hazards: [{ t: 'rock', u: 0.15, x: 0, amp: 13, w: 0.9, r: 4 }, { t: 'rock', u: 0.36, x: 0, amp: 13, w: 1, ph: 2, r: 4 }, { t: 'asteroid', u: 0.56, x: -7, amp: 9, w: 0.3, r: 5 }, { t: 'asteroid', u: 0.61, x: 8, amp: 8, w: 0.36, ph: 3, r: 5 }, { t: 'rock', u: 0.81, x: 0, amp: 13, w: 0.8, ph: 4, r: 4 }, { t: 'rock', u: 0.93, x: 0, amp: 12, w: 0.7, ph: 1, r: 4 }],
      zones: [{ a: 0.94, b: 1, tag: 'station' }, { a: 0, b: 0.06, tag: 'station' }, { a: 0.1, b: 0.5, tag: 'debris' }, { a: 0.52, b: 0.64, tag: 'photonring' }, { a: 0.66, b: 0.94, tag: 'debris' }],
    },
  },
  trappist: {
    id: 'trappist', name: 'Canopy Run', place: 'TRAPPIST-1e', gravity: '0.93 g', air: 'Thick and warm', twist: 'A river gorge half-pipe, a waterfall jump', space: false,
    phys: { G: 17, mag: 16, air: 0.8, grip: 1.04, top: 1 }, music: 1,
    circuit: {
      width: 18,
      points: [[0, 40, 200], [0, 40, -250], [60, 48, -520], [260, 70, -760], [540, 92, -820], [780, 96, -640], [820, 80, -380], [640, 66, -220], [760, 50, 0], [980, 30, 160], [1060, 14, 420], [960, 6, 700], [700, 4, 860], [420, 8, 800], [150, 28, 740], [0, 40, 480]],
      jumps: [{ u: 0.835, gap: 120, air: 2 }],
      flights: [], pipes: [{ a: 0.58, b: 0.8, arc: 1.05 }], rolls: [],
      wells: [{ u: 0.2, len: 250, str: 38 }],
      pads: [[0.03, 0], [0.26, 7], [0.46, -7], [0.66, 0], [0.93, 0]], items: [0.05, 0.3, 0.52, 0.88],
      rifts: [{ u: 0.36, x: 12.5, jump: 420 }], arches: [0.12, 0.33, 0.5, 0.91],
      hazards: [{ t: 'rock', u: 0.14, x: -6, r: 3.6 }, { t: 'rock', u: 0.4, x: 5, r: 3.6 }, { t: 'geyser', u: 0.7, x: 0, r: 4.4, per: 3.2, duty: 0.45 }, { t: 'wind', u: 0.44, len: 320, str: 22 }, { t: 'devil', u: 0.9, x: 0, amp: 10, w: 0.8, r: 4.4 }],
      zones: [{ a: 0.95, b: 1, tag: 'clearing' }, { a: 0, b: 0.08, tag: 'clearing' }, { a: 0.1, b: 0.3, tag: 'climb' }, { a: 0.3, b: 0.56, tag: 'canopy' }, { a: 0.58, b: 0.8, tag: 'gorge' }, { a: 0.82, b: 0.87, tag: 'waterfall' }, { a: 0.87, b: 0.95, tag: 'grove' }],
    },
  },
  hycean: {
    id: 'hycean', name: 'Tidal Rush', place: 'K2-18b', gravity: '1.2 g', air: 'Dense sea air', twist: 'The deck skims the sea; waterspouts; a tidal bowl', space: false,
    phys: { G: 20, mag: 16, air: 1, grip: 0.98, top: 1.02 }, music: 2,
    circuit: {
      width: 18.5,
      points: [[0, 8, 200], [0, 8, -250], [-80, 8, -560], [-320, 14, -800], [-640, 40, -860], [-900, 64, -700], [-980, 52, -420], [-820, 24, -200], [-900, 8, 60], [-1100, 6, 300], [-1080, 6, 580], [-900, 6, 820], [-600, 8, 900], [-300, 10, 840], [-90, 8, 700], [0, 8, 480]],
      jumps: [{ u: 0.81, gap: 130, air: 2.1 }],
      flights: [], pipes: [{ a: 0.6, b: 0.77, arc: 0.9 }], rolls: [],
      wells: [{ u: 0.36, len: 250, str: 38 }],
      pads: [[0.035, 0], [0.2, -7], [0.5, 6], [0.68, 0], [0.93, 0]], items: [0.05, 0.27, 0.53, 0.87],
      rifts: [{ u: 0.44, x: -12.5, jump: 420 }], arches: [0.15, 0.4, 0.79, 0.9],
      hazards: [{ t: 'spout', u: 0.13, x: 0, amp: 11, w: 0.7, r: 4.6 }, { t: 'spout', u: 0.3, x: 0, amp: 11, w: 0.9, ph: 2, r: 4.6 }, { t: 'spout', u: 0.56, x: 0, amp: 10, w: 0.8, ph: 4, r: 4.6 }, { t: 'ice', u: 0.22, len: 110, x: 0, hw: 10 }, { t: 'wind', u: 0.86, len: 300, str: 24 }],
      zones: [{ a: 0.94, b: 1, tag: 'lagoon' }, { a: 0, b: 0.08, tag: 'lagoon' }, { a: 0.1, b: 0.25, tag: 'shallows' }, { a: 0.26, b: 0.46, tag: 'stacks' }, { a: 0.47, b: 0.58, tag: 'reef' }, { a: 0.6, b: 0.77, tag: 'bowl' }, { a: 0.79, b: 0.86, tag: 'arch' }, { a: 0.86, b: 0.94, tag: 'islands' }],
    },
  },
  belt: {
    id: 'belt', name: 'Ceres Drift', place: 'The asteroid belt', gravity: 'Deck gravity', air: 'Vacuum', twist: 'Mostly free flight between asteroids', space: true,
    phys: { G: 10, mag: 22, air: 0, grip: 1, top: 1.06 }, music: 3,
    circuit: {
      width: 18,
      points: [[0, 0, 200], [0, 0, -250], [40, 20, -560], [240, 90, -860], [560, 130, -980], [860, 80, -860], [1000, 20, -600], [960, -20, -300], [1080, -60, -20], [1240, -20, 260], [1120, 60, 520], [860, 100, 640], [600, 60, 820], [320, 10, 900], [100, -10, 740], [0, 0, 480]],
      jumps: [],
      flights: [{ u: 0.138, len: 1050, rings: [8, -10, 6, -8, 4] }, { u: 0.483, len: 1100, rings: [-9, 8, -6, 10, -4] }, { u: 0.838, len: 400, rings: [6, -6] }],
      pipes: [], rolls: [{ a: 0.73, b: 0.8, turns: 1 }],
      wells: [{ u: 0.4, len: 240, str: 36 }],
      pads: [[0.03, 0], [0.37, 6], [0.44, -6], [0.71, 0], [0.95, 0]], items: [0.05, 0.36, 0.7, 0.93],
      rifts: [], arches: [0.1, 0.35, 0.7, 0.92],
      hazards: [{ t: 'asteroid', u: 0.18, x: 7, amp: 10, w: 0.3, r: 5.5 }, { t: 'asteroid', u: 0.23, x: -9, amp: 9, w: 0.25, ph: 2, r: 6 }, { t: 'asteroid', u: 0.29, x: 4, amp: 12, w: 0.35, ph: 4, r: 5 }, { t: 'rock', u: 0.41, x: 5, r: 3.6 }, { t: 'asteroid', u: 0.53, x: -6, amp: 11, w: 0.3, ph: 1, r: 5.5 }, { t: 'asteroid', u: 0.58, x: 9, amp: 9, w: 0.28, ph: 3, r: 6 }, { t: 'asteroid', u: 0.64, x: -3, amp: 12, w: 0.33, ph: 5, r: 5 }, { t: 'asteroid', u: 0.87, x: 0, amp: 10, w: 0.4, ph: 2, r: 5 }],
      zones: [{ a: 0.92, b: 1, tag: 'station' }, { a: 0, b: 0.13, tag: 'station' }, { a: 0.14, b: 0.34, tag: 'field' }, { a: 0.35, b: 0.47, tag: 'asteroid' }, { a: 0.48, b: 0.69, tag: 'comet' }, { a: 0.7, b: 0.83, tag: 'refinery' }, { a: 0.84, b: 0.92, tag: 'field' }],
    },
  },
  nebula: {
    id: 'nebula', name: 'Pillars Run', place: 'The Eagle Nebula', gravity: 'Deck gravity', air: 'Thin glowing gas', twist: 'Free flight between the pillars, a crystal half-pipe', space: true,
    phys: { G: 9, mag: 22, air: 0.2, grip: 1, top: 1.05 }, music: 5,
    circuit: {
      width: 18,
      points: [[0, 0, 200], [0, 0, -250], [-60, 30, -560], [-300, 110, -820], [-620, 160, -900], [-900, 100, -740], [-1000, 10, -460], [-880, -60, -180], [-1000, -90, 100], [-1180, -40, 360], [-1080, 50, 640], [-820, 120, 800], [-520, 80, 900], [-260, 20, 840], [-80, -10, 700], [0, 0, 480]],
      jumps: [],
      flights: [{ u: 0.127, len: 1250, rings: [-8, 9, -6, 8, -9, 5] }, { u: 0.49, len: 1200, rings: [9, -8, 6, -10, 7] }, { u: 0.8, len: 500, rings: [-6, 7] }],
      pipes: [{ a: 0.385, b: 0.475, arc: 0.85 }], rolls: [],
      wells: [{ u: 0.74, len: 230, str: 36 }],
      pads: [[0.03, 0], [0.4, 0], [0.45, -6], [0.75, 6], [0.95, 0]], items: [0.05, 0.39, 0.74, 0.93],
      rifts: [], arches: [0.1, 0.38, 0.73, 0.92],
      hazards: [{ t: 'asteroid', u: 0.17, x: -7, amp: 10, w: 0.3, r: 5.5 }, { t: 'asteroid', u: 0.22, x: 9, amp: 9, w: 0.25, ph: 2, r: 6 }, { t: 'asteroid', u: 0.3, x: -3, amp: 12, w: 0.33, ph: 4, r: 5 }, { t: 'asteroid', u: 0.54, x: 6, amp: 11, w: 0.3, ph: 1, r: 5.5 }, { t: 'asteroid', u: 0.6, x: -9, amp: 9, w: 0.28, ph: 3, r: 6 }, { t: 'asteroid', u: 0.67, x: 3, amp: 12, w: 0.33, ph: 5, r: 5 }, { t: 'rock', u: 0.77, x: -5, r: 3.6 }],
      zones: [{ a: 0.92, b: 1, tag: 'outpost' }, { a: 0, b: 0.12, tag: 'outpost' }, { a: 0.13, b: 0.37, tag: 'pillars' }, { a: 0.385, b: 0.48, tag: 'crystal' }, { a: 0.49, b: 0.72, tag: 'nursery' }, { a: 0.73, b: 0.8, tag: 'crystal' }, { a: 0.8, b: 0.92, tag: 'pillars' }],
    },
  },
  titan: {
    id: 'titan', name: 'Kraken Nights', place: 'Titan', gravity: '0.14 g', air: 'Thick orange smog', twist: 'A neon city on a methane sea, a canal half-pipe, a corkscrew between towers', space: false,
    phys: { G: 9, mag: 20, air: 1, grip: 1.02, top: 1.03 }, music: 6,
    circuit: {
      width: 18,
      points: [[0, 16, 250], [0, 16, -250], [60, 22, -560], [280, 44, -760], [560, 70, -720], [690, 78, -460], [590, 66, -200], [660, 48, 70], [900, 34, 190], [1070, 28, 440], [980, 18, 720], [710, 12, 850], [440, 12, 760], [220, 14, 860], [50, 16, 720], [0, 16, 480]],
      jumps: [{ u: 0.36, gap: 120, air: 2.3 }],
      flights: [], pipes: [{ a: 0.61, b: 0.77, arc: 1 }], rolls: [{ a: 0.13, b: 0.21, turns: 1 }],
      wells: [{ u: 0.52, len: 250, str: 36 }],
      pads: [[0.03, 0], [0.25, 6], [0.34, 0], [0.48, -6], [0.68, 0], [0.92, 0]], items: [0.05, 0.27, 0.46, 0.8],
      rifts: [{ u: 0.44, x: 12, jump: 420 }], arches: [0.115, 0.31, 0.58, 0.79, 0.94],
      hazards: [{ t: 'jet', u: 0.24, x: -6, r: 4, per: 2.8, duty: 0.45 }, { t: 'rock', u: 0.42, x: 0, amp: 11, w: 0.8, r: 3.6 }, { t: 'jet', u: 0.555, x: 5, r: 4, per: 2.6, duty: 0.45, ph: 1 }, { t: 'ice', u: 0.835, len: 110, x: 0, hw: 10 }],
      zones: [{ a: 0.94, b: 1, tag: 'harbour' }, { a: 0, b: 0.1, tag: 'harbour' }, { a: 0.1, b: 0.6, tag: 'downtown' }, { a: 0.6, b: 0.78, tag: 'canal' }, { a: 0.78, b: 0.94, tag: 'docks' }],
    },
  },
  mercury: {
    id: 'mercury', name: 'Dawnline', place: 'Mercury', gravity: '0.38 g', air: 'Vacuum', twist: 'Straight at the Sun through fields of mirrors, two jumps, a cliff half-pipe', space: false,
    phys: { G: 13, mag: 15, air: 0, grip: 1.02, top: 1.05 }, music: 3,
    circuit: {
      width: 18.5,
      points: [[0, 24, 260], [0, 24, -260], [-90, 32, -560], [-320, 54, -760], [-620, 72, -790], [-870, 58, -630], [-910, 36, -340], [-740, 22, -130], [-780, 18, 140], [-980, 24, 350], [-1010, 42, 640], [-790, 62, 860], [-480, 54, 910], [-200, 36, 810], [-30, 26, 570]],
      jumps: [{ u: 0.11, gap: 130, air: 2.2 }, { u: 0.55, gap: 110, air: 1.9 }],
      flights: [], pipes: [{ a: 0.27, b: 0.42, arc: 0.95 }], rolls: [],
      wells: [{ u: 0.2, len: 250, str: 38 }, { u: 0.72, len: 260, str: 38 }],
      pads: [[0.04, 0], [0.095, 0], [0.34, -6], [0.53, 0], [0.8, 6], [0.93, 0]], items: [0.06, 0.25, 0.5, 0.78],
      rifts: [{ u: 0.64, x: -12.5, jump: 420 }], arches: [0.16, 0.44, 0.61, 0.85],
      hazards: [{ t: 'rock', u: 0.175, x: 6, r: 3.6 }, { t: 'jet', u: 0.47, x: -5, r: 4, per: 2.6, duty: 0.5 }, { t: 'jet', u: 0.485, x: 6, r: 4, per: 2.6, duty: 0.5, ph: 1.3 }, { t: 'rock', u: 0.66, x: 0, amp: 10, w: 0.9, r: 3.6 }, { t: 'rock', u: 0.83, x: -6, r: 3.4 }],
      zones: [{ a: 0.93, b: 1, tag: 'farm' }, { a: 0, b: 0.16, tag: 'farm' }, { a: 0.16, b: 0.27, tag: 'scarp' }, { a: 0.27, b: 0.43, tag: 'cliff' }, { a: 0.43, b: 0.7, tag: 'farm' }, { a: 0.7, b: 0.93, tag: 'plain' }],
    },
  },
  neptune: {
    id: 'neptune', name: 'Sapphire Deep', place: 'Neptune', gravity: 'Deck gravity', air: 'Storm winds', twist: 'A loop above the cloud tops, diamond rain, free flight through the storm', space: true,
    phys: { G: 12, mag: 22, air: 0.8, grip: 1, top: 1.05 }, music: 2,
    circuit: {
      width: 18,
      points: [[0, 40, 320], [0, 40, -130], { loop: 62, at: [0, 40, -300], dir: [0, -1], shift: 44 }, [60, 42, -560], [220, 64, -820], [500, 112, -920], [800, 130, -780], [910, 92, -470], [790, 44, -200], [880, 14, 80], [1090, 22, 310], [1070, 70, 610], [810, 100, 820], [480, 82, 880], [200, 52, 770], [40, 42, 560]],
      jumps: [],
      flights: [{ u: 0.6, len: 640, rings: [8, -9, 6] }], pipes: [{ a: 0.42, b: 0.53, arc: 0.9 }], rolls: [{ a: 0.27, b: 0.35, turns: 1 }],
      wells: [{ u: 0.39, len: 230, str: 36 }, { u: 0.8, len: 250, str: 36 }],
      pads: [[0.03, 0], [0.22, 0], [0.47, -6], [0.58, 0], [0.76, 6], [0.94, 0]], items: [0.05, 0.25, 0.45, 0.78],
      rifts: [{ u: 0.84, x: 12, jump: 380 }], arches: [0.24, 0.37, 0.56, 0.75, 0.93],
      hazards: [{ t: 'rock', u: 0.255, x: 0, amp: 12, w: 0.8, r: 3.8 }, { t: 'wind', u: 0.44, len: 300, str: 22 }, { t: 'asteroid', u: 0.64, x: -7, amp: 9, w: 0.3, r: 5 }, { t: 'asteroid', u: 0.69, x: 7, amp: 9, w: 0.34, ph: 2, r: 5 }, { t: 'devil', u: 0.87, x: 0, amp: 10, w: 0.9, r: 4.4 }],
      zones: [{ a: 0.93, b: 1, tag: 'station' }, { a: 0, b: 0.06, tag: 'station' }, { a: 0.06, b: 0.2, tag: 'loop' }, { a: 0.2, b: 0.58, tag: 'towers' }, { a: 0.59, b: 0.74, tag: 'storm' }, { a: 0.74, b: 0.93, tag: 'towers' }],
    },
  },
  pulsar: {
    id: 'pulsar', name: 'Lighthouse', place: 'A pulsar in Vela', gravity: 'Deck gravity', air: 'Vacuum', twist: 'Round a dead star whose beams sweep the road; two corkscrews; the fastest deck there is', space: true,
    phys: { G: 13, mag: 26, air: 0, grip: 1.05, top: 1.1 }, music: 7,
    circuit: {
      width: 18.5,
      points: [polar(0, 930, 46), polar(-25, 1000, 14), polar(-51, 880, -40), polar(-78, 660, -20), polar(-105, 700, 60), polar(-131, 930, 116), polar(-158, 980, 84), polar(-184, 780, 10), polar(-210, 640, -62), polar(-238, 760, -84), polar(-265, 960, -24), polar(-292, 1010, 50), polar(-326, 950, 60)],
      jumps: [{ u: 0.9, gap: 125, air: 2 }],
      flights: [{ u: 0.47, len: 520, rings: [-8, 8] }], pipes: [{ a: 0.25, b: 0.36, arc: 0.95 }], rolls: [{ a: 0.12, b: 0.2, turns: 1 }, { a: 0.72, b: 0.81, turns: -1 }],
      wells: [{ u: 0.4, len: 240, str: 38 }, { u: 0.65, len: 250, str: 38 }],
      pads: [[0.03, 0], [0.1, 0], [0.3, 6], [0.45, 0], [0.7, 0], [0.86, 0], [0.96, 0]], items: [0.05, 0.23, 0.43, 0.69, 0.84],
      rifts: [{ u: 0.61, x: -12.5, jump: 400 }], arches: [0.08, 0.22, 0.59, 0.83],
      hazards: [{ t: 'rock', u: 0.215, x: 0, amp: 13, w: 0.9, r: 3.8 }, { t: 'asteroid', u: 0.5, x: 6, amp: 9, w: 0.34, r: 5 }, { t: 'rock', u: 0.63, x: 0, amp: 12, w: 1, ph: 2, r: 3.8 }, { t: 'rock', u: 0.85, x: 0, amp: 12, w: 0.8, ph: 1, r: 3.8 }],
      zones: [{ a: 0.94, b: 1, tag: 'station' }, { a: 0, b: 0.07, tag: 'station' }, { a: 0.07, b: 0.94, tag: 'shards' }],
    },
  },
};

const single = (id, laps = 3) => ({ id, name: LOCATIONS[id].name, kind: 'single', sectors: [id], laps, blurb: LOCATIONS[id].place });
export const COURSES = [
  { id: 'inner', name: 'Inner Run', kind: 'route', sectors: ['moon', 'belt', 'mars'], laps: 1, blurb: 'The Moon to Mars, through the asteroid belt' },
  { id: 'ice', name: 'Ice and Rings', kind: 'route', sectors: ['europa', 'rings'], laps: 2, blurb: "Europa's ice to the rings of Saturn" },
  { id: 'garden', name: 'Garden Worlds', kind: 'route', sectors: ['trappist', 'hycean'], laps: 2, blurb: 'A twilight jungle and a warm ocean' },
  { id: 'deep', name: 'Forge to Void', kind: 'route', sectors: ['janssen', 'nebula', 'horizon'], laps: 1, blurb: 'A lava world, a nebula, a black hole' },
  { id: 'neon', name: 'Neon and Diamonds', kind: 'route', sectors: ['titan', 'neptune'], laps: 2, blurb: "Titan's night city to the clouds of Neptune" },
  { id: 'light', name: 'Speed of Light', kind: 'route', sectors: ['mercury', 'pulsar'], laps: 2, blurb: 'From the nearest star to a dead one, on the two fastest decks' },
  { id: 'tour', name: 'Grand Tour', kind: 'route', sectors: ['mercury', 'moon', 'mars', 'belt', 'europa', 'rings', 'titan', 'neptune', 'trappist', 'hycean', 'janssen', 'nebula', 'pulsar', 'horizon'], laps: 1, blurb: 'All fourteen worlds in one race' },
  ...['titan', 'mercury', 'neptune', 'pulsar', 'moon', 'mars', 'europa', 'rings', 'janssen', 'horizon', 'trappist', 'hycean', 'belt', 'nebula'].map((id) => single(id)),
];
export const courseIndex = (id) => Math.max(0, COURSES.findIndex((c) => c.id === id));
