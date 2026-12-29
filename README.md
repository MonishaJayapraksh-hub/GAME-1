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

| Action | Keys / Input |
| :--- | :--- |
| Start from title screen | `Enter`, `Space`, or **Enter Station** |
| Pressurize station | `W` / `↑` |
| Vent release valve | `S` / `↓`, `Space`, or click & hold the red valve wheel |
| Dampen / open fjord intake | `A` / `D` or `←` / `→` |
| Pause / Resume | `P` or `Esc` |
| Reset station | `R` |
| Toggle procedural audio | `M` or **Audio** button |
| Toggle debug overlay | `` ` `` or `F3` |
