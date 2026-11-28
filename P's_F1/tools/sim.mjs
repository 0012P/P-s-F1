// Headless physics harness: loads math+track+vehicle+AI (no GPU) and drives a lap with the AI. node tools/sim.mjs [laps]
import fs from 'node:fs'; import vm from 'node:vm'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const J = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../source/js');
const files = ['00_math.js', '09_zandvoort.js', '10_track.js', '40_vehicle.js', '42_ai.js'];
const extra = process.env.EXTRA ? process.env.EXTRA.split(',') : [];
let code = [...files.slice(0, 3), ...extra, ...files.slice(3)].map(f => fs.readFileSync(path.join(J, f), 'utf8')).join('\n');
code += `
trackBuild(); aiBuild(); vehicleReset(5, 0, 0);
const laps = ${+process.argv[2] || 1}; let t = 0, maxSpd = 0, maxOff = 0, minLap = 1e9, lapT0 = 0, lastLaps = 0, log = [];
const KE = []; 
while (VEH.laps < laps && t < 400 * laps) {
  const k = aiKeys(t) | (t > 1 ? K_BOOST : 0); vehicleStep(k, true); t += PHYS_DT;
  const sp = Math.hypot(VEH.vx, VEH.vy); if (sp > maxSpd) maxSpd = sp;
  if (VEH.laps > lastLaps) { log.push((t - lapT0).toFixed(2)); lapT0 = t; lastLaps = VEH.laps; }
  if (VEH.steps % 600 === 0 && process.env.TRACE) console.log(t.toFixed(1), 's', VEH.s.toFixed(0), 'v', (sp * 3.6).toFixed(0), 'g', VEH.gear, 'd', VEH.d.toFixed(1), 'hits', VEH.hits);
}
console.log(JSON.stringify({ trackL: TRK.L.toFixed(0), N: TRK.N, t: t.toFixed(1), laps: VEH.laps, lapTimes: log, maxKmh: (maxSpd * 3.6).toFixed(0), hits: VEH.hits, offSteps: VEH.offCount, steps: VEH.steps }));
`;
const ctx = vm.createContext({ console, Math, Float32Array, Float64Array, Int32Array, Uint8Array, Uint16Array, Int8Array, Uint32Array, Array, Object, process, performance });
vm.runInContext(code, ctx, { filename: 'sim' });
