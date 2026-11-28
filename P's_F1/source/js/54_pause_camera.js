
const PAUSE_CAM = {
  origin: new Float64Array(3), cockpit: false, canvas: null, pos: new Float64Array(3), yaw: 0, pitch: 0, fov: 0,
  forward: new Float64Array(3), right: new Float64Array(3),
  pointer: null, pan: false, x: 0, y: 0, keys: new Set(), last: null, dirty: false,
};
const PAUSE_MOVE = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
function pauseCameraBasis() {
  const p = PAUSE_CAM, c = Math.cos(p.pitch);
  p.forward[0] = Math.cos(p.yaw) * c; p.forward[1] = Math.sin(p.pitch); p.forward[2] = Math.sin(p.yaw) * c;
  p.right[0] = -Math.sin(p.yaw); p.right[2] = Math.cos(p.yaw);
}
function pauseCameraEnter() {
  const p = PAUSE_CAM, cam = R.cam;
  p.pos.set(cam.pos); p.origin.set(cam.pos);
  p.cockpit = GS.cam === 3 && (typeof CAR !== 'undefined') && CAR.interior.on;
  p.yaw = Math.atan2(cam.fwd[2], cam.fwd[0]);
  p.pitch = Math.asin(clamp(cam.fwd[1], -0.999, 0.999));
  p.fov = cam.fovy;
  p.last = null; p.dirty = true; GS.held = 0;
  p.canvas?.classList.add('camera-active');
}
function pauseCameraExit() {
  const p = PAUSE_CAM;
  if (p.pointer !== null && p.canvas?.hasPointerCapture(p.pointer)) p.canvas.releasePointerCapture(p.pointer);
  p.keys.clear(); p.pointer = null; p.last = null;
  p.canvas?.classList.remove('camera-active');
  GS.held = 0; GS.cut = true; GS.chaseInit = false; GS.tvCur = -1;
  R.cam.first = true;
}
function pauseCameraInit(canvas) {
  const p = PAUSE_CAM;
  p.canvas = canvas;
  canvas.addEventListener('pointerdown', event => {
    if (UI.st !== ST.PAUSA || p.pointer !== null || (event.button !== 0 && event.button !== 2)) return;
    p.pointer = event.pointerId; p.pan = event.button === 2 || event.shiftKey;
    p.x = event.clientX; p.y = event.clientY;
    canvas.setPointerCapture(event.pointerId); event.preventDefault();
  });
  canvas.addEventListener('pointermove', event => {
    if (p.pointer !== event.pointerId) return;
    const dx = event.clientX - p.x, dy = event.clientY - p.y;
    p.x = event.clientX; p.y = event.clientY;
    if (p.pan) {
      pauseCameraBasis();
      const panScale = 0.035;
      p.pos[0] -= p.right[0] * dx * panScale;
      p.pos[1] += dy * panScale;
      p.pos[2] -= p.right[2] * dx * panScale;
    } else {
      p.yaw += dx * 0.004;
      p.pitch = clamp(p.pitch - dy * 0.004, -1.53, 1.53);
    }
    p.dirty = true;
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(name, event => { if (p.pointer === event.pointerId) p.pointer = null; });
  }
  canvas.addEventListener('contextmenu', event => { if (UI.st === ST.PAUSA) event.preventDefault(); });
  canvas.addEventListener('wheel', event => {
    if (UI.st !== ST.PAUSA) return;
    event.preventDefault();
    pauseCameraBasis();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 360 : 1;
    const step = clamp(-event.deltaY * unit * 0.026, -35, 35);
    for (let k = 0; k < 3; k++) p.pos[k] += p.forward[k] * step;
    p.dirty = true;
  }, { passive: false });
  addEventListener('keydown', event => {
    if (UI.st !== ST.PAUSA || !PAUSE_MOVE.has(event.code) || event.ctrlKey || event.metaKey ||
        event.target?.matches('input, select, textarea')) return;
    p.keys.add(event.code); event.preventDefault();
  });
  addEventListener('keyup', event => p.keys.delete(event.code));
  addEventListener('blur', () => p.keys.clear());
}
function pauseCameraFrame(now) {
  const p = PAUSE_CAM, dt = p.last === null ? 0 : clamp((now - p.last) / 1000, 0, 0.05);
  p.last = now;
  const k = p.keys;
  const f = Number(k.has('KeyW') || k.has('ArrowUp')) - Number(k.has('KeyS') || k.has('ArrowDown'));
  const r = Number(k.has('KeyD') || k.has('ArrowRight')) - Number(k.has('KeyA') || k.has('ArrowLeft'));
  const u = Number(k.has('KeyE')) - Number(k.has('KeyQ'));
  if (!p.dirty && !f && !r && !u) return;
  pauseCameraBasis();
  const d = dt * (k.has('ShiftLeft') || k.has('ShiftRight') ? 84 : 17) / Math.max(1, Math.hypot(f, r, u));
  const pos = p.pos, look = p.forward, right = p.right;
  for (let i = 0; i < 3; i++) pos[i] += (look[i] * f + right[i] * r) * d;
  pos[1] += u * d;
  R.casc.focusOn = false;
  if (typeof CAR !== 'undefined') CAR.setCockpit(p.cockpit &&
    Math.hypot(pos[0] - p.origin[0], pos[1] - p.origin[1], pos[2] - p.origin[2]) < 0.32);
  setCamera(pos[0], pos[1], pos[2], pos[0] + look[0], pos[1] + look[1], pos[2] + look[2], p.fov);
  // Camera-only rendering leaves the world clock, wheels and vehicle state fixed.
  R.cam.first = true; renderFrame();
  p.dirty = false;
}
