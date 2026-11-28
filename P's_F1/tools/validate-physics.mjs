
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const sources = ['00_math.js', '09_zandvoort.js', '10_track.js', '40_vehicle.js', '45_game.js', '50_som.js'];
const code = sources.map(name => fs.readFileSync(new URL('../source/js/' + name, import.meta.url), 'utf8')).join('\n');
const context = vm.createContext({
  assert, console, Math, BUILD: [], Q: new URLSearchParams(), RT: new Float64Array(4),
  R: { cam: {} }, SND: {},
});
vm.runInContext(code + `
trackBuild();
const terrain = groundQ, rails = vehicleCollide;
let surfaces = [0, 0, 0, 0];
function flat(wheel) { _gq[8] = 0; return surfaces[Math.max(wheel, 0)]; }
function reset(kmh = 0, zone = ZONE.ASPHALT) {
  groundQ = flat; vehicleCollide = () => {};
  surfaces.fill(zone); vehicleReset(200, 0, 0);
  Object.assign(VEH, { tc: 1, manual: 0, time: 0, steps: 0, laps: 0, hits: 0, offCount: 0 });
  VEH.vx = kmh / 3.6; VEH.omega.fill(VEH.vx / VP.R);
  if (kmh > 0) {
    VEH.gear = VP.gears.findIndex(ratio => VEH.omega[2] * ratio * RPM_PER_RAD < 14000) + 1 || 8;
    VEH.engineW = VEH.omega[2] * VP.gears[VEH.gear - 1] * VP.final;
    VEH.rpm = VEH.engineW * RPM_PER_RAD;
  }
}
function step(steer = 0, throttle = 0, brake = 0) {
  VIN[0] = throttle; VIN[1] = brake; VIN[2] = steer;
  vehicleStep(K_PAD | K_PADS, true);
}
function near(actual, expected, error, label) {
  assert.ok(Math.abs(actual - expected) <= error, label + ': ' + actual + ' vs ' + expected);
}
const report = {};
report.A = [40, 140, 300].map(kmh => {
  reset(kmh);
  const heading = VEH.yaw;
  step(0.2);
  assert.ok(VEH.tyre[1].angle > VEH.tyre[0].angle && VEH.tyre[0].angle > 0);
  assert.ok(VEH.tyre[0].alpha < 0 && VEH.tyre[0].fy > 0);
  assert.ok(VEH.yawAcceleration > 0);
  for (let i = 1; i < 30; i++) step(0.2);
  near(VEH.steer, 0.2 * steerLock(), 1e-12, 'mechanical rack angle');
  assert.ok(VEH.yaw > heading && VEH.r > 0);
  return { kmh, yawRate: +VEH.r.toFixed(3) };
});

report.B = [[80, 65], [145, 125], [215, 190]].map(([kmh, radius]) => {
  reset(kmh);
  const target = kmh / 3.6;
  let trim = 0;
  for (let i = 0; i < 600; i++) {
    const speed = Math.hypot(VEH.vx, VEH.vy);
    const yawError = speed / radius - VEH.r;
    trim = clamp(trim + yawError * 0.17 * PHYS_DT, -0.05, 0.05);
    const rack = VP.L / radius + 0.14 * yawError + trim;
    step(rack / steerLock(), clamp(0.22 * (target - speed) + 0.22, 0, 0.85));
  }
  const speed = Math.hypot(VEH.vx, VEH.vy);
  const radiusMeasured = speed / VEH.r;
  near(speed, target, 2, 'target skidpad speed');
  near(radiusMeasured, radius, radius * 0.08, 'target skidpad radius');
  near(VEH.ay, speed * speed / radiusMeasured, 0.5, 'centripetal acceleration');
  assert.ok(VEH.ay < VEH.tyre.reduce((sum, w) => sum + w.capY, 0) / VP.m);
  return { kmh, targetRadius: radius, measuredRadius: +radiusMeasured.toFixed(1), lateralG: +(VEH.ay / GRAVITY).toFixed(2) };
});

function axleUse(start) { return (VEH.tyre[start].use + VEH.tyre[start + 1].use) / 2; }
reset(145);
for (let i = 0; i < 55; i++) step(0.8);
const under = { front: axleUse(0), rear: axleUse(2), yaw: VEH.r };
const ideal = VEH.vx * Math.tan(VEH.steer) / VP.L;
assert.ok(under.front > 0.85 && under.front > under.rear && under.yaw < ideal * 0.6);
report.C = under;
console.log('Steering, skidpads and understeer passed');
reset(145);
for (let i = 0; i < 36; i++) step(0.20);
const yawBefore = VEH.r;
surfaces[2] = surfaces[3] = ZONE.GRASS;
step(0.20);
let peakYawAcceleration = 0, rearUse = 0;
for (let i = 0; i < 31; i++) {
  step(0.20);
  peakYawAcceleration = Math.max(peakYawAcceleration, VEH.yawAcceleration);
  rearUse = Math.max(rearUse, axleUse(2));
}
assert.ok(rearUse > 0.86 && peakYawAcceleration > 0 && VEH.r > yawBefore);
report.D = { rearUse, peakYawAcceleration, yawBefore, yawAfter: VEH.r };

function stop(kmh, zone) {
  reset(kmh, zone);
  const x = VEH.x, z = VEH.z;
  let peak = 0, frontLoad = 0, minAbs = 1;
  while (VEH.vx > 0.4 && VEH.time < 25) {
    step(0, 0, 1);
    peak = Math.max(peak, -VEH.axInstant);
    frontLoad = Math.max(frontLoad, (VEH.fz[0] + VEH.fz[1]) / VEH.fz.reduce((a, b) => a + b));
    minAbs = Math.min(minAbs, ...VEH.tyre.map(w => w.abs));
  }
  assert.ok(VEH.time < 25 && minAbs < 0.98 && frontLoad > VP.b / VP.L);
  return { time: +VEH.time.toFixed(2), distance: +Math.hypot(VEH.x - x, VEH.z - z).toFixed(1), peakG: +(peak / GRAVITY).toFixed(2), frontLoad, minAbs };
}
report.E = { asphalt100: stop(100, 0), asphalt200: stop(200, 0), grass200: stop(200, ZONE.GRASS), gravel200: stop(200, ZONE.GRAVEL) };
assert.ok(report.E.asphalt200.distance > report.E.asphalt100.distance * 2);
assert.ok(report.E.grass200.distance > report.E.asphalt200.distance && report.E.gravel200.distance > report.E.asphalt200.distance);
reset(195);
let combined = 0;
for (let i = 0; i < 135; i++) {
  step(0.33, 0, 0.95);
  for (const w of VEH.tyre) {
    assert.ok(w.use <= 1 + 1e-10);
    if (w.fx < -1000 && Math.abs(w.fy) > 1000) combined++;
  }
}
assert.ok(combined > 20);
report.F = { combinedWheelSteps: combined };

reset();
surfaces[2] = surfaces[3] = ZONE.GRASS;
VEH.tc = 0;
let peakSlip = 0;
for (let i = 0; i < 190; i++) { step(0, 1); peakSlip = Math.max(peakSlip, VEH.tyre[2].kappa); }
assert.ok(VEH.vx > 1 && peakSlip > 0.16);
surfaces.fill(ZONE.ASPHALT);
let highestGear = VEH.gear;
for (let i = 0; i < 590; i++) { step(0.015, 1); highestGear = Math.max(highestGear, VEH.gear); }
assert.ok(highestGear >= 4 && VEH.rpm > VP.idleRpm && VEH.enginePower > 0);
console.log('Oversteer, braking, combined slip and traction passed');
report.G = { peakSlip, highestGear, endKmh: +(VEH.vx * 3.6).toFixed(1) };

// Find a real asphalt-to-grass boundary on the actual Zandvoort heightfield.
let start = -1;
for (let s = 150; s < TRK.L - 150 && start < 0; s += 5) {
  const i = Math.round(s / TRK.ds) % TRK.N;
  if (TRK.barR[i] > TRK.hw + 9 && zoneAt(i, 0, TRK.hw + 5) === ZONE.GRASS &&
      Math.abs(TRK.tx[(i + 25) % TRK.N] - TRK.tx[i]) < 0.08 &&
      Math.abs(TRK.tz[(i + 25) % TRK.N] - TRK.tz[i]) < 0.08) start = s;
}
assert.ok(start >= 0);
reset(100);
groundQ = terrain; vehicleCollide = rails;
vehicleReset(start, TRK.hw + 4.0, -0.19);
VEH.vx = 28; VEH.omega.fill(VEH.vx / VP.R);
let onGrass = 0, regainedGrip = 0, usedMixed = false, steeringOnGrass = false;
for (let i = 0; i < 170; i++) {
  step(i < 13 ? -0.06 : i < 74 ? 0 : 0.055, i < 38 ? 0.16 : 0, i >= 38 && i < 72 ? 0.32 : 0);
  const count = Array.from(VEH.wzone).filter(z => z === ZONE.GRASS).length;
  if (count) onGrass++;
  if (count > 0 && count < 4) usedMixed = true;
  if (count > 0 && Math.abs(VEH.tyre[0].angle) > 0.001 && Math.abs(VEH.tyre[0].fy) > 50) steeringOnGrass = true;
  if (onGrass && VEH.wzone.every(z => z === ZONE.ASPHALT)) regainedGrip++;
}
assert.ok(onGrass > 10 && usedMixed && steeringOnGrass && regainedGrip > 5 && VEH.hits === 0,
  JSON.stringify({start, onGrass, usedMixed, steeringOnGrass, regainedGrip, hits: VEH.hits, d: VEH.d}));
report.H = { onGrass, regainedGrip, mixedSurfaces: usedMixed };

vehicleReset(start, TRK.barR[Math.round(start / TRK.ds)] - 2.85, 0.65);
VEH.vx = 28; VEH.omega.fill(VEH.vx / VP.R);
for (let i = 0; i < 100 && !VEH.hits; i++) step();
assert.ok(VEH.hits > 0 && Math.abs(VEH.r) > 0.1, JSON.stringify({start, hits: VEH.hits, yawRate: VEH.r, d: VEH.d}));
const impactYaw = VEH.r, impactSpeed = Math.hypot(VEH.vx, VEH.vy);
assert.ok(impactSpeed < 28);
for (let i = 0; i < 100; i++) step(-0.18, 0.3);
assert.ok(VEH.ctl[0] > 0 && VEH.tyre[0].angle < 0 && VEH.tyre.some(w => Math.abs(w.fy) > 10));
report.I = { impactYaw, impactSpeed, hits: VEH.hits };


function steerTest() {
  const event = code => ({ code, repeat: false, preventDefault() {} });
  VEH.shiftReq = 0; onKeyDown(event('KeyQ')); assert.equal(VEH.shiftReq, -1);
  onKeyDown(event('KeyE')); onKeyDown(event('KeyE')); assert.equal(VEH.shiftReq, 1);
}
steerTest();
reset(100);
steeringSensitivity = 0;
const centreLow = playerSteering(0.3);
vehicleStep(K_D);
const rackLow = VEH.steer;
reset(100);
steeringSensitivity = 100;
const centreHigh = playerSteering(0.3);
vehicleStep(K_D);
assert.ok(centreHigh > centreLow && VEH.steer > rackLow * 2);
const rackHigh = VEH.steer;
assert.equal(playerSteering(1), 1); assert.equal(playerSteering(-1), -1);
steeringSensitivity = 50;
report.keyboardTap = [30, 200, 290].map(kmh => {
  reset(kmh);
  const heading = VEH.yaw;
  for (let i = 0; i < 14; i++) vehicleStep(K_D);
  const rackDegrees = VEH.steer * 180 / Math.PI;
  assert.ok(rackDegrees > 3 && rackDegrees < (kmh === 30 ? 9 : 5), 'short press meters steering at ' + kmh + ' km/h');
  assert.ok(VEH.yaw > heading && VEH.yaw - heading < 2.5 * Math.PI / 180, 'short press produces controlled turn-in');
  const releaseSteps = 16;
  for (let i = 0; i < releaseSteps; i++) vehicleStep(0);
  near(VEH.steer, 0, 1e-12, 'rack centres after release');
  for (let i = 0; i < 14; i++) vehicleStep(K_A);
  assert.ok(VEH.steer < 0, 'opposite tap steers in the opposite direction');
  return { kmh, rackDegrees: +rackDegrees.toFixed(2) };
});
report.keyboardRack = [30, 125, 200, 290].map(kmh => {
  reset(kmh);
  for (let i = 0; i < 90; i++) vehicleStep(K_D);
  near(VEH.steer, steerLock(), 1e-12, 'keyboard reaches full lock at ' + kmh + ' km/h');
  return { kmh, wheelDegrees: VEH.steer * VP.steerRatio * 180 / Math.PI };
});
reset();
VEH.shiftReq = -1;
for (let i = 0; i < 52; i++) vehicleStep(K_S);
assert.equal(VEH.gear, 1, 'short brake press and Q keep forward gear');
for (let i = 0; i < 192; i++) vehicleStep(K_S);
assert.equal(VEH.gear, 0, 'hold brake to select reverse at a stop');
assert.ok(VEH.vx < -0.5, 'brake pedal moves car backward in reverse');
for (let i = 0; i < 260; i++) vehicleStep(K_W);
assert.equal(VEH.gear, 1, 'throttle stops reverse and selects forward from rest');
assert.ok(VEH.vx > 1);
reset(110);
for (let i = 0; i < 90; i++) vehicleStep(K_S);
assert.equal(VEH.gear, 1, 'moving brake press stays in forward gear');
report.brakeToReverse = true;
report.sensitivity = {centreLow, centreHigh, keyboardLow: rackLow, keyboardHigh: rackHigh};

reset(65);
groundQ = terrain; vehicleCollide = rails;
const p = TRK.pit, target = new Float64Array(5);
const trackS = s => (s + TRK.L) % TRK.L;
const pitPosition = s => {
  const beforeWall = clamp((s - p.s0) / (p.wallStart - p.s0 - 7), 0, 1);
  const afterWall = clamp((p.s1 - s) / (p.s1 - p.wallEnd - 10), 0, 1);
  const blend = Math.min(beforeWall, afterWall);
  return (p.wallD + 3) * blend * blend * (3 - 2 * blend);
};
vehicleReset(trackS(p.s0 - 12), 0, 0);
VEH.vx = 17; VEH.omega.fill(17 / VP.R);
let pitWheels = 0, garage = false, merged = false;
for (let i = 0; i < 5000; i++) {
  const s = VEH.s > TRK.L / 2 ? VEH.s - TRK.L : VEH.s;
  const aim = s + 8;
  trackPos(trackS(aim), pitPosition(aim), target);
  const dx = target[0] - VEH.x, dz = target[2] - VEH.z;
  const lat = -Math.sin(VEH.yaw) * dx + Math.cos(VEH.yaw) * dz;
  const rack = Math.atan(2 * VP.L * lat / (dx * dx + dz * dz));
  step(clamp(rack / steerLock(), -1, 1), clamp((17 - VEH.vx) * 0.18 + 0.12, 0, 0.6), VEH.vx > 19 ? 0.12 : 0);
  if (VEH.wzone.every(z => z === ZONE.PIT)) {
    pitWheels++;
    if (s > p.bldS0 && s < p.bldS1) garage = true;
  }
  if (s > p.s1 + 15 && VEH.wzone.every(z => z === ZONE.ASPHALT)) { merged = true; break; }
}
assert.ok(pitWheels > 500 && garage && merged && VEH.hits === 0, JSON.stringify({pitWheels, garage, merged, hits: VEH.hits, d: VEH.d, s: VEH.s}));
report.pitLane = {pitWheels, garage, merged, hits: VEH.hits};

// Graze the straight pit wall with a shallow approach angle.
reset(100);
groundQ = terrain; vehicleCollide = rails;
vehicleReset(trackS(-35), p.wallD - 1.5, 0.10);
VEH.vx = 28; VEH.omega.fill(28 / VP.R);
let grazeYaw = 0, grazeImpactSpeed = 0, yawTravel = 0;
for (let i = 0; i < 95; i++) {
  step(i < 34 ? 0 : -0.018, 0.12);
  if (VEH.hits && !grazeImpactSpeed) grazeImpactSpeed = Math.hypot(VEH.vx, VEH.vy);
  grazeYaw = Math.max(grazeYaw, Math.abs(VEH.r)); yawTravel += VEH.r * PHYS_DT;
}
assert.ok(grazeImpactSpeed > 23 && grazeYaw < 1.8 && Math.abs(yawTravel) < 0.55 && VEH.impactCount > 0,
  JSON.stringify({grazeImpactSpeed, grazeYaw, yawTravel, eventCount: VEH.impactCount}));
report.wallGraze = {grazeImpactSpeed, grazeYaw, yawTravel};

function audioRms(view) {
  const audio = sndCore(48000), a = new Float32Array(256), b = new Float32Array(256);
  audio.mix.fill(0); audio.mix[0] = 1;
  audio.ctl[0] = 1 | (view << 2); audio.ctl[1] = 11500; audio.ctl[2] = 800; audio.ctl[3] = 4; audio.ctl[10] = 10000;
  let sum = 0, count = 0;
  for (let i = 0; i < 120; i++) {
    audio.render(a, b, 0, a.length);
    for (const sample of a) {
      assert.ok(Number.isFinite(sample) && Math.abs(sample) <= 1);
      if (i > 75) { sum += sample * sample; count++; }
    }
  }
  return Math.sqrt(sum / count);
}
const chaseAudio = audioRms(0), cockpitAudio = audioRms(3);
assert.ok(cockpitAudio > chaseAudio * 1.2);
report.engineGainDb = 20 * Math.log10(cockpitAudio / chaseAudio);

const poses = [];
gamePose = () => poses.push(GS.alpha);
gameCamera = () => {};
function schedule(hz) {
  reset(70);
  Object.assign(GS, { acc: 0, tick60: 0, sub: 0, held: K_D | K_W, frozen: false, fxOn: false, lapSeen: 0, lapMax: 0 });
  RT[2] = 1 / hz;
  for (let i = 0; i < hz; i++) gameTick(false);
  return [VEH.steps, VEH.x, VEH.z, VEH.yaw, VEH.rpm];
}
const fps30 = schedule(30), fps60 = schedule(60), fps144 = schedule(144);
assert.deepEqual(fps30, fps60);
assert.deepEqual(fps60, fps144);
assert.ok(poses.every(alpha => alpha >= 0 && alpha <= 1));
report.fixedStep = fps60[0];
console.log(JSON.stringify(report, null, 2));
`, context, { filename: 'validate-physics' });
