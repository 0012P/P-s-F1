// Turn-in step test on flat asphalt: hold D (keyboard) or full stick (pad) at constant speed. node tools/turnin.mjs
import fs from 'node:fs'; import vm from 'node:vm'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const J = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../source/js');
let code = ['00_math.js', '09_zandvoort.js', '10_track.js', '40_vehicle.js'].map(f => fs.readFileSync(path.join(J, f), 'utf8')).join('\n');
code += `
trackBuild(); groundQ = function (wi) { _gq[8] = 0; return 0; }; vehicleCollide = function () {};
for (const mode of ['key', 'pad']) for (const kmh of [60, 120, 200, 300]) {
  vehicleReset(60, 0, 0); const v0 = kmh / 3.6; VEH.vx = v0; VEH.omega.fill(v0 / VP.R); let gi = 8; for (; gi > 1; gi--) if (v0 / VP.R * VP.gears[gi - 1] * 9.5493 < 13500) break; VEH.gear = gi; VEH.manual = 1;
  let t = 0, t1 = -1, t3 = -1, maxAy = 0, maxSt = 0, maxVy = 0, heading = 0; const out = [];
  while (t < 3) { const v = Math.hypot(VEH.vx, VEH.vy); VIN[0] = v < v0 ? 1 : 0; VIN[1] = 0; let k = 0;
    if (mode === 'key') k = K_D; else { VIN[2] = 1; k = K_PAD | K_PADS; if (v < v0) VIN[0] = 1; }
    vehicleStep(k | (mode==='pad'?K_PAD:0)); t += PHYS_DT; heading += VEH.r * PHYS_DT; const ay = Math.abs(VEH.ay) / 9.81; maxAy = Math.max(maxAy, ay); maxSt = Math.max(maxSt, VEH.steer); maxVy = Math.max(maxVy, Math.abs(VEH.vy));
    if (t1 < 0 && ay > 1) t1 = t; if (t3 < 0 && ay > 0.7 * Math.min(maxAy, 99) && ay > 2.5) t3 = t; if (Math.abs(VEH.steps) % 60 === 0 && t < 1.01) out.push(ay.toFixed(1)); }
  console.log((mode + ' ' + kmh + 'km/h').padEnd(14), 'to 1g:', t1.toFixed(2) + 's', ' peak ay', maxAy.toFixed(2), 'g  max steer', (maxSt * 57.3).toFixed(1) + '°', ' max vy', maxVy.toFixed(1), 'm/s  heading change in 3s', (heading * 57.3).toFixed(0) + '°', ' ay@0.5s..:', out.slice(0, 2).join(','), ' end v', (Math.hypot(VEH.vx, VEH.vy) * 3.6).toFixed(0));
}`;
vm.runInContext(code, vm.createContext({ console, Math, Float32Array, Float64Array, Int32Array, Uint8Array, Uint16Array, Int8Array, Uint32Array, Array, Object, process, performance }));
