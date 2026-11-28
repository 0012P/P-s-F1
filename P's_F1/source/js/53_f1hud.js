
const F1H = {
  active: false, nextDraw: 0, hud: null, map: null, mapImage: null, panels: null,
  prefs: { driving: true, minimap: false, stats: false, dashboard: true, telemetry: false,
    chassis: true, tyres: true, powertrain: true, aero: true, forces: true },
};
function f1Init() {
  const H = F1H;
  H.hud = $('drive-hud'); H.map = $('minimap'); H.panels = $('engineering');
  try {
    const saved = JSON.parse(localStorage.getItem('psf1-display'));
    for (const key of Object.keys(H.prefs)) if (typeof saved?.[key] === 'boolean') H.prefs[key] = saved[key];
  } catch { /* Display preferences remain usable without local storage. */ }
  for (const box of document.querySelectorAll('[data-display]')) {
    box.checked = H.prefs[box.dataset.display];
    box.addEventListener('change', () => f1Preference(box.dataset.display, box.checked));
  }
  const sensitivity = $('steering-sensitivity'), sensitivityValue = $('steering-value');
  const graphics = $('graphics-quality');
  try {
    const saved = localStorage.getItem('psf1-steering');
    if (saved !== null && Number.isFinite(Number(saved))) steeringSensitivity = clamp(Number(saved), 0, 100);
  } catch { /* Defaults apply when storage is unavailable. */ }
  sensitivity.value = steeringSensitivity;
  sensitivityValue.value = sensitivity.value;
  sensitivity.addEventListener('input', () => {
    steeringSensitivity = Number(sensitivity.value);
    sensitivityValue.value = sensitivity.value;
    try { localStorage.setItem('psf1-steering', sensitivity.value); } catch { /* Session only. */ }
  });
  graphics.value = graphicsQuality();
  graphics.addEventListener('change', () => {
    try {
      localStorage.setItem('psf1-graphics', graphics.value);
      $('graphics-status').textContent = 'Applies the next time the page loads.';
    } catch {
      $('graphics-status').textContent = 'This browser blocked saving the graphics setting.';
    }
  });
  const size = 240, map = H.mapImage = document.createElement('canvas');
  map.width = map.height = size;
  const width = TRK.bx1 - TRK.bx0, height = TRK.bz1 - TRK.bz0;
  const scale = H.mapScale = (size - 20) / Math.max(width, height);
  H.mapX = (size - width * scale) / 2 - TRK.bx0 * scale;
  H.mapZ = (size - height * scale) / 2 - TRK.bz0 * scale;
  const g = map.getContext('2d');
  g.beginPath();
  for (let i = 0; i < TRK.N; i += 3) {
    const x = TRK.x[i] * scale + H.mapX, y = TRK.z[i] * scale + H.mapZ;
    if (i) g.lineTo(x, y); else g.moveTo(x, y);
  }
  g.closePath(); g.lineJoin = 'round';
  g.lineWidth = 9; g.strokeStyle = '#111922'; g.stroke();
  g.lineWidth = 4; g.strokeStyle = '#e5eef5'; g.stroke();
}
function f1Preference(key, value) {
  F1H.prefs[key] = value;
  const box = document.querySelector('[data-display="' + key + '"]');
  if (box) box.checked = value;
  try { localStorage.setItem('psf1-display', JSON.stringify(F1H.prefs)); } catch { /* Session-only preference. */ }
  f1Show(F1H.active);
}
function f1Show(on) {
  const H = F1H, p = H.prefs;
  H.active = on;
  H.hud.hidden = !on || !p.driving;
  H.map.hidden = !on || !p.minimap;
  H.panels.hidden = !on || !p.telemetry;
  for (const panel of H.panels.querySelectorAll('[data-panel]')) panel.hidden = !p[panel.dataset.panel];
  const stats = on && p.stats;
  UI.stats = p.stats;
  if (HUD.stats !== stats) hudStats(stats);
  if (UI.st !== ST.BENCH && PERF.on !== stats) perfAttach(stats, 12);
  H.nextDraw = 0;
}
function f1Fmt(t) {
  const minutes = Math.floor(t / 60);
  return minutes + ':' + (t - minutes * 60).toFixed(3).padStart(6, '0');
}
function f1Frame() {
  const H = F1H, V = VEH;
  const now = performance.now();
  if (now < H.nextDraw) return;
  H.nextDraw = now + 1000 / 30;
  const speed = Math.hypot(V.vx, V.vy) * 3.6;
  if (!H.hud.hidden) {
    H.hud.classList.toggle('cockpit', GS.cam === 3);
    $('drive-speed').textContent = Math.round(speed);
    $('drive-gear').textContent = V.gear || 'R';
    $('drive-rpm').textContent = Math.round(V.rpm) + ' rpm';
    $('drive-tach').value = V.rpm;
    $('drive-tach').hidden = GS.cam === 3 && !H.prefs.dashboard;
    $('drive-lap').textContent = 'Lap ' + Math.max(1, V.laps + 1) + (LAP[3] ? '  ' + f1Fmt(V.time - LAP[0]) : '');
    $('drive-warning').textContent = V.zone === ZONE.PIT ? 'Pit lane' : V.shifted < 0 ? 'Shift refused' : V.rpm >= VP.maxRpm - 200 ? 'Shift' : '';
  }
  if (!H.map.hidden) {
    const g = H.map.getContext('2d');
    g.clearRect(0, 0, H.map.width, H.map.height);
    g.drawImage(H.mapImage, 0, 0);
    g.beginPath(); g.arc(V.x * H.mapScale + H.mapX, V.z * H.mapScale + H.mapZ, 6, 0, TAU);
    g.fillStyle = '#ffbb57'; g.fill();
  }
  if (!H.panels.hidden) engineeringFrame(speed);
}
function engineeringFrame(speed) {
  const V = VEH, P = VP, config = F1H.prefs, deg = 180 / Math.PI;
  const n = (value, places = 2) => value.toFixed(places);
  if (config.chassis) $('eng-chassis').textContent =
    n(P.m, 0) + ' kg   ' + n(speed, 1) + ' km/h\n' +
    'vx ' + n(V.vx) + '   vy ' + n(-V.vy) + ' m/s\n' +
    'ax ' + n(V.axInstant) + '   ay ' + n(-V.ayInstant) + ' m/s²\n' +
    'Yaw ' + n(-V.r) + ' rad/s   ' + n(-V.yawAcceleration) + ' rad/s²\n' +
    'Roll ' + n(V.bodyRoll * deg) + '°   Pitch ' + n(-V.bodyPitch * deg) + '°\n' +
    'Input ' + n(-V.steerInput) + '   Rack ' + n(-V.steer * deg) + '°\n' +
    'FL ' + n(-V.tyre[0].angle * deg) + '°   FR ' + n(-V.tyre[1].angle * deg) + '°   Rate ' + n(-V.steerRate * deg) + '°/s';
  if (config.tyres) {
    for (let i = 0; i < 4; i++) {
      const w = V.tyre[i], load = V.fz[i];
      $('eng-tyre-' + i).textContent = SURFACE[w.zone].name +
        '  ω ' + n(V.omega[i], 1) + ' rad/s  v ' + n(w.vl, 1) + ' m/s\n' +
        'κ ' + n(w.kappa, 3) + '  α ' + n(-w.alpha * deg, 1) + '°  Fz ' + n(load, 0) + ' N\n' +
        'Requested Fx/Fy ' + n(w.demandX, 0) + '/' + n(-w.demandY, 0) + ' N\n' +
        'Applied Fx/Fy ' + n(w.fx, 0) + '/' + n(-w.fy, 0) + ' N\n' +
        'μx/μy ' + n(load ? w.capX / load : 0) + '/' + n(load ? w.capY / load : 0) +
        '   Use ' + n(100 * w.use, 0) + '%  ABS ' + n(100 * w.abs, 0) + '%';
    }
  }
  if (config.powertrain) $('eng-powertrain').textContent =
    n(V.rpm, 0) + ' rpm   Gear ' + (V.gear || 'R') + '   Clutch ' + n(100 * V.clutch, 0) + '%\n' +
    'Engine ' + n(V.engineT, 0) + ' N·m   ' + n(V.enginePower / 1000, 1) + ' kW\n' +
    'RL/RR ' + n(V.tyre[2].drive, 0) + '/' + n(V.tyre[3].drive, 0) + ' N·m\n' +
    'Throttle ' + n(100 * V.ctl[0], 0) + '%   Brake ' + n(100 * V.ctl[1], 0) + '%\n' +
    'Pedal ' + n(V.brakePressure * P.brakePedalKg, 0) + ' kgf   Discs ' + V.tyre.map(w => n(w.discC, 0)).join('/') + ' C\n' +
    'Harvest ' + n(V.regenPower / 1000, 1) + ' kW   ' + n(V.regenLap / 1e6, 2) + ' MJ/lap\n' +
    'ERS ' + n(100 * V.ers, 0) + '%   ' + n(V.kW / 1000, 1) + ' kW';
  if (config.aero) $('eng-aero').textContent =
    'Drag ' + n(V.drag, 0) + ' N   Downforce ' + n(V.down, 0) + ' N\n' +
    'Front ' + n(V.downFront, 0) + ' N   Rear ' + n(V.downRear, 0) + ' N';
  if (config.forces) engineeringForces();
}
function engineeringForces() {
  const canvas = $('eng-forces'), g = canvas.getContext('2d'), V = VEH;
  g.clearRect(0, 0, canvas.width, canvas.height);
  const cx = canvas.width / 2, cy = canvas.height / 2;
  g.strokeStyle = '#647786'; g.lineWidth = 1; g.strokeRect(cx - 27, cy - 60, 54, 120);
  let maxForce = 1000;
  for (const w of V.tyre) maxForce = Math.max(maxForce, Math.hypot(w.fx, w.fy));
  const scale = 42 / maxForce;
  g.fillStyle = '#cad5dd'; g.font = '11px system-ui';
  g.fillText('↑ Forward', 10, 16);
  g.fillText('Vector scale ' + (maxForce / 1000).toFixed(1) + ' kN', 10, canvas.height - 7);
  for (let i = 0; i < 4; i++) {
    const w = V.tyre[i], c = Math.cos(w.angle), s = Math.sin(w.angle);
    const x = cx + WLZ[i] * 35, y = cy - WLX[i] * 23;
    const dx = (w.fx * s + w.fy * c) * scale, dy = -(w.fx * c - w.fy * s) * scale;
    g.fillStyle = '#6ae6bc'; g.beginPath(); g.arc(x, y, 3, 0, TAU); g.fill();
    if (Math.hypot(dx, dy) < 1) continue;
    const a = Math.atan2(dy, dx), endX = x + dx, endY = y + dy;
    g.strokeStyle = '#6ae6bc'; g.lineWidth = 2; g.beginPath();
    g.moveTo(x, y); g.lineTo(endX, endY);
    for (const d of [-0.45, 0.45]) {
      g.moveTo(endX, endY); g.lineTo(endX - 6 * Math.cos(a + d), endY - 6 * Math.sin(a + d));
    }
    g.stroke();
  }
}
