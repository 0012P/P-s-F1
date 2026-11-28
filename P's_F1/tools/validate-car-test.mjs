
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = name => fs.readFileSync(new URL('../source/' + name, import.meta.url), 'utf8');
const source = read('js/50_som.js') + '\n' + read('js/52_ui.js') + '\n' + read('js/54_pause_camera.js');
const template = read('shell.html');
const elements = new Map(Array.from(template.matchAll(/id="([^"]+)"/g), ([, id]) => [id, {
  hidden: false, style: {}, value: id === 'test-listener' ? 3 : 0,
  focus() {}, blur() {}, setAttribute(key, value) { this[key] = value; },
}]));
const events = new Map(), windowEvents = new Map(), canvasEvents = new Map();
const canvas = elements.get('c');
Object.assign(canvas, {
  addEventListener(name, fn) { canvasEvents.set(name, fn); },
  classList: { add() {}, remove() {} },
  setPointerCapture() {}, releasePointerCapture() {}, hasPointerCapture() { return true; },
});
const rendered = [];
const frames = [];
const context = vm.createContext({
  assert, console, Math, VP: { idleRpm: 3600, maxRpm: 15000 }, performance: { now: () => 1000 },
  document: { getElementById: id => elements.get(id), addEventListener: (event, fn) => events.set(event, fn) },
  addEventListener(name, fn) { const callbacks = windowEvents.get(name) || []; callbacks.push(fn); windowEvents.set(name, callbacks); }, windowEvents, canvasEvents,
  clamp: (v, a, b) => Math.min(b, Math.max(a, v)),
  R: { cam: { pos: new Float32Array([0, 3, 1]), fwd: new Float32Array([1, 0, 0]), fovy: 0.9 }, casc: {} },
  setCamera: (...args) => rendered.push(args), renderFrame: () => frames.push('render'),
  rendered, frames, hudInit() {}, f1Init() {}, hudShow() {}, _lastT: 0,
  LAP: new Float64Array(4), localStorage: {getItem() { return null; }},
  GS: { ai: false, frozen: false, freeCam: false, replayOn: false },
  gameRestart() {}, setTimeout() {},
});
const checks = `
uiWarmup = () => {};
sndStart = () => { SND.ctx = { state: 'running', resume() {} }; SND.ok = true; };
uiInit();
assert.equal(UI.st, ST.INICIO);
assert.equal($('home-page').hidden, false);
$('car-test-open').onclick();
assert.equal(UI.st, ST.CARTEST);
assert.equal($('test-page').hidden, false);
assert.equal(SND.run, true);
assert.equal(uiFrame(1000), true);
assert.equal(SND.sc[1], 3600);
assert.equal(SND.sc[0] & 16, 16);
$('test-throttle').value = 100; $('test-throttle').oninput();
for (let i = 1; i <= 60; i++) uiFrame(1000 + i * 20);
assert.ok(SND.sc[1] > 14500 && SND.sc[2] === 1000);
$('test-sweep').onclick();
for (let i = 1; i <= 400; i++) uiFrame(2200 + i * 20);
assert.equal(DYNO.sweepStart, null);
assert.ok(DYNO.rpm < 3900);
$('test-mute').onclick();
assert.equal(SND.sc[0] & 2, 2);
$('test-home').onclick();
assert.equal(SND.dyno, false);
assert.equal(SND.run, false);
assert.equal(SND.sc[0] & 16, 0);
$('b0').onclick();
assert.equal(UI.st, ST.JOGO);
assert.equal(SND.run, true);
uiPause();
assert.equal(UI.st, ST.PAUSA);
assert.equal(SND.run, false);
assert.equal(PAUSE_CAM.dirty, true);
const pointer = { pointerId: 4, button: 0, clientX: 10, clientY: 10, preventDefault() {} };
canvasEvents.get('pointerdown')(pointer);
canvasEvents.get('pointermove')({...pointer, clientX: 130, clientY: 20});
pauseCameraFrame(100);
assert.equal(frames.length, 1);
assert.notEqual(rendered[0][5], 1, 'pointer drag changes aim');
assert.equal(uiFrame(110), true, 'paused mode skips simulation');
canvasEvents.get('pointerup')(pointer);
for (const cb of windowEvents.get('keydown')) cb({ code: 'KeyW', preventDefault() {} });
pauseCameraFrame(150);
assert.equal(frames.length, 2);
assert.ok(rendered[1][0] > rendered[0][0], 'fly forward moves eye');
const wheeled = PAUSE_CAM.pos[0];
canvasEvents.get('wheel')({ deltaY: -100, deltaMode: 0, preventDefault() {} });
assert.ok(PAUSE_CAM.pos[0] > wheeled, 'scroll moves eye');
$('home-back').onclick();
assert.equal(PAUSE_CAM.keys.size, 0);
assert.equal(GS.cut, true);
assert.equal(UI.st, ST.INICIO);

function samples(rate, rpm, load, view = 3) {
  const synth = sndCore(rate);
  synth.ctl.set([1 | 16 | (view << 2), rpm, load, 0, 0, 0, 0, 0, 0, 0, 10000]);
  const left = new Float32Array(rate), right = new Float32Array(rate);
  synth.render(left, right, 0, rate);
  const stable = left.subarray(rate / 2);
  let ssq = 0, peak = 0;
  for (const sample of stable) {
    assert.ok(Number.isFinite(sample));
    ssq += sample * sample;
    peak = Math.max(peak, Math.abs(sample));
  }
  assert.ok(peak <= 1 && peak > 0.007, 'audio bounds');
  return { stable, rms: Math.sqrt(ssq / stable.length), peak };
}
function tone(sample, rate, frequency) {
  let cosine = 0, sine = 0;
  for (let i = 0; i < sample.length; i++) {
    const phase = i * frequency * Math.PI * 2 / rate;
    cosine += sample[i] * Math.cos(phase); sine += sample[i] * Math.sin(phase);
  }
  return Math.hypot(cosine, sine) * 2 / sample.length;
}
for (const rate of [44100, 48000]) {
  for (const rpm of [3600, 8000, 12000, 14800]) {
    const audio = samples(rate, rpm, 760);
    const firing = rpm / 20;
    assert.ok(tone(audio.stable, rate, firing) > 0.014, 'six-cylinder firing tone at ' + rpm);
    assert.ok(tone(audio.stable, rate, firing) > tone(audio.stable, rate, firing * 0.94) * 5);
  }
  const outside = samples(rate, 12000, 800, 0), inCar = samples(rate, 12000, 800);
  assert.ok(inCar.rms > outside.rms * 1.3);
  assert.ok(inCar.rms > samples(rate, 12000, 0).rms * 2);
  console.log({ rate, cockpitDbAboveTrackside: +(20 * Math.log10(inCar.rms / outside.rms)).toFixed(2), peak: inCar.peak });
}

const gear = sndCore(48000);
gear.ctl.set([1, 14000, 1000, 3, 5000, 0, 0, 0, 0, 0, 10000]);
const output = new Float32Array(24000), right = new Float32Array(24000);
gear.render(output, right, 0, output.length);
gear.ctl[1] = 11100; gear.ctl[3] = 4;
gear.render(output, right, 0, output.length);
const rms = values => Math.sqrt(values.reduce((sum, v) => sum + v * v, 0) / values.length);
assert.ok(rms(output.subarray(1500, 3500)) < rms(output.subarray(14000)) * 0.8, 'upshift cut followed by power recovery');
console.log('Home, Car Test, throttle, sweep, mute, return to Drive and audio synthesis passed.');
`;
vm.runInContext(source + '\n' + checks, context, {filename: 'validate-car-test'});
