// Custom fixed-step chassis, wheel and contact solver. SI units internally.
// Engine world uses x/z for the ground plane. Internal lateral and yaw signs
// are right-positive to match track offsets, AI and renderer. Telemetry converts
// them to the engineering convention (x forward, y left, z up).
const PHYS_DT = 1 / 120;
const K_W = 1, K_S = 2, K_A = 4, K_D = 8, K_SPACE = 16, K_C = 32, K_R = 64, K_V = 128, K_PAD = 256, K_PADS = 512, K_Q = 1024, K_E = 2048, K_T = 4096, K_G = 8192, K_BOOST = 16384;
// Entrada analógica do controle: VIN[0] acelerador 0..1, VIN[1] freio 0..1 (valem quando as teclas trazem K_PAD), VIN[2] direção -1..1 (K_PADS).
// As teclas gravadas da volta roteirizada nunca trazem esses bits: a via digital fica exatamente como era.
const VIN = new Float64Array(3);
const VP = {
  m: 768, Izz: 1450, L: 3.4, a: 1.853, b: 1.547, tw: 1.54, h: 0.27, R: 0.354,   // 2026: entre-eixos 3,4 m, 45,5 % do peso na frente (a: CG→eixo dianteiro, b: CG→traseiro)
  mu: 2.0, B: 16.4, C: 1.35, ls: 0.12,                                         // pneu slick: pico de ~8° e queda suave atrás do pico; ls = sensibilidade à carga
  gears: [19.8, 16.5, 13.7, 11.4, 9.5, 7.9, 6.6, 5.5], final: 1, rev: 20, eff: 0.95, maxRpm: 15000,
  clA: 3.8, cdA: 1.5, clX: 2.3, cdX: 0.59,   // clA/cdA: modo Z (curva, asas fechadas); clX/cdX: modo X (reta, asas abertas)
  aeroF: 0.40, brakeF: 0.58, halfW: 0.95,
  // Estimated calibration, grouped by subsystem. See docs/VEHICLE-PHYSICS.md.
  steeringWheelLock: Math.PI * 2 / 3, steerRatio: 5.2, steerKeyRate: 1.45, steerPadRate: 3.1, steerReturn: 3.25,
  rearTrack: 1.54, wheelI: 1.6, unsprungMass: 24, tyreVerticalRate: 320000, tyreRefLoad: 3500, slipSpeed: 1.8, longitudinalShape: 11,
  rearGrip: 1.12, rearCornering: 1.18, tyreSlide: 0.79,
  airDensity: 1.20, dragHeight: 0.38, windX: 0, windZ: 0, Iroll: 380, Ipitch: 1200, springF: 105000, springR: 110000,
  damperF: 4000, damperR: 4200, rebound: 0.82, antiRollF: 22000, antiRollR: 12000,
  restLength: 0.24, compression: 0.105, extension: 0.070, bumpRate: 900000,
  idleRpm: 3600, launchRpm: 8000, engineI: 0.28, engineDrag: 0.015,
  clutchMax: 515, clutchViscosity: 12, idleGain: 2.5, shiftTime: 0.075, clutchRate: 15,
  upshiftRpm: 14600, downshiftRpm: 12800, reverseRpm: 7000, reverseLaunchRpm: 4900, reverseSelectSpeed: 0.35, reverseHoldTime: 0.70,
  brakeG: 3.3, brakeCruiseG: 2.74, brakePedalKg: 88, discHeatCapacity: 1600, brakeCooling: 0.016, regenLapJ: 8.5e6, brakeApply: 11, brakeRelease: 18, abs: true,
  absTarget: 0.125, absGain: 35, absRelease: 16, absApply: 4, absMinSpeed: 3,
  tcTarget: 0.145, tcRelease: 12, tcApply: 3, lsdPreload: 65, lsdGain: 11,
  lsdPower: 0.20, lsdCoast: 0.12, differential: 'lsd',
  wallRestitution: 0.07, wallMu: 0.22, wallBounceSpeed: 1.8, wallSkin: 0.13, wallFront: 2.4, wallRear: 2.3,
  tyreIterations: 15, electricalEfficiency: 0.94, regenMax: 350e3, coastRegen: 90e3,
  torqueRpm: [0, 4000, 6000, 8000, 10000, 11000, 12000, 13000, 14000, 15000, 15500],
  torqueNm: [150, 230, 300, 340, 350, 347, 330, 310, 285, 260, 0],
  kMax: 280e3, kBoost: 350e3, battJ: 4e6,    // MGU-K: normal 280 kW, ultrapassagem (boost) 350 kW; bateria útil 4 MJ
};
const VEH = {
  x: 0, z: 0, yaw: 0, vx: 0, vy: 0, r: 0,                  // posição do CG no plano, direção, velocidades no corpo (frente, direita), guinada
  steer: 0, u: 0, rpm: 0, gear: 1,
  ers: 1, boost: 0, aeroX: 0, kW: 0, tc: 1, manual: 0, shiftReq: 0, shifted: 0, autoReq: 0, thr: 0, brk: 0, down: 0,   // ERS 0..1; tc 1 = controle de tração/estabilidade; thr/brk = pedais suavizados do teclado
  ax: 0, ay: 0,                                              // acelerações filtradas (corpo)
  roll: 0, rollV: 0, pitch: 0, pitchV: 0, heave: 0, heaveV: 0,
  y: 0, gPitch: 0, gRoll: 0,                                 // altura e inclinação do chão sob o carro (filtradas)
  spin: new Float32Array(4), omega: new Float64Array(4), susp: new Float32Array(4),
  slip: new Float32Array(4),                                 // intensidade de derrapagem por roda 0..1 (fumaça/marcas)
  wx: new Float32Array(4), wy: new Float64Array(4), wz: new Float32Array(4), wzone: new Uint8Array(4), whint: new Int32Array(4).fill(-1),
  fz: new Float32Array(4), hint: -1, s: 0, d: 0, zone: 0, lapS: 0, lastS: 0, laps: 0, maxOff: 0, offCount: 0, hits: 0, time: 0, steps: 0,
  bodyY: 0, bodyPitch: 0, bodyRoll: 0, engineW: 0, engineT: 0, enginePower: 0,
  clutch: 0, shiftLeft: 0, brakePressure: 0, reverseHold: 0, tcScale: 1, steerRate: 0, steerInput: 0, steerKeyHold: 0,
  impact: 0, impactCount: 0, impactX: 0, impactZ: 0, regenLap: 0, regenPower: 0, regenBrake: 0, frontBias: VP.brakeF, brakeTorque: 0, impactNx: 0, impactNz: 0,
  yawAcceleration: 0, drag: 0, downFront: 0, downRear: 0, ayInstant: 0, axInstant: 0,
  tyre: Array.from({ length: 4 }, () => ({
    zone: 0, angle: 0, vl: 0, alpha: 0, kappa: 0, fx: 0, fy: 0, demandX: 0, demandY: 0,
    capX: 0, capY: 0, use: 0, drive: 0, brake: 0, abs: 1, compression: 0, discC: 400, hubY: 0, hubV: 0, suspensionForce: 0,
  })),
  ctl: new Float32Array(2),                                  // saída para o som: acelerador e freio efetivos do último passo
  // estado anterior (para interpolar a renderização)
  px: 0, pz: 0, pyaw: 0, py: 0, proll: 0, ppitch: 0, pheave: 0, pgPitch: 0, pgRoll: 0, psteer: 0, pspin: new Float32Array(4), psusp: new Float32Array(4),
};
const RPM_PER_RAD = 60 / (2 * Math.PI), GRAVITY = 9.81;
function steerLock() { return VP.steeringWheelLock / VP.steerRatio; }
function ackermann(angle, right) {
  const tangent = Math.tan(angle);
  return Math.atan(tangent / (1 - (right ? 1 : -1) * VP.tw * tangent / (2 * VP.L)));
}
const _vl = new Float64Array(4), _vp = new Float64Array(5);
const WLX = [VP.a, VP.a, -VP.b, -VP.b];
const WLZ = [-VP.tw / 2, VP.tw / 2, -VP.rearTrack / 2, VP.rearTrack / 2];

function engineTorque(rpm) {
  const speeds = VP.torqueRpm, torques = VP.torqueNm;
  let i = 1;
  while (i < speeds.length - 1 && rpm > speeds[i]) i++;
  const t = clamp((rpm - speeds[i - 1]) / (speeds[i] - speeds[i - 1]), 0, 1);
  return torques[i - 1] + (torques[i] - torques[i - 1]) * t;
}
// consulta do chão sem números por argumento/retorno: entrada _gq[0]=x, _gq[1]=z; saída _gq[8]=altura; devolve a zona (inteiro).
// wi = índice da roda (dica de busca em VEH.whint) ou -1 para o CG.
const _gq = new Float64Array(12);
function groundQ(wi) {
  const q = _gq, V = VEH;
  trackLocateQ(wi >= 0 ? V.whint[wi] : V.hint, q);
  if (q[3] > 90 || q[3] < -90) trackLocateQ(-1, q);
  const i0 = q[4] | 0, f = q[5], d = q[3], ad = d < 0 ? -d : d, i1 = (i0 + 1) % TRK.N;
  if (wi >= 0) V.whint[wi] = i0; else { V.hint = i0; V.s = q[2]; V.d = d; }
  const zone = zoneAtQ(q), lim = TRK.hw + APRON;
  const ty = TRK.y[i0] + (TRK.y[i1] - TRK.y[i0]) * f - (d < -lim ? -lim : d > lim ? lim : d) * (TRK.bank[i0] + (TRK.bank[i1] - TRK.bank[i0]) * f);
  let y = ty;
  if (zone === ZONE.PIT || ad <= lim - 0.4) {
    if (zone === ZONE.KERB) { const kx = ad - TRK.hw; if (kx > 0 && kx < KERB_W) y += 0.012 + 0.045 * Math.sin(Math.min(1, kx / (KERB_W * 0.82)) * PI * 0.5) * (kx > KERB_W * 0.82 ? (KERB_W - kx) / (KERB_W * 0.18) : 1) + 0.012 * Math.sin(q[2] * 5.2); }
  } else {
    hfAtQ(q); let e = (ad - (lim - 0.4)) / 1.2; e = e < 0 ? 0 : e > 1 ? 1 : e; y = ty + (q[6] - ty) * e;
    if (zone === ZONE.GRAVEL) y -= 0.03;
  }
  // Spatial roughness gives reproducible suspension excitation, including at mixed contacts.
  const roughness = SURFACE[zone].roughness;
  y += roughness * Math.sin(q[2] * 8.3 + d * 5.1) * Math.cos(d * 7.7 - q[2] * 3.1);
  q[8] = y; return zone;
}
// versão de conveniência (geração/testes)
function groundAt(x, z, wi) { _gq[0] = x; _gq[1] = z; _vl[3] = groundQ(wi); return _gq[8]; }
// Ordered by ZONE: asphalt, kerb, grass, gravel, rough, pit, concrete.
const SURFACE = [
  { name: 'Asphalt', x: 1.00, y: 1.00, rolling: 0.012, roughness: 0 },
  { name: 'Kerb', x: 0.92, y: 0.95, rolling: 0.017, roughness: 0.002 },
  { name: 'Grass', x: 0.46, y: 0.48, rolling: 0.060, roughness: 0.005 },
  { name: 'Gravel', x: 0.43, y: 0.38, rolling: 0.160, roughness: 0.007 },
  { name: 'Rough', x: 0.43, y: 0.42, rolling: 0.105, roughness: 0.009 },
  { name: 'Pit', x: 0.96, y: 0.94, rolling: 0.013, roughness: 0 },
  { name: 'Concrete', x: 0.92, y: 0.89, rolling: 0.016, roughness: 0.001 },
];

function vehicleReset(s, d, heading) {
  const V = VEH; trackPos(s, d, _vp);
  V.x = _vp[0]; V.z = _vp[2]; V.yaw = Math.atan2(_vp[4], _vp[3]) + (heading || 0);
  V.vx = V.vy = V.r = V.ax = V.ay = V.axInstant = V.ayInstant = V.yawAcceleration = 0;
  V.reverseHold = 0;
  V.steer = V.u = V.steerInput = V.steerRate = V.steerKeyHold = 0;
  V.gear = 1; V.ers = 1; V.boost = V.aeroX = V.kW = V.down = V.drag = V.downFront = V.downRear = 0;
  V.thr = V.brk = V.brakePressure = V.shiftReq = V.shifted = V.autoReq = V.shiftLeft = V.clutch = 0;
  V.engineW = VP.idleRpm / RPM_PER_RAD; V.rpm = VP.idleRpm; V.engineT = V.enginePower = 0; V.tcScale = 1;
  V.roll = V.rollV = V.pitch = V.pitchV = V.heave = V.heaveV = 0;
  V.impact = 0; V.regenLap = V.regenPower = V.regenBrake = V.brakeTorque = 0;
  V.hint = -1; V.whint.fill(-1); V.omega.fill(0); V.spin.fill(0); V.slip.fill(0); V.susp.fill(0); V.ctl.fill(0);
  vehicleGround(1);
  V.lastS = V.s; V.bodyY = V.y; V.bodyPitch = V.gPitch; V.bodyRoll = V.gRoll;
  for (let i = 0; i < 4; i++) {
    const w = V.tyre[i];
    w.angle = w.vl = w.alpha = w.kappa = w.fx = w.fy = w.demandX = w.demandY = w.capX = w.capY = w.use = w.drive = w.brake = 0;
    w.zone = V.wzone[i]; w.abs = 1; w.discC = 400; w.hubY = V.wy[i]; w.hubV = 0; w.compression = staticCompression(i);
    w.suspensionForce = springRate(i) * w.compression;
    V.fz[i] = w.suspensionForce + VP.unsprungMass * GRAVITY;
  }
  vehicleSavePrev();
}
function vehicleSavePrev() {
  const V = VEH; V.px = V.x; V.pz = V.z; V.pyaw = V.yaw; V.py = V.y; V.proll = V.roll; V.ppitch = V.pitch; V.pheave = V.heave; V.pgPitch = V.gPitch; V.pgRoll = V.gRoll; V.psteer = V.steer;
  V.pspin.set(V.spin); V.psusp.set(V.susp);
}
// amostra o chão nas 4 rodas; atualiza altura/inclinação do corpo (filtradas com fator k)
function vehicleGround(k) {
  const V = VEH, c = Math.cos(V.yaw), s = Math.sin(V.yaw);
  for (let i = 0; i < 4; i++) {
    const wx = V.x + c * WLX[i] - s * WLZ[i], wz = V.z + s * WLX[i] + c * WLZ[i];
    V.wx[i] = wx; V.wz[i] = wz; _gq[0] = wx; _gq[1] = wz; V.wzone[i] = groundQ(i); V.wy[i] = _gq[8];
  }
  const yF = (V.wy[0] + V.wy[1]) / 2, yR = (V.wy[2] + V.wy[3]) / 2, yL = (V.wy[0] + V.wy[2]) / 2, yRt = (V.wy[1] + V.wy[3]) / 2;
  const gy = (yF * VP.b + yR * VP.a) / VP.L, gp = Math.atan2(yF - yR, VP.L), gr = Math.atan2(yRt - yL, VP.tw);
  V.y += (gy - V.y) * k; V.gPitch += (gp - V.gPitch) * k; V.gRoll += (gr - V.gRoll) * k;
  _gq[0] = V.x; _gq[1] = V.z; V.zone = groundQ(-1);
}
// Analogue sensitivity changes near-centre gain. Keyboard sensitivity changes
// rack travel rate. Both retain the same physical end stops.
let steeringSensitivity = 50;
function playerSteering(input) {
  return Math.sign(input) * Math.pow(Math.abs(input), 1.8 - 0.013 * steeringSensitivity);
}
function vehicleStep(keys, rawSteering = false) {
  const V = VEH, P = VP, dt = PHYS_DT, g = GRAVITY;
  vehicleSavePrev();
  V.impact *= Math.exp(-PHYS_DT * 11);
  // pedais: o teclado é digital, então sobe/desce em rampa (o controle analógico vale direto). Tudo passa por VIN (vetor tipado de doubles).
  if (!(keys & K_PAD)) {
    const tt = (keys & K_W) ? 1 : 0, tb = (keys & K_S) ? 1 : 0;
    V.thr += Math.min(dt * (tt > V.thr ? 4.5 : 12), Math.max(-dt * 12, tt - V.thr)); V.brk += Math.min(dt * (tb > V.brk ? 5 : 12), Math.max(-dt * 12, tb - V.brk));
    VIN[0] = V.thr; VIN[1] = V.brk;
  }
  const speed = Math.hypot(V.vx, V.vy);
  const analogue = Boolean(keys & K_PADS);
  const steerInput = analogue ? VIN[2] : Number(Boolean(keys & K_D)) - Number(Boolean(keys & K_A));
  const sameKey = steerInput !== 0 && steerInput === V.steerInput;
  V.steerInput = clamp(steerInput, -1, 1);
  const lock = steerLock();
  const demand = analogue && !rawSteering ? playerSteering(V.steerInput) : V.steerInput;
  const steerTarget = demand * lock;
  const returning = Math.abs(steerTarget) < Math.abs(V.steer) || steerTarget * V.steer < 0;
  let rackRate = analogue ? P.steerPadRate : P.steerKeyRate * (0.45 + 0.011 * steeringSensitivity);
  if (!analogue && !rawSteering) {
    V.steerKeyHold = steerInput && sameKey ? V.steerKeyHold + dt : 0;
    // Once the front tyres are working hard, give the driver more time to
    // choose a corner radius. A sustained press still drives to the end stop.
    const frontSlip = Math.max(Math.abs(V.tyre[0].alpha), Math.abs(V.tyre[1].alpha));
    const loaded = clamp((frontSlip - 0.035) / 0.09, 0, 1);
    const held = clamp((V.steerKeyHold - 0.18) / 0.20, 0, 1);
    const precision = lerp(0.68, 0.36, clamp((speed - 10) / 35, 0, 1));
    rackRate *= lerp(precision / (1 + loaded), 1.65, held);
  }
  if (returning) rackRate = P.steerReturn;
  // Countersteer crosses neutral in two stages so the fast return rate
  // cannot throw the rack into the opposite corner.
  const target = steerTarget * V.steer < 0 ? 0 : steerTarget;
  const change = clamp(target - V.steer, -rackRate * dt, rackRate * dt);
  V.steer += change; V.steerRate = change / dt; V.u = V.steer / lock;

  let throttle = VIN[0], brake = VIN[1];
  const stopped = speed < P.reverseSelectSpeed;
  if (V.gear && stopped && brake >= 0.20 && throttle < 0.05) {
    V.reverseHold += dt;
    if (V.reverseHold >= P.reverseHoldTime) {
      V.gear = 0; V.shiftReq = 0; V.shiftLeft = 0; V.clutch = 0; V.brakePressure = 0;
    }
  } else V.reverseHold = 0;
  if (!V.gear && stopped && throttle >= 0.12 && brake < 0.05) {
    V.gear = 1; V.shiftReq = 0; V.clutch = 0; V.brakePressure = 0;
  }
  if (!V.gear) { brake = VIN[0]; throttle = VIN[1]; }
  const pressureRate = brake > V.brakePressure ? P.brakeApply : P.brakeRelease;
  V.brakePressure += clamp(brake - V.brakePressure, -pressureRate * dt, pressureRate * dt);
  const xMode = throttle > 0.95 && brake < 0.05 && Math.abs(V.u) < 0.3 && Math.abs(V.ay) < 5 && V.vx > 40 && V.gear > 0;
  V.aeroX += (Number(xMode) - V.aeroX) * Math.min(1, dt * (xMode ? 3 : 9));
  const c = Math.cos(V.yaw), s = Math.sin(V.yaw);
  const airX = V.vx - (P.windX * c + P.windZ * s), airY = V.vy - (-P.windX * s + P.windZ * c);
  const airSpeed = Math.hypot(airX, airY);
  const qAir = 0.5 * P.airDensity * airSpeed * airSpeed;
  V.drag = qAir * (P.cdA + (P.cdX - P.cdA) * V.aeroX);
  V.down = qAir * (P.clA + (P.clX - P.clA) * V.aeroX);
  V.downFront = V.down * P.aeroF; V.downRear = V.down - V.downFront;

  // Pedal force is represented at 88 kgf for full travel. Hydraulic torque
  // target reduces with speed as drag contributes more to total deceleration.
  const targetG = Math.min(P.brakeG, P.brakeCruiseG + 0.80 * (speed / 83) ** 4);
  const frontLoad = V.fz[0] + V.fz[1], totalLoad = frontLoad + V.fz[2] + V.fz[3];
  V.frontBias = totalLoad > 0 ? clamp(0.25 * P.brakeF + 0.75 * frontLoad / totalLoad, 0.51, 0.67) : P.brakeF;
  V.brakeTorque = Math.max(0, P.m * g * targetG - V.drag - 0.018 * P.m * g) * P.R * V.brakePressure;
  const drive = powertrainStep(keys, throttle, brake, dt);
  const left = V.tyre[2], right = V.tyre[3];
  const locking = P.differential === 'lsd' ? P.lsdPreload + Math.abs(drive) * (drive >= 0 ? P.lsdPower : P.lsdCoast) : 0;
  const bias = clamp(P.lsdGain * (V.omega[2] - V.omega[3]), -locking, locking);
  left.drive = drive / 2 - bias; right.drive = drive / 2 + bias;

  let Fx = 0, Fy = 0, Mz = 0, Fz = 0, pitchMoment = 0, rollMoment = 0;
  const frontBar = P.antiRollF * (V.tyre[0].compression - V.tyre[1].compression);
  const rearBar = P.antiRollR * (V.tyre[2].compression - V.tyre[3].compression);
  for (let i = 0; i < 4; i++) {
    const w = V.tyre[i], x = WLX[i], z = WLZ[i];
    suspensionSample(i, i < 2 ? (i === 0 ? frontBar : -frontBar) : (i === 2 ? rearBar : -rearBar), dt);
    tyreStep(i, speed, dt);
    const cs = Math.cos(w.angle), sn = Math.sin(w.angle);
    const fx = w.fx * cs - w.fy * sn, fy = w.fx * sn + w.fy * cs;
    Fx += fx; Fy += fy; Mz += x * fy - z * fx; Fz += w.suspensionForce;
    pitchMoment += x * w.suspensionForce + P.h * fx;
    rollMoment += z * w.suspensionForce + P.h * fy;
  }

  // Integrate inertial velocity, then express it in the updated body frame.
  // The small-slope heightfield model resolves gravity along the road and
  // spring reactions vertically. Roll and pitch solve physical moments.
  const airScale = airSpeed > 0 ? V.drag / airSpeed : 0;
  const airFx = -airScale * airX, airFy = -airScale * airY;
  Fx += airFx - P.m * g * Math.sin(V.gPitch);
  Fy += airFy - P.m * g * Math.sin(V.gRoll);
  pitchMoment -= (P.dragHeight - P.h) * airFx;
  rollMoment -= (P.dragHeight - P.h) * airFy;
  pitchMoment -= P.a * V.downFront - P.b * V.downRear;
  const sprungMass = P.m - 4 * P.unsprungMass;
  V.heaveV += (Fz - sprungMass * g * Math.cos(V.gPitch) * Math.cos(V.gRoll) - V.down) / sprungMass * dt;
  V.pitchV += pitchMoment / P.Ipitch * dt;
  V.rollV += rollMoment / P.Iroll * dt;
  V.bodyY += V.heaveV * dt; V.bodyPitch += V.pitchV * dt; V.bodyRoll += V.rollV * dt;

  V.axInstant = Fx / P.m; V.ayInstant = Fy / P.m; V.yawAcceleration = Mz / P.Izz;
  V.ax += (V.axInstant - V.ax) * 0.18; V.ay += (V.ayInstant - V.ay) * 0.18;
  const vx = V.vx + V.axInstant * dt, vy = V.vy + V.ayInstant * dt;
  const worldX = vx * c - vy * s, worldZ = vx * s + vy * c;
  V.r += V.yawAcceleration * dt; V.yaw += V.r * dt;
  if (V.yaw > PI) { V.yaw -= TAU; V.pyaw -= TAU; }
  else if (V.yaw < -PI) { V.yaw += TAU; V.pyaw += TAU; }
  V.x += worldX * dt; V.z += worldZ * dt;
  const endC = Math.cos(V.yaw), endS = Math.sin(V.yaw);
  V.vx = worldX * endC + worldZ * endS; V.vy = -worldX * endS + worldZ * endC;
  vehicleCollide();
  vehicleGround(0.35);
  V.heave = V.bodyY - V.y; V.pitch = V.gPitch - V.bodyPitch; V.roll = V.bodyRoll - V.gRoll;
  // estatísticas da volta
  V.ctl[0] = throttle; V.ctl[1] = brake;
  V.time += dt; V.steps++;
  let ds = V.s - V.lastS; if (ds < -TRK.L / 2) { ds += TRK.L; V.laps++; V.regenLap = 0; } else if (ds > TRK.L / 2) { ds -= TRK.L; V.laps--; }
  V.lapS += ds; V.lastS = V.s;
  let off = 0; for (let i = 0; i < 4; i++) if (V.wzone[i] !== ZONE.ASPHALT && V.wzone[i] !== ZONE.KERB && V.wzone[i] !== ZONE.PIT) off++;
  if (off > 0) V.offCount++;
}
function springRate(i) { return i < 2 ? VP.springF : VP.springR; }
function staticCompression(i) {
  return (VP.m - 4 * VP.unsprungMass) * GRAVITY * (i < 2 ? VP.b : VP.a) / (2 * VP.L * springRate(i));
}
function suspensionSample(i, antiRoll, dt) {
  const V = VEH, P = VP, w = V.tyre[i], x = WLX[i], z = WLZ[i];
  const body = V.bodyY + x * V.bodyPitch + z * V.bodyRoll;
  const bodySpeed = V.heaveV + x * V.pitchV + z * V.rollV;
  const installedLength = P.restLength - staticCompression(i);
  const travel = w.hubY - body;
  const spring = springRate(i), damper = (i < 2 ? P.damperF : P.damperR) * (w.hubV < bodySpeed ? P.rebound : 1);
  const bump = P.bumpRate * (Math.max(0, travel - P.compression) + Math.min(0, travel + P.extension));
  const preload = spring * (P.restLength - installedLength);
  const weight = P.unsprungMass * GRAVITY;
  const tyreCompression = V.wy[i] - w.hubY + (preload + weight) / P.tyreVerticalRate;
  const baseForce = preload + spring * travel + antiRoll + bump - damper * bodySpeed;
  const stiffness = spring + (travel > P.compression || travel < -P.extension ? P.bumpRate : 0);
  const effectiveMass = P.unsprungMass + dt * (damper + dt * stiffness);
  const momentum = P.unsprungMass * w.hubV - dt * (baseForce + weight);
  // Unilateral tyre spring. An airborne wheel integrates without contact.
  let hubV = momentum / effectiveMass;
  if (tyreCompression - hubV * dt > 0) {
    hubV = (momentum + dt * P.tyreVerticalRate * tyreCompression) / (effectiveMass + dt * dt * P.tyreVerticalRate);
  }
  w.hubV = hubV; w.hubY += hubV * dt;
  w.compression = travel + hubV * dt + (P.restLength - installedLength);
  w.suspensionForce = baseForce + (damper + dt * stiffness) * hubV;
  V.susp[i] = clamp(w.hubY - body, -P.extension, P.compression);
  V.fz[i] = Math.max(0, P.tyreVerticalRate * (tyreCompression - hubV * dt));
}

function powertrainStep(keys, throttle, brake, dt) {
  const V = VEH, P = VP, wheelW = (V.omega[2] + V.omega[3]) / 2;
  let ratio = (V.gear ? P.gears[V.gear - 1] : -P.rev) * P.final;
  const shaftRpm = wheelW * ratio * RPM_PER_RAD;
  V.shiftLeft = Math.max(0, V.shiftLeft - dt);
  V.shifted = Math.min(0, V.shifted + dt * 1.5);
  if (V.autoReq) { V.manual = 0; V.autoReq = 0; }
  if (V.gear) {
    let next = V.gear;
    if (V.shiftReq) {
      const direction = Math.sign(V.shiftReq);
      V.shiftReq -= direction; V.manual = 1;
      const candidate = V.gear + direction;
      if (candidate >= 1 && candidate <= P.gears.length &&
          Math.abs(wheelW * P.gears[candidate - 1] * P.final) * RPM_PER_RAD <= P.maxRpm) next = candidate;
      else V.shifted = -1;
    } else if (!V.manual && V.shiftLeft === 0) {
      const groundW = Math.max(0, (V.tyre[2].vl + V.tyre[3].vl) * 0.5 / P.R, V.vx / P.R);
      const shiftRpm = Math.min(shaftRpm, groundW * (1 + P.tcTarget) * ratio * RPM_PER_RAD);
      if (shiftRpm > P.upshiftRpm && V.gear < P.gears.length) next++;
      else if (V.gear > 1 && shaftRpm * P.gears[V.gear - 2] / P.gears[V.gear - 1] < P.downshiftRpm) next--;
    }
    if (next !== V.gear) {
      V.gear = next; V.shiftLeft = P.shiftTime; V.clutch = 0;
      ratio = P.gears[next - 1] * P.final;
    }
  }
  const slip = Math.max(V.tyre[2].kappa, V.tyre[3].kappa) * Number(V.gear > 0);
  const tcRate = V.tc && throttle > 0.05 && slip > P.tcTarget ? -P.tcRelease * Math.min(1, (slip - P.tcTarget) / P.tcTarget) : P.tcApply;
  V.tcScale = clamp(V.tc ? V.tcScale + tcRate * dt : 1, 0, 1);

  const idle = P.idleRpm / RPM_PER_RAD, shaft = wheelW * ratio;
  const launchRpm = V.gear ? P.launchRpm : P.reverseLaunchRpm;
  const launch = (P.idleRpm + (launchRpm - P.idleRpm) * throttle) / RPM_PER_RAD;
  const limiter = V.gear ? P.maxRpm : P.reverseRpm;
  const combustion = V.engineW * RPM_PER_RAD < limiter ? engineTorque(V.engineW * RPM_PER_RAD) * throttle * V.tcScale : 0;
  const engineDrag = P.engineDrag * V.engineW;
  const idleTorque = clamp((idle - V.engineW) * P.idleGain + engineDrag - combustion, 0, engineTorque(P.idleRpm));
  const freeEngine = Math.max(0, V.engineW + (combustion + idleTorque - engineDrag) / P.engineI * dt);
  const coupled = brake < 0.25;
  const engage = coupled && V.shiftLeft === 0 && (throttle > 0.01 || shaft > idle) ? 1 : 0;
  V.clutch += clamp(engage - V.clutch, -P.clutchRate * dt, P.clutchRate * dt);
  const compliance = dt * (1 / P.engineI + ratio * ratio / (2 * P.wheelI));
  const synchronization = (freeEngine - shaft) / (1 / P.clutchViscosity + compliance);
  const launchLimit = shaft < launch ? Math.max(0, (freeEngine - launch) * P.engineI / dt) : P.clutchMax;
  const clutchLimit = P.clutchMax * V.clutch;
  const clutch = clamp(synchronization, -clutchLimit, Math.min(clutchLimit, launchLimit * V.clutch));
  V.engineW = freeEngine - clutch * dt / P.engineI;
  V.rpm = V.engineW * RPM_PER_RAD; V.engineT = combustion + idleTorque - engineDrag; V.enginePower = V.engineT * V.engineW;

  // Hybrid motor torque is measured at the driven axle. Battery energy follows
  // shaft work and efficiency. Regenerative torque contributes to braking.
  V.boost = Number(Boolean(keys & K_BOOST) && throttle > 0.5 && V.ers > 0 && V.gear > 0);
  const kmh = Math.max(0, V.vx) * 3.6;
  const cutStart = V.boost ? 337 : 290, cutEnd = V.boost ? 360 : 345;
  const taper = clamp((cutEnd - kmh) / (cutEnd - cutStart), 0, 1);
  const launchDeployment = 0.21 + 0.79 * clamp(kmh / 145, 0, 1);
  const longStraightDeployment = 1 - 0.82 * clamp((kmh - 178) / 52, 0, 1);
  const motorLimit = (V.boost ? P.kBoost : P.kMax) * taper * throttle * V.tcScale * launchDeployment * longStraightDeployment;
  const deployed = V.gear > 0 ? Math.min(motorLimit, V.ers * P.battJ * P.electricalEfficiency / dt) : 0;
  const regen = V.gear > 0 && wheelW > 0 && V.vx > 12 && Math.min(V.tyre[2].abs, V.tyre[3].abs) > 0.86
    ? brake * P.regenMax + Math.max(0, 1 - 5 * throttle) * (1 - brake) * P.coastRegen : 0;
  const energyLimit = Math.min((1 - V.ers) * P.battJ, Math.max(0, P.regenLapJ - V.regenLap));
  const harvest = Math.min(regen, energyLimit / (dt * P.electricalEfficiency));
  const motorTorque = deployed / Math.max(35, wheelW);
  const mechanicalRear = V.brakeTorque * (1 - V.frontBias);
  const regenTorque = V.brakePressure > 0.01 ? Math.min(harvest / Math.max(35, wheelW), mechanicalRear * 0.20)
    : harvest / Math.max(35, wheelW);
  V.regenBrake = V.brakePressure > 0.01 ? regenTorque : 0;
  V.regenPower = Math.max(0, regenTorque * wheelW * P.electricalEfficiency);
  V.regenLap += V.regenPower * dt;
  V.kW = motorTorque * Math.max(0, wheelW);
  V.ers = clamp(V.ers + (regenTorque * wheelW * P.electricalEfficiency - V.kW / P.electricalEfficiency) * dt / P.battJ, 0, 1);
  const output = clutch * ratio;
  return (clutch >= 0 ? output * P.eff : output / P.eff) + motorTorque - regenTorque;
}

function resistedOmega(free, torque, dt) {
  return Math.sign(free) * Math.max(0, Math.abs(free) - torque * dt / VP.wheelI);
}
function tyreStep(i, speed, dt) {
  const V = VEH, P = VP, w = V.tyre[i], front = i < 2, load = V.fz[i];
  w.zone = V.wzone[i];
  const surface = SURFACE[w.zone];
  w.angle = front ? ackermann(V.steer, i === 1) : 0;
  const c = Math.cos(w.angle), s = Math.sin(w.angle);
  const vx = V.vx - V.r * WLZ[i], vy = V.vy + V.r * WLX[i];
  const vl = vx * c + vy * s, vt = -vx * s + vy * c;
  const reference = Math.max(Math.abs(vl), P.slipSpeed);
  w.vl = vl; w.alpha = Math.atan2(vt, reference);
  if (P.abs && Math.abs(vl) > P.absMinSpeed && V.brakePressure > 0.01) {
    const brakeSlip = -w.kappa * Math.sign(vl);
    const rate = clamp((P.absTarget - brakeSlip) * P.absGain, -P.absRelease, P.absApply);
    w.abs = clamp(w.abs + rate * dt, 0, 1);
  } else w.abs = 1;

  const axleBrake = V.brakeTorque * (front ? V.frontBias : 1 - V.frontBias) - (front ? 0 : V.regenBrake);
  const fade = 1 - 0.18 * clamp((w.discC - 1000) / 250, 0, 1);
  w.brake = Math.max(0, axleBrake * 0.5 * w.abs * fade);
  const heating = w.brake * Math.abs(V.omega[i]) / P.discHeatCapacity;
  w.discC = Math.max(400, w.discC + dt * (heating - (w.discC - 400) * P.brakeCooling * (1 + speed / 30)));
  const resist = w.brake + surface.rolling * load * P.R;
  const free = V.omega[i] + w.drive * dt / P.wheelI;
  const cap = P.mu * load * Math.pow(Math.max(load, 1) / P.tyreRefLoad, -P.ls) * (front ? 1 : P.rearGrip);
  w.capX = cap * surface.x; w.capY = cap * surface.y;
  const shape = P.B * (front ? 1 : P.rearCornering);
  const lateralDemand = -w.capY * Math.sin(P.C * Math.atan(shape * w.alpha));
  w.demandY = -w.capY * P.C * shape * w.alpha;
  const lateralUse = cap > 0 ? lateralDemand / w.capY : 0;
  // Backward-Euler wheel reaction. The residual is monotone through a locked
  // wheel, and the friction ellipse is evaluated at the same solved slip.
  let lo = -w.capX, hi = w.capX, fx = 0;
  if (cap > 0) {
    for (let j = 0; j < P.tyreIterations; j++) {
      fx = (lo + hi) / 2;
      const omega = resistedOmega(free - fx * P.R * dt / P.wheelI, resist, dt);
      const slip = (P.R * omega - vl) / reference;
      const longUse = Math.tanh(P.longitudinalShape * slip);
      const predicted = w.capX * longUse / Math.max(1, Math.hypot(longUse, lateralUse));
      if (Math.abs(predicted - fx) < 0.001) { lo = hi = fx; break; }
      if (predicted > fx) lo = fx; else hi = fx;
    }
    fx = (lo + hi) / 2;
  }
  let omega = resistedOmega(free - fx * P.R * dt / P.wheelI, resist, dt);
  let kappa = (P.R * omega - vl) / reference;
  // Sliding friction falls smoothly after large slip. Enforce the reduced
  // coupled limit and recompute wheel reaction using the force actually applied.
  const slide = 1 - (1 - P.tyreSlide) * clamp((Math.abs(kappa) - 0.17) / 0.83, 0, 1);
  // Recover the requested longitudinal fraction before applying the shared ellipse.
  const demandUse = Math.tanh(P.longitudinalShape * kappa);
  const share = slide / Math.max(1, Math.hypot(demandUse, lateralUse));
  const slidingCap = w.capX * Math.sqrt(Math.max(0, slide * slide - (lateralUse * share) ** 2));
  fx = clamp(fx, -slidingCap, slidingCap);
  omega = resistedOmega(free - fx * P.R * dt / P.wheelI, resist, dt);
  kappa = (P.R * omega - vl) / reference;
  V.omega[i] = omega; V.spin[i] += omega * dt;
  if (Math.abs(V.spin[i]) > 32 * TAU) {
    const offset = Math.trunc(V.spin[i] / TAU) * TAU;
    V.spin[i] -= offset; V.pspin[i] -= offset;
  }
  w.kappa = kappa; w.demandX = w.capX * P.longitudinalShape * kappa;
  w.fx = fx; w.fy = lateralDemand * share;
  w.use = cap > 0 ? Math.hypot(fx / w.capX, w.fy / w.capY) : 0;
  const skid = Math.max(clamp((Math.abs(kappa) - 0.11) / 0.6, 0, 1), clamp((Math.abs(w.alpha) - 0.13) / 0.25, 0, 1));
  const dust = surface.rolling > 0.03 ? clamp(speed / 12, 0, 0.6) : 0;
  V.slip[i] += (Math.max(skid, dust) - V.slip[i]) * 0.3;
}

function vehicleCollide() {
  const V = VEH, P = VP;
  // The complete hull and one step's motion fit inside the paved course.
  const envelope = Math.hypot(Math.max(P.wallFront, P.wallRear), P.halfW) + Math.hypot(V.x - V.px, V.z - V.pz) + P.wallSkin;
  if (Math.abs(V.d) + envelope < TRK.hw) return;
  const c = Math.cos(V.yaw), s = Math.sin(V.yaw);
  const pc = Math.cos(V.pyaw), ps = Math.sin(V.pyaw);
  let vx = V.vx * c - V.vy * s, vz = V.vx * s + V.vy * c;
  for (let i = 0; i < 4; i++) {
    const lx = i < 2 ? P.wallFront : -P.wallRear, lz = i & 1 ? P.halfW : -P.halfW;
    const rx = c * lx - s * lz, rz = s * lx + c * lz;
    _gq[0] = V.x + rx; _gq[1] = V.z + rz; trackLocateQ(V.hint, _gq);
    if (Math.abs(_gq[3]) > 90) trackLocateQ(-1, _gq);
    const d = _gq[3], a = _gq[4] | 0, f = _gq[5], b = (a + 1) % TRK.N, rail = d < 0 ? TRK.barL : TRK.barR;
    const distance = (a + f) * TRK.ds, sr = distance > TRK.L / 2 ? distance - TRK.L : distance;
    const limit = rail[a] + (rail[b] - rail[a]) * f;
    let side = d < 0 ? 1 : -1;
    let penetration = Math.abs(d) - ((d < 0 ? limit : outerRail(sr, limit)) - P.wallSkin);
    const pit = TRK.pit;
    if (d > 0 && sr >= pit.wallStart && sr < pit.wallEnd) {
      // Use the chassis's previous corner to determine which side of the
      // separating wall this contact approached from.
      const ox = V.px + pc * lx - ps * lz;
      const oz = V.pz + ps * lx + pc * lz;
      const oldD = d + (oz - (V.z + rz)) * TRK.tx[a] - (ox - (V.x + rx)) * TRK.tz[a];
      const face = oldD < pit.wallD ? -1 : 1;
      const wallDepth = P.wallSkin - face * (d - pit.wallD);
      if (wallDepth > penetration && Math.abs(d - pit.wallD) < 1.3) {
        side = face; penetration = wallDepth;
      }
    }
    if (!(penetration > 0)) continue;
    const tx = TRK.tx[a] + (TRK.tx[b] - TRK.tx[a]) * f, tz = TRK.tz[a] + (TRK.tz[b] - TRK.tz[a]) * f;
    const scale = side / Math.hypot(tx, tz), nx = -tz * scale, nz = tx * scale;
    V.x += nx * penetration; V.z += nz * penetration;
    const vn = (vx - V.r * rz) * nx + (vz + V.r * rx) * nz;
    if (vn >= 0) continue;
    const bounce = -vn > P.wallBounceSpeed ? P.wallRestitution : 0;
    const rn = rx * nz - rz * nx;
    const effectiveN = 1 / P.m + rn * rn / P.Izz;
    const jtX = -nz, jtZ = nx, rt = rx * jtZ - rz * jtX;
    const effectiveT = 1 / P.m + rt * rt / P.Izz, coupling = rn * rt / P.Izz;
    const targetN = -(1 + bounce) * vn;
    const vt = (vx - V.r * rz) * jtX + (vz + V.r * rx) * jtZ;
    const trialT = (-vt * effectiveN - targetN * coupling) / (effectiveN * effectiveT - coupling * coupling);
    const tangentRatio = clamp(trialT * effectiveN / Math.max(targetN - coupling * trialT, Number.EPSILON), -P.wallMu, P.wallMu);
    const normal = targetN / (effectiveN + coupling * tangentRatio), tangent = tangentRatio * normal;
    vx += (normal * nx + tangent * jtX) / P.m; vz += (normal * nz + tangent * jtZ) / P.m;
    V.r += (rn * normal + rt * tangent) / P.Izz; V.hits++;
    const severity = clamp(normal / (P.m * 14), 0, 1);
    if (severity > 0.085 && (V.impact < 0.16 || severity > V.impact * 1.4)) {
      V.impact = severity; V.impactCount++;
      V.impactX = V.x + rx; V.impactZ = V.z + rz; V.impactNx = nx; V.impactNz = nz;
    }
  }
  V.vx = vx * c + vz * s; V.vy = -vx * s + vz * c;
}
