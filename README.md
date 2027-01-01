# Slingshot

A multiplayer space racing game for the browser: fifteen ships, twenty worlds (the Sun and every planet
from Mercury to Pluto among them), routes that link them at light speed, stretches of free flight, and power-ups.

**Play it:** https://bhuvan849.github.io/slingshot-v2/

- Race the computer's pilots, anyone else who has the page open (the open grid), or friends on a private grid:
  press "Make a private grid" in the game and send them the link it copies.
- Racing with other people links your browsers directly to each other, so pilots racing together can see each
  other's network addresses.
- Controls: arrow keys or WASD, Shift to drift, Space to use an item, V to change the camera, C to look back,
  drag on the picture to look around.
  The Guide (top of the menu, the race menu and Settings) has every control, move,
  item and power for a laptop, a phone and a gamepad. It lives in `js/guide.js`.
- Story: the Long Race, 43 missions in nine chapters, from Earth to the edge of space and back, with choices that are remembered. Races, escapes, chases, runs against
  the clock and eight bosses. Beating a boss wins the ultimate form of its ship. Scenes and radio calls can be skipped.
- Ships: three from the start, six won in cups and six won only in the story (Magpie, Caravel, Gemini, Lamplighter, Echo, Dawn). The Ship
  panel keeps the three kinds apart and shows any of them on the stage, won or not. Which mission wins which ship is TALES in js/career.js; the hulls
  are in js/hulls.js.
- Handling: Brake with Left or Right opens one air brake, for tight turns at speed. Drift in the air rolls the ship; land after a full roll for a
  boost. Ride a ship's wake for a moment, then pull out beside it, and the slingshot throws you past.
- Every world's road is made of something of its own: hexagons, tread plate, cracked ice, cooling lava, glass over the stars (js/world/roads.js).
  On worlds with a sky the race runs from day into night, or out of it (HOURS in js/world/weather.js).
  After dark, towns, windows and balloons light up (js/world/night.js; `uNight` in any surface shader says how dark it is, 0 to 1).
- Land, rocks and metal are tiles painted once by the graphics chip (js/world/tiles.js): moon dust, cracked slabs, sand ripples, snow, grass, moss, rock, plating.
- Ultimate forms: every ship has one. Drift, draft and pass to fill the ring beside your speed, then press F (or tap the ring).
  While the form is on, press again for its power: fire, a ram, drones, a gravity well, a tidal wave, a blink, a shock wave, slowed time and seven more.
  In an ultimate race, chosen under Rules, every ship keeps its form from start to finish.
  Time trials are flown without them, and a lap flown partly in a form wins no medal.
- Graphics: Low, Medium, High, Ultra or Auto, under Settings. Every level except Ultra draws a little smaller than the screen and enlarges
  the picture along its edges; heavy moments are drawn smaller still, so the race stays smooth. The speed test there shows how a device keeps up.
- So is a phone's on Medium and up, unless the speed test finds the plain way quicker there. Whatever may appear in a race is drawn once beforehand, tiny and off
  screen (`rehearse` in js/post.js), because phones stop for a moment the first time anything new is drawn.
  The road's reflections are drawn for every second picture only, and the last ones moved along in between (`carry` in js/world/world.js). Ultra draws them every time.
- What is painted once (skies, planets, tiles) is made ready beside everything else (`painters` in js/world/world.js), in an empty scene, because the world's
  lights would make it another shader. Its loops count with a number from outside (`uO`): a driver that knows the number writes the loop out in full, and then takes seconds.
- Menus are drawn 30 times a second when nobody has touched them for a few seconds, 15 after two minutes. Graphics has a ten-minute speed test for warm devices.
- All trails are one mesh and all spray is another (js/fx.js): every separate thing drawn costs time in the game's own code, above all on phones.
- On a computer the picture is gathered over several frames from few pixels (js/taa.js), then enlarged along its edges. Skies, planets and moons are
  painted once per world, when it is made, and then only looked at (js/world/sky.js); `band`, `neb`, `nebc`, `cloud` and `skySeed` in js/world/looks.js shape
  them, and an optional `grade: { k, v, dark, lite }` there sets a world's contrast and colours. In shaders, a picture read inside an `if` must use
  `textureLod` or `textureGrad`: a plain `texture2D` there makes the graphics chip run both sides of the `if`.
- Battles (under Rules) and the second half of the story have shooting: hold J, Q or Space. The lamp aims itself and runs hot; six points of armour
  come back with time. The Hush, their great ones and the hauler are in js/combat.js.
- Weather comes and goes during a race: rain, storms, dust, snow, meteors, an eclipse. It never changes how a ship handles.
- Cups (in the Story panel): six cups, each a run of races against the same five rivals. Finish one in the top three to win a ship and open
  the next. The last one wins the Monarch.
- Every track has a bronze, a silver and a gold lap time. Medals earn new paint: matt, chrome, aurora.
- Time trial (under Rules) is you against the clock, with your best lap beside you as a ghost. Progress, lap times and
  ghosts are kept in your own browser.
- The menu shows your ship, the track and Start. Story, Track, Ship and Rules each open a panel of their own; Friends is at
  the top. Everything else is in Settings, which is also in the race menu: graphics, sound, full screen, camera view and Motion
  (Reduced turns off shake, blur and most of the lens movement).
- Graphics has five presets: Auto, Low, Medium, High and Ultra. Auto tests the device once, picks a level to suit and
  keeps the frame rate up from there; the others stay as you set them. You can switch in the middle of a race.
- After the first visit the game opens without a connection, and phones and computers can install it like an app.
  Pushing changes needs nothing extra: players get the new version on their next visit, or the one after.

- Each race opens with a fly-past of the course (press Space or tap to skip it when you race alone). After the finish
  you can watch a replay of the best moments, and photo mode, in the race menu or a replay, saves a picture.
- Every sound and all twenty tunes are original: the game's own code makes them when it starts, so there are no
  recordings or samples from anywhere else. Sound (in Settings) has separate volumes for
  music, effects and engines; M turns it all on or off.

Built with [three.js](https://threejs.org) and [Trystero](https://github.com/dmotz/trystero), both MIT licensed.
Fonts from Google Fonts.

Created by **Bhuvan**.
