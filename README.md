# Skyverse

Three heroes, one city: fly, swing or smash your way through every ring. Built with Vite and three.js.

**Play: https://gameverse-ai.github.io/skyverse/**

Every push to `main` tests, builds and publishes the game.

## Build

```
npm install
npm run build
```

The finished site is in `dist/`. Serve that folder with any static web server, for example:

```
npx serve dist
```

(Opening `dist/index.html` straight from the disk may not work because browsers block module scripts on `file://`.)

## Controls

Click the game once to capture the mouse; moving it then turns the camera until you press **Esc** (which also opens the menu).
Tap **Space** (or click) to jump, hold **Space** to fly. While flying, **W** goes where you look, **E** rises, **Q** dives,
**Shift** is super speed. **F** faces the next ring, **R** restarts. On phones a joystick and buttons appear.

## Cinematic version

The renderer in `src/cine/` adds volumetric clouds, city-wide sun shadows, haze, light beams, motion blur,
a film-style finish and a short opening sequence (any key or click skips it).
Techniques are adapted from Michael Heina's MIT-licensed
[threejs-cinematic-skill-for-agents](https://github.com/michaelheina/threejs-cinematic-skill-for-agents).

- Sky and graphics quality (High / Auto / Low) are in the pause menu.

## Street life version (v3)

- Pick up cars and people: `G` picks up and puts down, `T` or right-click throws. On a phone: GRAB and THROW.
- Physics: cars tumble, crash, skid, float for a few seconds and then sink. People who fall open a parachute and walk off.
- Look: painted walls, dressed windows, named shops, moving shadows, wet streets and a river that reflect the real city.
- Code: `src/street/` (cars, people, carrying, rigid body, signs) and `src/cine/` (facade, ground, dynShadow, mirror, particles, nearSet).

## Heroes and breakable walls (v4)

- Three heroes, keys `1` `2` `3` or Menu > Change hero: **Sky Guard** flies, **Kite** swings on light-lines and climbs walls, **Quarry** leaps and smashes.
- `X` is punch / zip / smash. Boosting (Sky Guard) or charging with Shift (Quarry) goes through walls; hard-thrown cars do too.
- Everything that moves goes through `src/world/solids.js`. Broken buildings: `damage.js` (which cells are gone), `ruins.js` (how it looks), `wrecking.js` (rubble, dust, noise).
- Hero settings (speed, strength, colours) are in `src/heroes/roster.js`.
- Tests: `node --test tests/*.test.mjs`

## Credits

[three.js](https://threejs.org/) (MIT) and the Barlow fonts (SIL Open Font License).
