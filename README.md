# Fjord Manometer

An HTML5 Canvas and JavaScript game environment featuring a Nordic coastal fjord and an interactive brass-and-glass hydro-pressure manometer station.

## Project Structure

```text
GAME 1/
├── index.html               # Entry point, canvas shell, HUD & overlays
├── styles.css               # Responsive viewport layout and Nordic brass/slate styling
├── README.md                # Project overview and controls
└── src/
    ├── config.js            # Palette, physics, fjord, and manometer tuning constants
    ├── core/
    │   ├── engine.js        # Fixed-timestep loop and DPR-aware canvas resize handler
    │   ├── input.js         # Unified keyboard, mouse, and touch input state
    │   └── audio.js         # Optional Web Audio procedural sea wind & steam valve hiss
    ├── world/
    │   ├── fjord.js         # Polar sky, aurora, snowy mountains, glaciers, icebergs, reflections, icy pier & buoy
    │   ├── manometer.js     # Twin-column U-tube manometer, brass dial, vent valve, stability & frost accents
    │   └── particles.js     # Drifting mist, multi-depth snowfall, coastal spray, steam vents & glass-tube bubbles
    ├── ui/
    │   └── hud.js           # DOM HUD readouts, overlays, and toggleable debug panel
    ├── game.js              # Game state coordinator (title / playing / paused)
    └── main.js              # Bootstraps the application on DOMContentLoaded
```

## Running the Project

No build step is required. All scripts use the `window.FjordManometer` namespace so you can open [index.html](index.html) directly in a browser, or serve the folder with any static HTTP server.

## Controls

| Action | Keyboard | Mouse / Touch |
| :--- | :--- | :--- |
| Start from title screen | `Enter` / `Space` | Click **Enter Station** |
| Pressurize (Pump) | `W` / `↑` | Click & hold **▲ PUMP** brass button (scroll wheel nudges pressure) |
| Vent release valve | `S` / `↓` / `Space` | Click & hold red valve wheel, drag up/down or scroll wheel to set trim |
| Clear valve trim | `C` | Scroll down over valve wheel |
| Dampen / open intake | `A` / `D`, `←` / `→`, or `1`/`2`/`3` presets | Click/drag **INTAKE** brass knob or scroll wheel |
| Fine precision mode | Hold `Shift` | Scroll wheel / gentle drag |
| Tap tanks / dial / glass tubes | — | Click **GLACIER**/**FLOE** tanks to slosh & bubble, dial to knock needle, U-tube columns to ripple |
| Pause / Resume | `P` or `Esc` | **Pause** button |
| Reset station | `R` | **Reset** button (in Pause menu) |
| Toggle procedural audio | `M` | **Audio** button |
| Toggle debug overlay | `` ` `` or `F3` | — |
