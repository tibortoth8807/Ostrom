# Ostrom

A first-person shooter that runs in the browser: **5v5 team deathmatch against AI bots** in a container port at dusk.
Plain JavaScript and [Three.js](https://threejs.org), no build step, no game engine.

### ▶ [Play it in your browser](https://tibortoth8807.github.io/ostrom/)

Desktop with mouse and keyboard. Click the game once to capture the mouse.

## Screenshots

| | |
|---|---|
| ![Firefight between the containers](docs/screenshots/gameplay.png) | ![Aiming down sights](docs/screenshots/aim.png) |
| ![Main menu with the live bot match behind it](docs/screenshots/menu.png) | ![Scoreboard](docs/screenshots/scoreboard.png) |

![Top view of the map with team spawns and a real A* path](docs/map.png)

## Features

- **Team deathmatch:** you plus 4 bots (Blue) against 5 bots (Red). First to 30 kills or most kills after 6 minutes wins.
- **Bot AI:**
  - A* path finding on a navigation grid;
  - sight checks (field of view plus line of sight), reaction time, burst fire and strafing;
  - they turn towards attackers, share enemy sightings with their team and earn the UAV too;
  - three difficulty levels.
- **Weapons:**
  - carbine, shotgun and pistol, each with its own spread, recoil and damage falloff;
  - headshots, aim down sights;
  - a grenade that bounces off walls and is blocked by cover.
- **Movement:** walk, sprint, crouch, jump; crates let you climb onto containers.
- **HUD:**
  - minimap where enemies only show up when they fire;
  - killfeed, hitmarkers and damage direction indicators;
  - health that regenerates, scoreboard (Tab);
  - a 3-kill streak gives a UAV.
- **Graphics:**
  - image-based lighting from a procedural sky with clouds, soft shadows from a low evening sun;
  - procedural colour and normal maps (concrete slabs, corrugated containers, blocks, planks, water ripples);
  - post-processing: ambient occlusion (GTAO), bloom, colour grade and vignette;
  - animated soldiers (glTF, skeletal animation): idle, walk, run, shooting while moving and death, blended by speed and combat state, team-coloured;
  - low-poly weapon models in first person and in the soldiers' hands, with a red dot on the carbine;
  - container, crate, barrel and street light models fitted onto the collision boxes of the map;
  - bullet holes, dust and smoke, scorch marks, a container ship and gantry cranes in the background;
  - three quality levels with an automatic fallback when the frame rate drops.
- **Audio:** synthesized with the Web Audio API, with stereo panning and distance falloff. No audio files.

## Controls

| Input | Action |
|---|---|
| WASD | move |
| Shift | sprint |
| Space | jump |
| C | crouch |
| Left mouse | fire |
| Right mouse | aim down sights |
| 1 / 2 / 3, mouse wheel | switch weapon |
| R | reload |
| G | grenade |
| Tab | scoreboard |
| Esc | pause |

## Run locally

ES modules do not load from `file://`, so serve the folder:

```bash
python3 -m http.server 8080   # or: npm start
# open http://localhost:8080
```

## Tests

The game logic in `src/world.js` has no rendering or DOM dependencies, so it runs under Node:

```bash
npm test
```

The tests check that:
- every spawn is walkable;
- the map is point-symmetric (fair for both teams);
- A* connects every spawn pair and the whole open area;
- a bot following a path with physics actually arrives;
- line of sight is blocked by walls;
- a player can climb crate → container.

## Structure

```
index.html        HUD, menus, styles, import map for Three.js
src/world.js      map layout, collision, ray casts, line of sight, A* navigation
src/main.js       rendering, player controller, bot AI, weapons, effects, audio, HUD
test/             node:test suite for world.js
assets/           soldier, weapon and prop models (.glb, CC0, see CREDITS.md)
tools/            map image renderer, glTF → GLB converter, single-file bundler (dist/ostrom.html)
```

### How it works

- **Collision:** the world is a list of axis-aligned boxes. Characters are circles in the XZ plane that get pushed out of boxes taller than a step (0.45 m). The ground height is the highest box top under the feet.
- **Hitscan:**
  - shots are rays tested against the boxes with a slab test;
  - character hitboxes are an AABB for the body and a sphere for the head;
  - the nearest hit wins.
- **Navigation:**
  - a 1 m grid marks cells blocked by obstacles inflated by the character radius;
  - A* uses 8 directions with no corner cutting;
  - the path is then smoothed by skipping waypoints that are in a straight walkable line.
- **Models:** soldiers are cloned with `SkeletonUtils`, each with its own `AnimationMixer`; the animation is picked from speed and whether the bot has a target, with cross-fades. Hitboxes stay simple (box + head sphere) and do not depend on the animation. If a model fails to load, the game keeps the procedural version.
- **Rendering:**
  - one directional light with soft shadows, a shader gradient sky and fog;
  - the weapon is drawn in a second scene after clearing the depth buffer, so it never clips into walls.

## GitHub Pages

Go to **Settings → Pages → Source: GitHub Actions**. The workflow runs the tests on every push and deploys `main`.

`docs/map.png` is generated from the map data in `src/world.js` by `python3 tools/render_map.py`, so it always matches the real layout.

## License

Code: MIT. 3D models: CC0 by Quaternius, see [CREDITS.md](CREDITS.md). Everything else is original.
