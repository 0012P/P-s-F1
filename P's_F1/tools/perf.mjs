// Straight-line / braking / skidpad benchmarks of the vehicle model (headless).  node tools/perf.mjs
import fs from 'node:fs'; import vm from 'node:vm'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const J = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../source/js');
let code = ['00_math.js', '09_zandvoort.js', '10_track.js', '40_vehicle.js', '42_ai.js'].filter(f => fs.existsSync(path.join(J, f))).map(f => fs.readFileSync(path.join(J, f), 'utf8')).join('\n');
code += `
trackBuild(); aiBuild(); groundQ = function (wi) { _gq[8] = 0; return 0; }; vehicleCollide = function () {};
function run(name, f) { vehicleReset(60, 0, 0); const o = f(); console.log(name.padEnd(26), o); }
run('accel', () => { let t = 0, o = {}, peak = 0; const mk = [100, 200, 300]; while (t < 60) { vehicleStep(K_W | (t>0.5?K_BOOST:0)); t += PHYS_DT; const v = VEH.vx * 3.6; peak = Math.max(peak, VEH.axInstant / GRAVITY); if (mk.length && v >= mk[0]) { o['0-' + mk[0]] = t.toFixed(2) + 's'; mk.shift(); } } o.peakG = peak.toFixed(2); o.topKmh60s = (VEH.vx*3.6).toFixed(0); o.gear = VEH.gear; o.ers = VEH.ers.toFixed(2); o.aeroX = VEH.aeroX.toFixed(2); return JSON.stringify(o); });
for (const kmh of [200, 300]) run('brake ' + kmh + '->0', () => {
  let t = 0, d = 0, peak = 0;
  VEH.vx = kmh / 3.6; VEH.omega.fill(VEH.vx / VP.R); VEH.gear = 8;
  VEH.aeroX = 1; VEH.ers = 0.2;
  while (VEH.vx > 0.4 && t < 20) {
    vehicleStep(K_S); t += PHYS_DT; d += VEH.vx * PHYS_DT;
    peak = Math.max(peak, -VEH.axInstant / GRAVITY);
  }
  return { seconds: +t.toFixed(2), metres: +d.toFixed(1), peakG: +peak.toFixed(2),
    recoveredMJ: +(VEH.regenLap / 1e6).toFixed(3), discC: Math.round(Math.max(...VEH.tyre.map(w => w.discC))) };
});
`;
code += `
for (const kmh of [100, 150, 200, 250, 300]) run('skidpad @' + kmh + ' kmh', () => { // hold speed with throttle control, ramp steering, report max lateral g
  const v0 = kmh / 3.6; VEH.vx = v0; VEH.omega.fill(v0 / VP.R); VEH.gear = 8; for (let g = 8; g > 1; g--) { if (Math.abs(VEH.omega[2] * VP.gears[g-1]) * 9.5493 < 12000) { VEH.gear = g; break; } }
  let best = 0, t = 0; VEH.manual = 1;
  while (t < 6) { const ramp = Math.min(1, t / 3); VIN[2] = ramp; VIN[0] = Math.hypot(VEH.vx, VEH.vy) < v0 ? 1 : 0; VIN[1] = 0; vehicleStep(K_PAD | K_PADS, true); t += PHYS_DT; best = Math.max(best, Math.abs(VEH.ay) / 9.81); }
  return 'peak lat ' + best.toFixed(2) + 'g, end speed ' + (Math.hypot(VEH.vx, VEH.vy) * 3.6).toFixed(0); });
`;
vm.runInContext(code, vm.createContext({ console, Math, Float32Array, Float64Array, Int32Array, Uint8Array, Uint16Array, Int8Array, Uint32Array, Array, Object, process, performance }));
