# P's F1 vehicle dynamics

## Audit

The game uses its own JavaScript vehicle solver. WebGPU draws the car and circuit. The original physics used planar chassis translation and yaw, four sampled contact patches, and a 120 Hz fixed step. It calculated lateral slip and tyre force at the four patches. It generated longitudinal force directly from requested engine and brake torque, then interpolated wheel speed toward road speed. Apparent body pitch, roll and heave followed filtered targets. Barrier collisions reflected centre-of-mass velocity and separately adjusted yaw.

At 300 km/h the original formula reduced centre steering lock from 19.5 degrees to 2.8 degrees. A full keyboard command could take about 0.93 s to reach that reduced lock. The tyre model simultaneously reduced force on grass and gravel, and allocation to propulsion or braking could sharply reduce available lateral force. The code had no off-track steering switch. Those limits explain the weak response, particularly on a low-grip surface, with additional yaw effects if the car struck a barrier.

## Live calculation

1. Keyboard, gamepad, AI and recorded input use the same rack. The steering-wheel limit and steering ratio determine mechanical lock. The rack has separate application and return rates. Ackermann geometry gives each front wheel its own angle.
2. The solver calculates contact-point velocity from chassis translation and yaw. It resolves velocity in each wheel's frame to calculate slip angle and ratio. Lateral force uses a nonlinear curve with a falling tail. Longitudinal force uses the solved wheel speed with drive torque, brake torque, rolling resistance and tyre reaction. Independent surface friction coefficients, load sensitivity and a combined-slip ellipse bound both forces.
3. Engine torque comes from a speed-dependent interpolated curve. Engine inertia and a torque-limited clutch couple crankshaft speed to the gearbox and driven wheels. The rear differential distributes torque and resists speed difference. Automatic and manual shifts operate through the clutch. Traction control monitors rear slip. Brake pressure and wheel-specific ABS modulation act on wheel torque. Hybrid power and regeneration use axle work and battery efficiency.
4. The sprung body has heave, pitch and roll inertia. Four wheel masses move vertically on spring-damper suspensions with travel stops and anti-roll stiffness. Unilateral compliant tyre springs react against sampled terrain. The chassis integrates contact forces, their moments, gravity and air loads. Suspension response generates load transfer.
5. Relative airspeed determines drag and downforce. Front and rear downforce enter at their respective axles. The configurable drag height gives a pitch and roll moment when drag acts above the centre of gravity.
6. Zandvoort's surface query runs at each tyre on every step. Asphalt, kerb, grass, gravel, rough ground, pit lane and concrete have individual grip, rolling resistance and height roughness. A rail impact uses the corner contact velocity and effective mass to solve normal and tangential impulses.
7. The solver takes 120 steps per simulated second. The visual body and wheel states interpolate between steps. The app caps an unusually long frame's elapsed time to 50 ms to bound catch-up after a stall. In the regression test, identical input at 30, 60 and 144 render frames per second produced identical state.

The engineering coordinate system is X forward, Y left and Z up. The existing engine uses forward/right body-plane signs and X/Z world ground coordinates. Engineering telemetry converts those signs. All force and motion equations use SI. RPM enters only through conversion from shaft angular speed and the configured engine curve.

## Calibration and model limits

Vehicle values live in `VP` and material values in `SURFACE`, both in `source/js/40_vehicle.js`. Wheelbase, track width and radius follow the supplied car model. Vehicle mass and the basic aero and hybrid configuration follow the original project's targets. The centre of gravity, inertia, torque curve, aero coefficients, tyre forces, brake capacity, suspension properties, differential and surface profiles are provisional estimates. No measured tyre curves, suspension data, wind-tunnel data or vehicle telemetry were supplied.

| Calibration group | Main effect |
| --- | --- |
| Mass, CG position, yaw/pitch/roll inertia | Transient response, static axle loading and weight transfer |
| Tyre stiffness, peak and sliding grip, load sensitivity | Turn-in, combined grip, braking limits and balance |
| Spring, damper, anti-roll and vertical tyre rates | Wheel load after bumps, pitch and roll response, contact loss |
| Torque curve, clutch, gears and differential | Launch, shift transients and inside-wheel spin |
| Brake torque, bias and ABS | Lock threshold and stopping behaviour |
| Aero area coefficients and balance | High-speed drag, axle loads and cornering grip |
| Surface friction, rolling resistance and roughness | Off-track response and mixed-surface recovery |

This is a heightfield vehicle model with planar road-plane dynamics and coupled small-angle heave, pitch and roll. It uses a single vertical contact sample per tyre and a planar guardrail solver. The model supports wheel unloading and regaining contact. It does not solve rollover, chassis floor contact, full multibody suspension linkage kinematics or deformation. Temperature, wear and wet-weather calibration are outside this implementation.

The longitudinal contact step solves the wheel reaction implicitly with a fixed iteration bound. Reference speed has a tunable positive minimum to regularise slip at standstill and in reverse. Vertical tyre compliance is unilateral and the wheel's vertical step uses implicit spring and damper terms. The mechanical brake reaction can hold wheel speed at zero and cannot drive it through zero. A bounded friction impulse prevents the rails from applying unlimited tangential force. These bounds represent physical constraints or numerical regularisation.

## Reproducing the checks

From the project directory, use Node.js to run:

```text
node tools/validate-physics.mjs
node tools/perf.mjs
node tools/turnin.mjs
node tools/sim.mjs 1
```

| Scenario | Headless result |
| --- | --- |
| Step steer at 40, 140 and 300 km/h | Ackermann angles, tyre force signs and positive yaw in the commanded direction |
| 65, 125 and 190 m skidpads | Measured radii of 65.1, 125.2 and 190.5 m |
| Understeer | Front friction use reached 97 percent and yaw fell below the low-slip geometric prediction |
| Oversteer | A rear-axle grip drop saturated the rear tyres and increased yaw rate |
| Braking | Asphalt 100 and 200 km/h stops measured 20.6 and 58.5 m. Grass and gravel 200 km/h stops measured 116.6 and 123.0 m. The test ends below 0.4 m/s. |
| Combined braking and steering | The full friction ellipse held at every checked wheel and step |
| Traction and shifts | A low-grip launch produced wheelspin, followed by acceleration and upshifts after returning to asphalt |
| Off-track recovery | Per-wheel material transitions were exercised on Zandvoort. All four tyres regained asphalt after steering and pedal inputs on grass. |
| Collision recovery | A corner impact changed linear and angular velocity. Steering and drive torque remained available. |
| Complete Zandvoort lap | AI completed 4.304 km in 97.32 s and reached 268 km/h, with zero wall hits and off-track steps. |

These are simulator measurements, with provisional tyres and terrain parameters. The cockpit composition and GPU presentation were not visually verified in a live browser during this change.

## Driving interface

The default driving view shows speed, gear, engine speed, a compact tachometer, lap timing and shift warnings near an edge. Cockpit instruments sit in the lower left. External-camera instruments sit in the lower right. The cockpit eye is attached to the chassis at a slightly raised position compared with the original.

Open **Esc ? Display settings** to control the driving HUD, minimap, performance statistics, cockpit tachometer and engineering mode. Engineering mode has individual controls for chassis and steering, tyres, powertrain, aero and force vectors. **I** toggles engineering telemetry, **N** toggles the minimap, and **H** toggles frame statistics. Display settings are stored by the browser. The cockpit tachometer setting controls the digital instrument. The supplied cockpit geometry belongs to the single baked body mesh.

## Driving and cockpit update

Open **Esc ? Display settings** for steering sensitivity and graphics. Steering sensitivity ranges from 0 to 100 and defaults to 50. It controls how fast the keyboard moves the rack and how much the gamepad responds near centre. The rack has an estimated centre lock of 24.1 degrees. Ackermann geometry gives the inside front wheel about 26.5 degrees and the outside about 22.1 degrees at full lock. The angle remains available at every speed, with tyre grip limiting cornering. Q downshifts and E upshifts. Gamepad LB and RB remain downshift and upshift.

The low-drag aero setting now gives a sustained flat-asphalt speed of 327 km/h in the 60-second acceleration benchmark. The same run reached 100 km/h in 2.14 s and 300 km/h in 7.54 s. These values are simulator results. The supplied technical regulation PDF gives a maximum wheelbase of 3,400 mm, six cylinders in a 90-degree V and a 350 kW ERS-K power limit. The regulation's clearance-at-lock language does not prescribe a full-lock angle. It was used as a technical reference alongside the supplied 2026 GLB and Jolt's Zandvoort source. The original baked car mesh remains the basis of the cockpit and wheel geometry. The local resource folder contains no verified period engine recordings, so the engine uses a synthesised six-cylinder firing sequence, turbo tone and a closer, louder cockpit mix.

The pit entry and exit share a continuous paved surface. The pit wall has two collision faces, and the garage facade replaces the invisible limit across the pit lane. Decorative cones were removed from the merge. The headless test drove the entry, garage straight and exit and recorded no hits. A shallow wall graze at approximately 100 km/h kept its heading within about eight net degrees and preserved most of its speed. A steeper corner impact can still rotate the car. Impulse severity drives camera shake, a short dust and spark effect, and the impact sound. There is no damage or repair system.

Balanced graphics is the default. Performance, Balanced and High limit internal resolution to roughly 720p, 1080p and 1440p pixel budgets at 16:9, subject to the display's resolution. Reload after changing the preset. Performance favours a 60 FPS render cadence on high-refresh displays, and the GPU warm-up selects the default cadence for the other presets. Physics still runs at 120 Hz. The built-in graphics timer is available with H. Actual FPS, live cockpit composition and subjective audio quality were not verified on the user's hardware.

## Zandvoort geometry and driving calibration

The grandstand, signs and pit buildings are now positioned in Zandvoort track coordinates. Their old straight-line transform used the previous fictional circuit as its origin. The paddock also overlapped a different section of Zandvoort. Trucks, tents and floodlights whose footprints are too close to any part of the race surface are omitted. The clearance test samples the built scenery mesh around the entire lap, and the cockpit test raycasts the centre view and nearby directions against the baked body mesh.

The cockpit eye sits ahead of the portion of the body that blocked the view. The wheel sits lower in the picture, and the T-cam is above the rear bodywork. Grip-aware steering with rear-slip countersteer is enabled by default. T toggles it together with traction control. The keyboard and pad still use the saved 0?100 response setting. Mechanical steering wheel travel is 240 degrees lock-to-lock and stays available at low speed for tight turns. Holding the brake keeps the current gear at a stop. Q selects reverse from first while stationary.

| Metric | Simulator measurement or setting |
| --- | --- |
| Car and driver mass | 768 kg, excluding fuel |
| Steering wheel travel | 240 degrees lock-to-lock |
| 0 to 100 / 200 / 300 km/h | 2.48 / 4.67 / 10.82 s |
| Low-drag straight line | 351 km/h at 60 s |
| Peak launch acceleration | 1.83 g |
| Peak high-speed skidpad result | 4.52 g in the 300 km/h start case |
| 200 km/h braking on asphalt | 64.6 m in 2.42 s in the standard brake test. A separate run starting in low-drag mode with a partially charged battery measured 67.5 m in 2.47 s. |
| 300 km/h braking | 3.42 s with a 3.14 g simulated peak |
| Pedal force | 88 kgf at full travel |
| Carbon disc model | 400 C starting condition, 752 C hottest measured disc after the 300 km/h stop, fade starts over 1,000 C |
| Hybrid power | Approximately 405 kW peak ICE and 350 kW rated electric boost, about 1,010 hp combined rated capacity. Electrical deployment varies with speed, battery state and traction. |
| Rear brake-by-wire | Regeneration replaces a share of rear hydraulic torque capped at 20 percent. The harvest budget is 8.5 MJ per lap, subject to state of charge and available braking. |

The calibration targets supplied in chat describe 2026 performance. This build has low-drag straight-line aero, brake blending and a recovery limit. The 30 percent downforce, 55 percent drag and three-second lap-time comparisons require a previous-generation reference car and equivalent lap conditions. This build does not contain that comparator. The supplied metrics.md and metrics1.md contained analytics JavaScript. Searches in both found no relevant vehicle calibration terms. Geometry was checked without WebGPU, so live rendering and frame rate are still unverified.
