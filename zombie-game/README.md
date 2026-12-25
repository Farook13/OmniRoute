# 🧟 Zombie Shinu — Zombie Survival

A realistic 3D first-person zombie survival game that runs entirely in the
browser — **zero external assets, zero CDNs**. Every texture, sound, model and
effect is generated procedurally at runtime.

![status](https://img.shields.io/badge/status-playable-green)

## ▶ Run

```bash
cd zombie-game
node server.js          # → http://localhost:3000
```

Any static file server works — the only requirement is that ES modules are
served with a JavaScript MIME type. Three.js is vendored in `lib/`.

Open in a **desktop browser** (mouse + keyboard required), press **DEPLOY**.

## 🎮 Controls

| Input | Action |
|---|---|
| `W A S D` | Move |
| Mouse | Aim |
| `LMB` | Fire |
| `RMB` | Focus aim (ADS) |
| `R` | Reload |
| `1 2 3 4` / wheel | Switch weapon |
| `Shift` | Sprint (uses stamina) |
| `Ctrl` / `C` | Crouch |
| `Space` | Jump |
| `F` | Melee |
| `Esc` | Pause |

If pointer lock is blocked (embedded preview frames), the game automatically
falls back to free-look aiming. You can force that mode with `?nolock=1`.

### 📱 Mobile (touch)

Play in **landscape** on any phone or tablet — touch controls appear
automatically on coarse-pointer devices:

| Input | Action |
|---|---|
| Left thumb | Virtual joystick — move; push to the edge to **sprint** |
| Right thumb | Drag to look |
| 🔴 | Hold to fire |
| ◎ | Aim down sights (toggle) |
| ▲ / ▼ | Jump / crouch |
| `R` / `+` | Reload / melee |
| `1 2 3 4` pills | Quick weapon switch |
| `‖` | Pause |

Portrait orientation shows a "rotate your device" hint. On touch devices the
engine disables antialiasing and caps pixel ratio to keep the frame rate up.

### 🤖 Android APK

A ready-to-install build lives at **`dist/zombie-shinu.apk`** (~270 KB, fully
offline — the game is bundled inside as WebView assets):

```bash
adb install dist/zombie-shinu.apk        # or copy the file to your phone
```

On the phone: open the file → allow "install unknown apps" for your file
manager → install → tap **Zombie Shinu**. It locks to landscape and opens the
same touch-controls game. No network access is required at runtime.

Rebuild it any time (no Android SDK needed — the APK is assembled and
v1-signed by pure Python + openssl):

```bash
python3 -m venv .apkenv && .apkenv/bin/pip install cryptography pyaxmlparser
.apkenv/bin/python zombie-game/tools/apk/build.py
```

The pipeline (`tools/apk/`): esbuild bundles the game into a classic script
→ `axml.py` writes a binary `AndroidManifest.xml` → `dex.py` emits a
`classes.dex` with a one-class WebView launcher activity → `signer.py`
produces the JAR signature (`META-INF`). `targetSdkVersion` is 28 so
v1-only signing stays installable on current Android.

## 🕹 Gameplay

- **Waves of the undead** — walkers, sprinting runners, and tanky brutes from
  wave 5. Waves grow, and zombie HP/damage scale as you survive longer.
- **4 weapons** — M9 pistol and MP5 from the start; the 870 shotgun unlocks
  after wave 1, the AK-74 after wave 3. Weapon-specific headshot multipliers,
  damage falloff, spread, recoil and reload timing.
- **Hitzone damage** — headshots are lethal (2×+), legs stagger, bodies absorb.
- **Realistic feel** — weapon sway/bob, ADS, recoil, screen shake, sprint
  stamina, health regen delay, landing impact.
- **Scoring** — kill combos, headshot bonuses, wave-clear rewards.
- **Pickups** — ammo and health drop from the fallen.
- **Difficulty** — Rookie / Survivor / Nightmare (damage taken & spawn rate).

## 🌃 World

A foggy night town generated from a seed: ruined buildings with lit windows,
wrecked cars, flickering streetlights, burning barrels, a campfire safe zone,
dead trees, a warehouse and distant hills — all under a moonlit, starry sky.

## 🔧 Architecture

```
zombie-game/
├── index.html          # shell: canvas, HUD, menus
├── style.css           # HUD & menu styling
├── server.js           # zero-dependency static server
├── lib/                # vendored three.js r188 (+ addons)
└── src/
    ├── main.js         # bootstrap, state machine, game loop
    ├── config.js       # all tuning (weapons, zombies, waves, difficulty)
    ├── world/          # World.js (geometry, lights, colliders)
    │   └── textures.js # procedural canvas textures
    ├── player/         # Player.js (FPS controller), Weapons.js (viewmodels, hitscan)
    ├── entities/       # Zombie.js (models, animation, AI, manager)
    ├── systems/        # WaveDirector.js, Pickups.js
    ├── fx/             # Effects.js (particles, tracers, decals, muzzle flash)
    ├── audio/          # AudioSystem.js (all sounds synthesized via WebAudio)
    └── ui/UI.js        # HUD bindings
```

**Design notes**

- Zombies are box-person rigs with procedural walk/attack/stagger/death
  animation — no skeletal assets needed.
- Bullet impacts are hitscan raycasts against per-zombie hitboxes (head /
  body / legs) plus AABB world collision.
- All audio (gunshots, groans, ambience, reverb) is synthesized with
  oscillators and noise buffers; zombie groans are HRTF-panned in 3D.
- Lighting: cold moon key + hemisphere fill, warm point lights for fires and
  lamps, a dedicated viewmodel fill light so weapons read at night.

## ✅ Tests

```bash
node test/check.mjs     # import-checks every module (DOM stubbed)
node test/smoke.mjs     # headless gameplay simulation: shooting, waves,
                        # pickups, reload, unlocks, damage, death, LOS
```

`test/shots/` (git-ignored) holds screenshots captured by the automated
Chromium end-to-end run (boot → menu → deploy → combat → pause → game over).

## 📦 Tech

- [three.js](https://threejs.org) r188 (vendored, MIT)
- Vanilla ES modules — no build step, no framework, no dependencies.
