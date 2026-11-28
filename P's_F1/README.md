# P's F1 — 2026 Formula 1 on the real Zandvoort layout

One 2026-regulation F1 car (mesh from `F1_2026_Car_3D_Model.glb`, livery baked to vertex colours), rear-wheel drive,
768 kg dry, 8-speed gearbox, V6 ICE (~400 kW) + MGU-K (280 kW, 350 kW in Overtake), 4 MJ battery that drains on deployment and
recharges under braking / lift-off, active aero (X-mode low drag on straights, Z-mode downforce in corners), wheel-slip traction control. WebGPU; the circuit is the real Zandvoort centreline (4.3 km, from the TUMFTM racetrack-database that ships
inside JoltPhysics `Assets/Racetracks`, LGPL-3.0 — see `docs/ZANDVOORT-LICENSE-LGPL3.txt`). Elevation and banking are approximated.
Based on the F2 Circuit project (itself based on https://github.com/viktorkav/uno-com-escada, PolyForm Noncommercial 1.0.0, see `LICENSE.md`).

**Keys:** W/S throttle/brake · A/D steer · Q down / E up (G = auto) · Space/Shift = Overtake (MGU-K boost) · T traction control · C camera · R reset.
**HUD:** compact speed, gear, RPM and lap timing. Press Esc for Display settings, N for the minimap, I for engineering telemetry and H for performance stats.

Set **Steering sensitivity** and **Graphics** under **Esc ? Display settings**. The pit lane is open for driving through the marked entry and exit. Graphics changes take effect on reload.

Hold the brake for 0.7 seconds at a stop to select reverse. At a stop in reverse, release the brake and press the accelerator to go forward. Steering lock is independent of speed. T toggles traction control.

### Home and Car Test

Choose **Drive** on Home to start at Zandvoort. **Car Test** runs a stationary
engine preview with a throttle slider, live tachometer and an automatic RPM
sweep. Switch between Cockpit and Trackside to compare the two audio mixes.
Select **Home** or press Esc to stop the preview. In a driving session,
**Esc** opens the pause menu with a **Home** button and enables the free camera.
Drag to look, right-drag or Shift-drag to pan, scroll to move, and use WASD to fly.
Use Q and E to move vertically and hold Shift to fly faster. Esc resumes the
original driving camera. The car and lap clock stay frozen while inspecting.

The test uses the same real-time audio engine as driving. Its sound is
synthesized from a six-cylinder firing cycle with load-dependent exhaust
harmonics, turbo spool and shift transients. Use the Honda dyno reference link in Car Test to hear the actual 2026 power unit. Game audio is a synthesized approximation.

### Headless physics tests (no GPU needed)
```bash
node tools/validate-car-test.mjs # Home, Car Test and audio at 44.1/48 kHz
node tools/validate-geometry.mjs # cockpit sightlines and pavement clearance
node tools/validate-physics.mjs # acceptance scenarios A?I and fixed-step regression
node tools/perf.mjs   # 0-100/200/300, 300→0 braking, skidpad @100..300 km/h
node tools/pad.mjs    # steady-state lateral g on flat asphalt (TC=0 to disable traction control)
node tools/sim.mjs 2  # AI drives 2 laps of the circuit
node tools/turnin.mjs # step-steer response, keyboard and pad, 60..300 km/h
```
See [Vehicle dynamics](docs/VEHICLE-PHYSICS.md) for the steering audit, physics model, estimated parameters and measured validation results.

## Quick start (Windows)

1. Unzip anywhere.
2. Double-click **`run.bat`**.

That one script does everything:

- `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` (process scope only,
  so the companion `run.ps1` can run without changing system settings)
- finds a suitable Python 3.9+ (version switching: `run.bat 3.11`,
  `run.bat --python="C:\Python311\python.exe"`, or `%PYTHON%` / `%PYTHON_VERSION%`)
- bootstraps `pip`, installs `requirements.txt`, then updates packages
  (`pip install --upgrade -r requirements.txt`)
- runs `tools/check.py`
- starts the local server and opens the game in your browser

Useful flags:

```bat
run.bat 3.11                     :: force Python 3.11 (via py launcher)
run.bat --python=C:\Python311\python.exe
run.bat --port=8080              :: serve on another port
run.bat --no-browser             :: don't auto-open the browser
run.bat --skip-update            :: don't upgrade packages this run
run.bat --skip-check             :: skip the env check
```

PowerShell equivalent:

```powershell
powershell -ExecutionPolicy Bypass -File .\run.ps1
# or:  .\run.ps1 -Python 3.11 -Port 8080
```

macOS / Linux:

```bash
chmod +x run.sh && ./run.sh
```

Manual (any OS, no scripts):

```bash
python -m pip install -r requirements.txt
python tools/check.py
python tools/serve.py            # then open http://localhost:8000/index.html
```

## Requirements

- **OS:** Windows 10/11 (run.bat), macOS / Linux (run.sh), or anything with Python.
- **Python:** 3.9+ (3.11 recommended; see `.python-version`). Only the stdlib is
  needed to play — `requirements.txt` is intentionally dependency-free.
- **Browser:** Chrome or Edge on a computer, with WebGPU. Wait a few seconds
  while the circuit builds, then press **Start**.
- **Node.js 18+ (optional):** only needed to rebuild `index.html` from `source/`.
  Playing the bundled `index.html` needs no Node.

## Controls

| Action | Keyboard | Gamepad |
|---|---|---|
| Throttle | W / Up | Right trigger |
| Brake / hold at a stop to reverse | S / Down | Left trigger |
| Steer | A D / Left Right | Left stick |
| ERS boost (+18 % torque, drains the battery) | Shift / Space | A |
| Upshift / downshift (switches to manual) | E / Q | RB / LB |
| Back to automatic gearbox | G | — |
| Traction control on/off | T | — |
| Camera: chase · T-cam · TV · cockpit | C | Y |
| Look back (hold) | V | B |
| Back to track | R | X |
| Menu / pause | Esc | Start |
| Mute / perf stats | M / H | — |

The eight-speed gearbox starts in automatic mode. The paddles select manual mode and downshifts that would over-rev the engine are refused. The steering rack has a fixed mechanical lock at every speed. Tyre grip determines the turning response. The ERS system deploys axle torque and recovers energy under braking and lift-off.

## Car model

`python tools/blend2car.py path/to/Formula_2_Car_High_Poly.blend` rewrites `source/js/30_car_f2_data.js` (needs numpy; reads the
.blend directly, no Blender). Then `python tools/build.py --min` rebuilds `index.html`. Livery colours: `source/js/30_car_d_main.js`.

## What's inside

```text
uno-with-ladder/
  index.html            # the game - single-file bundle, just open or serve it
  run.bat               # Windows launcher (checks + installs + updates + serves)
  run.ps1               # PowerShell launcher (same, native)
  run.sh                # macOS/Linux launcher
  requirements.txt      # runtime deps (stdlib-only on purpose)
  .python-version       # suggested Python (pyenv / switchers)
  tools/
    serve.py            # local server with COOP/COEP (enables fast worker boot)
    check.py            # environment checker
    build.py            # rebuild wrapper around source/build.mjs
  source/               # readable game source (js/ + wgsl/ + shell.html + build.mjs)
  perchance/
    main.pjs            # Perchance $meta for the web version
    index-fragment.html # Perchance body-fragment version of the game page
  LICENSE.md            # PolyForm Noncommercial 1.0.0 + attribution
```

Direct file open (`file://`) also works, but the local server is recommended:
it sends `Cross-Origin-Opener-Policy` / `Cross-Origin-Embedder-Policy` so the
multi-worker fast boot path (SharedArrayBuffer) activates. Without them the
game still runs via its synchronous fallback, just slower to load.

## Rebuild after editing the source

```bash
node source/build.mjs --src source --out index.html
# or:  python tools/build.py
# minified: python tools/build.py --min
```

`source/js/*.js` files are concatenated in filename order; `source/wgsl/*.wgsl`
files become the `WGSL` bundle; both are injected into `source/shell.html`.

## Troubleshooting

- **"No working Python found"** — install Python 3.11 from python.org (tick
  *Add python.exe to PATH* + *py launcher*), then re-run `run.bat`.
- **Wrong Python picked** — `run.bat 3.11` or set `%PYTHON%` to the full path
  of `python.exe`.
- **WebGPU error / black screen** — use Chrome/Edge desktop, update the GPU
  driver, and avoid Firefox/Safari for this title. `chrome://gpu` should show
  WebGPU as *Hardware accelerated*.
- **Port busy / wrong page loads** — if port 8000 is already used by another
  app, the server picks a free port automatically and prints its URL — always
  open the exact URL from the black window (e.g. `http://localhost:8001/index.html`),
  never a guessed one. Or force one: `run.bat --port=8080`.
- **Slow first load (~10 s on software rendering)** — normal; the circuit,
  car, terrain and vegetation are generated in code. Real GPUs take seconds.
