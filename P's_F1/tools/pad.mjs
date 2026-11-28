// Skidpad on infinite flat asphalt: slow steering ramp at constant speed -> max steady lateral g. node tools/pad.mjs
import fs from 'node:fs'; import vm from 'node:vm'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const J = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../source/js');
let code = ['00_math.js', '09_zandvoort.js', '10_track.js', '40_vehicle.js'].filter(f => fs.existsSync(path.join(J, f))).map(f => fs.readFileSync(path.join(J, f), 'utf8')).join('\n');
code += `
trackBuild(); vehicleReset(60, 0, 0);
groundQ = function (wi) { _gq[8] = 0; return 0; }; vehicleCollide = function () {};
const R0 = VP.R;
for (const kmh of [80, 120, 160, 200, 250, 300]) {
  vehicleReset(60, 0, 0); const v0 = kmh / 3.6; VEH.vx = v0; VEH.vy = 0; VEH.r = 0; VEH.omega.fill(v0 / VP.R); VEH.tc = +(process.env.TC ?? 1);
  let gi = 8; for (; gi > 1; gi--) if (v0 / VP.R * VP.gears[gi - 1] * 9.5493 < 13500) break; VEH.gear = gi; VEH.manual = 1;
  let t = 0, best = 0, bt = 0, spun = false;
  while (t < 12) { const u = Math.min(1, t / 10); VIN[2] = u; const v = Math.hypot(VEH.vx, VEH.vy); VIN[0] = v < v0 ? 1 : 0; VIN[1] = v > v0 + 3 ? 0.3 : 0; vehicleStep(K_PAD | K_PADS, true); t += PHYS_DT;
    const ay = Math.abs(VEH.ay) / 9.81; if (ay > best) { best = ay; bt = t; } if (Math.abs(VEH.vy) > 0.5 * Math.abs(VEH.vx)) { spun = true; break; } }
  console.log(('skidpad ' + kmh + ' km/h').padEnd(20), 'peak lat ' + best.toFixed(2) + ' g at t=' + bt.toFixed(1) + (spun ? ' (SPUN)' : ''), 'steer', VEH.steer.toFixed(3));
}
`;
vm.runInContext(code, vm.createContext({ console, Math, Float32Array, Float64Array, Int32Array, Uint8Array, Uint16Array, Int8Array, Uint32Array, Array, Object, process, performance }));
