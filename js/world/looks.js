// How each world looks and what colours it lends the menu, apart from the worlds themselves, so that the menu can show its
// posters without fetching twenty worlds first. (Each world's scenery is in loc/<id>.js, loaded when it is needed.)
export const LOOKS = {
  sun: {
  top: '#020105', mid: '#1c0504', hor: '#a8330a', low: '#ff6a16', sun: '#ffb070', sunDir: [0.42, 0.36, -0.83], sunK: 2.6, amb: 1.5, skyFill: '#7a3420', groundFill: '#ff7a2a',
  stars: 0.55, band: 0.5, neb: 0.42, nebc: '#8a1c08', nebc2: '#ff8a2a', haze: 0.3, disc: 0, fog: 0.00012, fogc: '#c4430e', fogY: -120, fogH: 0.006, envK: 0.95, expo: 0.9, rays: 0, glowK: 0.8, posterSky: '#ff7a1e',
  track: '#0f0c10', edge: '#fff1dc', glow: '#ffb03a', pad: '#46e0ff', prop: '#ece6dc', rock: '#5a2412', dust: '#ffb070', deckMirror: 0.75, deckRough: 0.2, deckGlint: 0.8, streak: '#ffd9a0',
  ambient: { color: '#ffb060', size: 0.13, count: 620, drift: [2, 9, 1], twinkle: 1, glow: 2.2, box: 140 }, // embers, rising
  ui: '#4a1206', ink: '#fff4e2', accent: '#ffc02e', on: '#2a0f00',
},
  mercury: {
  top: '#010103', mid: '#05040a', hor: '#1d1210', low: '#0a0706', sun: '#ffe2ae', sunDir: [0.06, 0.125, -1], sunK: 4.4, amb: 0.8, skyFill: '#6b5a52', groundFill: '#a8683a',
  stars: 1.1, band: 1, neb: 0.1, nebc: '#5a2a14', nebc2: '#b0703a', haze: 0.06, disc: 0, fog: 0, fogc: '#000000', envK: 1.05, expo: 1.05, rays: 0.35, glowK: 0.8, posterSky: '#8a4a1c',
  track: '#101015', edge: '#ffcf5a', glow: '#ffbe3d', pad: '#35e0ff', prop: '#8b8580', rock: '#6f665f', dust: '#a59a8c', wash: '#8d8071', deckMirror: 0.8, deckRough: 0.2, deckSpec: 0.25, deckGlint: 0.9, streak: '#ffe9c4',
  ambient: { color: '#ffdf9e', size: 0.1, count: 360, drift: [0.6, 0.5, 2], twinkle: 1, glow: 1.6, box: 150 },
  ui: '#2b1a12', ink: '#fff3df', accent: '#ffb52e', on: '#231200',
},
  venus: {
  top: '#a35f1c', mid: '#d68a34', hor: '#ffd99a', low: '#6a3a16', sun: '#ffe9bc', sunDir: [0.46, 0.5, -0.66], sunK: 2.5, amb: 1, skyFill: '#e0a860', groundFill: '#7a3a1c',
  stars: 0, haze: 0.5, cloud: 0.85, cloudc: '#e9b362', disc: 0.12, fog: 0.00062, fogc: '#dc9a4e', fogY: 34, fogH: 0.007, envK: 0.8, expo: 0.84, glowK: 0.9,
  track: '#17130f', edge: '#eaff9a', glow: '#b6f53a', pad: '#39e6ff', prop: '#4a3d30', rock: '#6b4a33', dust: '#d8a862', wash: '#c99a5c', deckMirror: 0.6, deckRough: 0.3, deckGlint: 0.8, streak: '#fff0c4',
  ambient: { color: '#f4ffb0', size: 0.09, count: 620, drift: [9, -22, 3], twinkle: 0, glow: 1.2, box: 110 }, // acid drizzle
  ui: '#46240c', ink: '#fff4dc', accent: '#c4f53a', on: '#161f00',
},
  earth: {
  top: '#1d5bc8', mid: '#5aa4ec', hor: '#d6ecfb', low: '#86aecb', sun: '#fff0d0', sunDir: [-0.6, 0.5, -0.6], sunK: 3.1, amb: 0.95, skyFill: '#a8ccf4', groundFill: '#6d7f4a',
  stars: 0, haze: 0.3, cloud: 0.62, cloudc: '#ffffff', disc: 0.5, fog: 0.0003, fogc: '#b4d4ee', fogY: 14, fogH: 0.006, envK: 0.85, expo: 0.82, rays: 0.5, glowK: 0.8,
  track: '#1f242e', edge: '#ffffff', glow: '#ff7b3a', pad: '#22d8ff', prop: '#e9edf0', rock: '#8a857c', dust: '#c8b890', deckMirror: 0.5, deckRough: 0.34, deckGlint: 0.6, streak: '#ffffff',
  ambient: { color: '#fffbe0', size: 0.08, count: 300, drift: [2, 0.4, 1], twinkle: 1, glow: 1, box: 100 }, // seeds on the wind
  ui: '#103a70', ink: '#f5fbff', accent: '#ff7b3a', on: '#2a0d00',
},
  moon: {
  top: '#000002', mid: '#010206', hor: '#03040a', low: '#6b655a', sun: '#fff0d8', sunDir: [-0.68, 0.27, -0.68], sunK: 3.9, amb: 1, skyFill: '#8fa3c8', groundFill: '#a39680',
  stars: 1.25, band: 1.15, neb: 0.07, nebc: '#28346e', nebc2: '#6a4a9c', haze: 0, disc: 0, fog: 0, fogc: '#000000', fogY: 0, fogH: 0.02, envK: 0.9, expo: 1.25,
  track: '#1d2028', edge: '#ff5a36', glow: '#ff6a3c', pad: '#46b7ff', prop: '#8f897d', rock: '#8d867a', dust: '#cfc8ba', wash: '#807a70', deckRough: 0.15, deckSpec: 0.3, deckGlint: 0.6, deckMirror: 0.55,
  ui: '#1a2348', ink: '#f4eee0', accent: '#ff5a36', on: '#160603',
},
  mars: {
  top: '#7b4a3a', mid: '#c98b5d', hor: '#f0cb9c', low: '#b97a4f',
  sun: '#ffdcb4', sunDir: [-0.92, 0.35, -0.25], sunK: 2.9, amb: 1, skyFill: '#e3a67c', groundFill: '#7c3c27',
  stars: 0.04, haze: 0.32, disc: 0, cloud: 0.42, cloudc: '#ffe7ca',
  fog: 0.00058, fogc: '#e4b688', fogY: 55, fogH: 0.012, envK: 0.9, expo: 1,
  track: '#241a22', edge: '#45dcc6', glow: '#49f0d8', pad: '#ffe066', deckMirror: 0.5, deckRough: 0.5, // a satin deck: with the sun this low, a glossier one turns to glare when you head west
  prop: '#7d3f2a', rock: '#9a452c', dust: '#e6b58a', wash: '#dba577', accent: '#4be0ca',
  ambient: { color: '#efc49a', size: 0.13, count: 900, drift: [16, -0.4, 5], glow: 0.9, box: 140, solid: true },
  ui: '#5b1f22', ink: '#ffeeda', on: '#062420',
},
  belt: {
  top: '#000001', mid: '#010103', hor: '#020206', low: '#010103', sun: '#fff6ea', sunDir: [0.72, 0.34, 0.6], sunK: 4.1, amb: 0.26, skyFill: '#42506e', groundFill: '#2c241d',
  stars: 1.7, band: 1.15, neb: 0.1, nebc: '#1c3a5c', nebc2: '#a0603a', haze: 0, disc: 0, fog: 0, fogc: '#000000', envK: 0.75, expo: 1.15,
  track: '#1f2227', edge: '#ffb02e', glow: '#ffb02e', pad: '#5ad1ff', prop: '#7d8086', rock: '#8a8076', deckRough: 0.16, deckSpec: 0.3, deckGlint: 0.6, deckMirror: 0.55,
  ambient: { color: '#ffe6bd', size: 0.11, count: 420, drift: [0.4, 0.06, -0.3], twinkle: 1, glow: 1.5, box: 170 }, // dust motes: something to fly past
  ui: '#1b1d22', ink: '#f1ece0', accent: '#ffb02e', on: '#1e1400',
},
  jupiter: {
  top: '#24101e', mid: '#8c4630', hor: '#f7cf98', low: '#5c2014', sun: '#ffe6c0', sunDir: [0.58, 0.4, -0.62], sunK: 2.9, amb: 1.05, skyFill: '#e0a070', groundFill: '#a04024',
  stars: 0.35, haze: 0.4, cloud: 0.55, cloudc: '#f0cfa0', disc: 0.3, fog: 0.00022, fogc: '#d08a58', fogY: -200, fogH: 0.004, envK: 0.9, expo: 0.92, rays: 0.5,
  track: '#17100f', edge: '#fff2da', glow: '#ffc76a', pad: '#3fe4ff', prop: '#e8d8c0', rock: '#a8674a', dust: '#ecc296', deckMirror: 0.68, deckRough: 0.25, deckGlint: 0.8, streak: '#ffe9cc',
  ambient: { color: '#ffe2b8', size: 0.13, count: 560, drift: [12, -3, 6], twinkle: 0, glow: 1.3, box: 130 },
  ui: '#4c1a10', ink: '#fff3e2', accent: '#ff8a4a', on: '#260a00',
},
  europa: {
  top: '#020a18', mid: '#0a3a54', hor: '#9fd6e4', low: '#4f9db0',
  sun: '#eaf4ff', sunDir: [-0.74, 0.4, -0.58], sunK: 3.3, amb: 0.6, skyFill: '#6fa8cc', groundFill: '#8fc8d6',
  stars: 0.9, haze: 0.15, disc: 0.2, // the aurora is drawn as curtains of its own (below), not by the sky shader
  fog: 0.0003, fogc: '#9bd0de', fogY: 14, fogH: 0.012, envK: 0.9, expo: 1,
  track: '#0d2733', edge: '#ff7a3a', glow: '#ff8a48', pad: '#fff27a', prop: '#c8dfe6', rock: '#bfe6e6', wash: '#86bcd0', // (the spray is drawn unlit: pure white would glare against this dark sky)
  deckMirror: 0.6, deckRough: 0.56, // (satin, so that the low sun does not flare across the deck when you drive into it; the mirror image stays sharp)
  ambient: { color: '#dff6ff', size: 0.15, count: 380, drift: [1.4, -0.3, 0.5], twinkle: 1, glow: 1.7, box: 140 }, // diamond dust
  ui: '#0b3a45', ink: '#eafaf7', accent: '#ff8142', on: '#220b00',
},
  rings: {
  // deep space: the colour comes from the planet, the rings and the ice
  top: '#01020a', mid: '#040814', hor: '#0a1024', low: '#020308',
  sun: '#fff1de', sunDir: [0.866, 0.5, 0], sunK: 3.1, amb: 0.62, skyFill: '#3b4a78', groundFill: '#b3956a',
  stars: 1.3, band: 1.1, neb: 0.12, nebc: '#8a1c3c', nebc2: '#2a4a9c', haze: 0.05, disc: 0.2, fog: 0.00012, fogc: '#0a0f20', envK: 1, expo: 1,
  track: '#14223a', edge: '#ff3b58', glow: '#ff3b58', pad: '#35d0ff', prop: '#aeb6c4', rock: '#a9c6da', accent: '#ff4560',
  deckRough: 0.34, deckMetal: 0.3, deckMirror: 0.74,
  ambient: { color: '#dff2ff', size: 0.14, count: 420, drift: [0.6, 0.1, 0.3], twinkle: 1, glow: 1.8, box: 170 },
  ui: '#45193a', ink: '#ffefd6', on: '#1f0208',
},
  titan: {
  top: '#0d0a1c', mid: '#43202f', hor: '#e07a3a', low: '#2a1420', sun: '#ffb070', sunDir: [0.62, 0.2, -0.62], sunK: 1.7, amb: 0.95, skyFill: '#7a4a78', groundFill: '#1d3a4a',
  stars: 0.1, haze: 0.5, cloud: 0.55, cloudc: '#a8553a', disc: 0.15, fog: 0.0008, fogc: '#6b3038', fogY: 4, fogH: 0.009, envK: 0.95, expo: 1.02, glowK: 1.15,
  track: '#0b0d15', edge: '#1fe3ff', glow: '#1fe3ff', pad: '#ffe14a', prop: '#1c2030', rock: '#3a2c30', wash: '#c98a6a', deckMirror: 0.72, deckRough: 0.25, railShine: 1.3, streak: '#ffd9c0',
  ambient: { color: '#ffd2a8', size: 0.12, count: 800, drift: [1.5, -11, 1], twinkle: 0, glow: 1.5, box: 120 }, // methane rain falls slowly here, in big drops
  ui: '#2a1434', ink: '#fdf0e2', accent: '#ff4fa0', on: '#22000f',
},
  uranus: {
  top: '#03131c', mid: '#0e4a58', hor: '#8fe8dc', low: '#0a3a48', sun: '#bff5ea', sunDir: [-0.52, 0.36, -0.72], sunK: 2.6, amb: 1, skyFill: '#7adcd4', groundFill: '#2a7f92',
  stars: 1, band: 0.6, neb: 0.12, nebc: '#1c8a8c', nebc2: '#a04a9c', haze: 0.22, aurora: 0.4, aurc: '#4affd0', aurc2: '#ff7ad8', disc: 0.4, fog: 0.00016, fogc: '#5cc0bc', fogY: -140, fogH: 0.005, envK: 1, expo: 0.98, rays: 0.4,
  track: '#0a1c22', edge: '#ecfffb', glow: '#ff8ad2', pad: '#ffe14a', prop: '#dcefee', rock: '#3a6a74', dust: '#d4fff6', deckMirror: 0.74, deckRough: 0.2, deckGlint: 1, streak: '#e2fff8',
  ambient: { color: '#e4fff8', size: 0.12, count: 460, drift: [8, 0.3, 2], twinkle: 1, glow: 1.8, box: 140 },
  ui: '#0a3f4a', ink: '#f0fffc', accent: '#ff8ad2', on: '#2c0019',
},
  neptune: {
  top: '#02071f', mid: '#0b3aa6', hor: '#8ed2ff', low: '#0a2f8e', sun: '#fff4dc', sunDir: [0.5, 0.42, -0.62], sunK: 3, amb: 1, skyFill: '#5c9dff', groundFill: '#2a5fd6',
  stars: 0.75, haze: 0.35, cloud: 0.36, cloudc: '#d6ecff', disc: 0.35, fog: 0.00022, fogc: '#5aa4ee', fogY: -120, fogH: 0.006, envK: 0.95, expo: 0.96, rays: 0.6,
  track: '#0c1a3c', edge: '#c9f7ff', glow: '#a9f2ff', pad: '#ffe14a', prop: '#dfe8f5', rock: '#5f8ae0', dust: '#d8ecff', deckMirror: 0.72, deckRough: 0.24, deckGlint: 1.2, accent: '#ffd83d',
  ambient: { color: '#f2fbff', size: 0.17, count: 620, drift: [3, -9, 2], twinkle: 1, glow: 2.4, box: 130 },
  ui: '#0c2a72', ink: '#f2f8ff', on: '#1c1400',
},
  pluto: {
  top: '#02030b', mid: '#0f1a3c', hor: '#6f9fe0', low: '#1c1a34', sun: '#d6e0ff', sunDir: [0.6, 0.23, -0.74], sunK: 3, amb: 0.95, skyFill: '#7f9fe0', groundFill: '#a88a9a',
  stars: 1.35, band: 0.95, neb: 0.12, nebc: '#2a3a9c', nebc2: '#9c6ad0', haze: 0.34, disc: 0.9, fog: 0.00024, fogc: '#5a83c8', fogY: 6, fogH: 0.03, envK: 0.95, expo: 1.05, rays: 0.3,
  track: '#12131f', edge: '#ffe6d2', glow: '#ffb48a', pad: '#58ecff', prop: '#d8d4e0', rock: '#8a94ae', dust: '#f0e4e4', wash: '#e8dce4', deckMirror: 0.66, deckRough: 0.24, deckGlint: 0.9, streak: '#e6ecff',
  ambient: { color: '#eef0ff', size: 0.09, count: 420, drift: [0.5, -0.8, 0.3], twinkle: 1, glow: 1.6, box: 130 }, // the air itself, snowing out
  ui: '#20244e', ink: '#f6f3ff', accent: '#ffb48a', on: '#2a1000',
},
  trappist: {
  top: '#170d2b', mid: '#5c2748', hor: '#ff9358', low: '#2c1830', sun: '#ff9466', sunDir: [0.72, 0.2, -0.5], sunK: 3.1, amb: 1.05, skyFill: '#a04a6a', groundFill: '#0e3a3c',
  stars: 0.4, band: 0.3, haze: 0.8, cloud: 0.45, cloudc: '#ff9a7a', disc: 0.2, fog: 0.00085, fogc: '#7d3b55', fogY: 4, fogH: 0.014, envK: 0.9, expo: 1.05,
  track: '#15101a', edge: '#5ff5e0', glow: '#5ff5e0', pad: '#ffd166', prop: '#33212c', rock: '#3a2c36', wash: '#8fd8cc', deckMirror: 0.5,
  ambient: { color: '#c8ff9a', size: 0.2, count: 700, drift: [0.5, 0.15, 0.2], twinkle: 1, glow: 2.2, box: 150 },
  ui: '#123034', ink: '#f6efe2', accent: '#5ff5e0', on: '#04201c',
},
  hycean: {
  top: '#1253b4', mid: '#3d99df', hor: '#a6d6ea', low: '#2c7fb0',
  sun: '#fff0cf', sunDir: [0.82, 0.42, -0.4], sunK: 2.7, amb: 0.7, skyFill: '#8fbfe8', groundFill: '#a9b9ad',
  stars: 0, haze: 0.25, disc: 0.2, // (no cloud from the sky shader: the cumulus towers are built below)
  fog: 0.00016, fogc: '#a9d6e8', fogY: 0, fogH: 0.006, envK: 0.8, expo: 0.84,
  // the deck is white ceramic: pale grey paint reads as white in this light without flaring, and a good share of
  // mirror lets it pick up the sky, the clouds and the colour of the water beside it
  track: '#aab3bb', edge: '#ff5a6e', glow: '#ff5a6e', pad: '#ffac1c', prop: '#eef2f4', rock: '#d9c7a8', wash: '#d8eef5',
  deckMirror: 0.5, deckRough: 0.38, deckMetal: 0,
  ambient: { color: '#ffd3dc', size: 0.16, count: 240, drift: [2.2, 0.25, 1.1], twinkle: 0.4, glow: 1.1, box: 130 }, // petals on the wind
  ui: '#0d3b66', ink: '#fdf6e3', accent: '#ff5f6d', on: '#2b0508',
},
  janssen: {
  top: '#0a0407', mid: '#2a0b10', hor: '#a83c18', low: '#3a0d08',
  sun: '#ffb478', sunDir: [-0.9, 0.2, -0.38], sunK: 2, amb: 0.85, skyFill: '#3e1b28', groundFill: '#7e2c13',
  stars: 0.14, haze: 0.22, disc: 0.15, cloud: 0.6, cloudc: '#4c1f1b',
  fog: 0.00048, fogc: '#3d140f', fogY: 25, fogH: 0.015, envK: 0.55, expo: 1,
  // a dark deck with a cool edge reads against any amount of glow
  track: '#121016', edge: '#6fe6ff', glow: '#7deaff', pad: '#b8ff6a', deckMirror: 0.6, deckRough: 0.6, // satin: the star is low and often dead ahead
  prop: '#2a1c22', rock: '#1d1519', wash: '#ff9450', accent: '#6fe6ff',
  ambient: { color: '#ff8a3a', size: 0.16, count: 1000, drift: [2.5, 5, 1], twinkle: 1, glow: 2.4, box: 150 }, // embers on the updraught
  ui: '#3d0e12', ink: '#fff0d8', on: '#04222a',
},
  nebula: {
  top: '#03040c', mid: '#06101e', hor: '#0c2230', low: '#060a14',
  // the key light is the cluster; the fill is the gas itself: teal from above, rose from below
  sun: '#ffe6bd', sunDir: [-0.587, 0.469, -0.66], sunK: 2.4, amb: 0.9, skyFill: '#2f8f8c', groundFill: '#70304a',
  stars: 1.2, band: 0.35, neb: 0.95, nebc: '#12808a', nebc2: '#d0355e', haze: 0.08, disc: 0.2, fog: 0.00018, fogc: '#0c2028', envK: 1.1, expo: 1,
  track: '#10262e', edge: '#ffd98a', glow: '#ffd98a', pad: '#22b8a8', prop: '#2c3a40', rock: '#5a4a52', accent: '#f0b24a',
  deckRough: 0.42, deckMetal: 0.4, deckMirror: 0.6,
  ambient: { color: '#ffe2b0', size: 0.16, count: 500, drift: [0.4, 0.2, 0.3], twinkle: 1, glow: 1.6, box: 170 },
  ui: '#10262b', ink: '#fbefd8', on: '#231300',
},
  pulsar: {
  top: '#04020e', mid: '#0d0628', hor: '#2c0d4c', low: '#0b0420', sun: '#dfe0ff', sunDir: [0.1, 0.5, -0.86], sunK: 2.2, amb: 0.9, skyFill: '#5a4ac0', groundFill: '#8a2a90',
  stars: 1.3, band: 0.5, neb: 0.5, nebc: '#7a1f9c', nebc2: '#1c55c8', haze: 0.1, disc: 0, fog: 0.00012, fogc: '#1a0a38', envK: 1.15, expo: 1, rays: 0, glowK: 1.1, posterSky: '#7a2aa0',
  track: '#0a0716', edge: '#b88aff', glow: '#a66bff', pad: '#45f0ff', prop: '#2a2340', rock: '#33294e', deckMirror: 0.8, deckRough: 0.18, deckMetal: 0.45, deckGlint: 1, accent: '#ff5fd2', streak: '#dcc8ff',
  ambient: { color: '#d9b8ff', size: 0.13, count: 460, drift: [0.5, 0.1, 0.4], twinkle: 1, glow: 2, box: 160 },
  ui: '#1d1040', ink: '#f6efff', on: '#23001a',
},
  horizon: {
  top: '#020308', mid: '#05060d', hor: '#150b0a', low: '#040306', sun: '#ffd9ae', sunDir: [0, 0.3, -0.95], sunK: 2.6, amb: 0.9, skyFill: '#1c2a44', groundFill: '#9a4416',
  stars: 1.25, band: 0, neb: 0, haze: 0, disc: 0, fog: 0.00016, fogc: '#2a1208', fogY: 20, fogH: 0.006, envK: 1, expo: 1,
  track: '#0b0c12', edge: '#8fe4ff', glow: '#62d2ff', pad: '#45f2b4', prop: '#3c3a44', rock: '#4a4038', deckRough: 0.16, deckMetal: 0.55, deckMirror: 0.85,
  ambient: { color: '#ffb36b', size: 0.15, count: 420, drift: [0.4, -0.1, 0.3], twinkle: 1, glow: 2.2, box: 150 },
  ui: '#1b1118', ink: '#fdf3e6', accent: '#ff9a3c', on: '#1e0b00',
},
};
