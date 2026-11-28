
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { inflateRawSync } from 'node:zlib';

const source = name => fs.readFileSync(new URL('../source/js/' + name, import.meta.url), 'utf8');
const meshes = []; const ranges = new Map();
const device = { createBindGroup() { return {}; } };
const context = vm.createContext({
  assert, console, Math, meshes, ranges, BUILD: [], R: { drawables: [], transparents: [] },
  G: { dev: device }, WORLD: { active: false, stats: { tris: {}, ranges: {} }, tvCams: [] },
  mkFamily: () => ({}), mkFwdFamily: () => ({}),
  RangeSet: class {
    r = [];
    add(mesh, first) {
      if (!ranges.has(mesh)) ranges.set(mesh, []);
      ranges.get(mesh).push({ first, end: mesh.ni, source: new Error().stack.split('\n')[2].trim() });
    }
    upload(mesh) { meshes.push(mesh); }
  },
});
const code = ['00_math.js', '02_mesh.js', '09_zandvoort.js', '10_track.js',
  '32_props.js', '40_vehicle.js', '45_game.js'].map(source).join('\n');
const eye = vm.runInContext(code + `
trackBuild();
PROPS.regions = new Proxy({}, { get: () => [0, 0, 0.12, 0.12] });
atlasBuild = () => {
  PROPS.nBrands = 9;
  return { createView() {} };
};
MeshBuilder.prototype.upload = function () { meshes.push(this); return {}; };
propsBuild();
const sample = new Float64Array(4);
let tested = 0, inside = 0, nearest = 1e9, worst; const groups = {};
for (const mesh of meshes) for (let j = 0; j < mesh.ni; j += 3) {
  const ia = mesh.idx[j] * 9, ib = mesh.idx[j + 1] * 9, ic = mesh.idx[j + 2] * 9;
  const v = mesh.f32;
  for (let k = 0; k < 3; k++) {
    const a = k === 0 ? 1 / 3 : k === 1 ? 0.7 : 0.15, b = k === 2 ? 0.7 : (1 - a) * 0.5;
    const c = 1 - a - b;
    const x = a * v[ia] + b * v[ib] + c * v[ic], z = a * v[ia + 2] + b * v[ib + 2] + c * v[ic + 2];
    trackLocate(x, z, -1, sample);
    const y = a * v[ia + 1] + b * v[ib + 1] + c * v[ic + 1];
    const height = y - trackSurfY(sample[2], sample[3], sample[1]);
    if (height < -0.1 || height > 2.0) continue;
    tested++;
    const clearance = Math.abs(sample[1]) - TRK.hw;
    if (clearance < nearest) { nearest = clearance; worst = [sample[0], sample[1], height]; }
    if (clearance < -0.15) {
      inside++;
      const owner = ranges.get(mesh)?.find(r => j >= r.first && j < r.end);
      const key = (owner?.source || 'Fence') + ' s=' + Math.round(sample[0] / 30) * 30;
      groups[key] = (groups[key] || 0) + 1;
    }
  }
}
console.log({tested, inside, nearest, worst, groups});
assert.equal(inside, 0, 'low scenery triangles intrude on asphalt');
COCKPIT;
`, context, { filename: 'validate-geometry' });

const body = source('30_car_a_f1_data.js').match(/body: "([^"]+)/)[1];
const mesh = inflateRawSync(Buffer.from(body, 'base64'));
const lo = [0, 4, 8].map(p => mesh.readFloatLE(p));
const hi = [12, 16, 20].map(p => mesh.readFloatLE(p));
const vertexCount = mesh.readUInt32LE(24), indexCount = mesh.readUInt32LE(28);
const ix = 32 + vertexCount * 14;
const vertices = Array.from({ length: vertexCount }, (_, i) =>
  lo.map((min, axis) => min + (hi[axis] - min) * mesh.readUInt16LE(32 + i * 6 + axis * 2) / 65535));
const car = source('30_car_d_main.js');
const geometry = car.slice(car.indexOf('function cockpitBodyIndices('), car.indexOf('function f1Emit('));
const { body: cockpitIndices, halo, wheel } = vm.runInContext(geometry + `
({
  body(vertices, index) {
    const f32 = new Float32Array(vertices.length * 9);
    for (let i = 0; i < vertices.length; i++) f32.set(vertices[i], i * 9);
    return cockpitBodyIndices({ f32, idx: index, ni: index.length });
  },
  halo() { const m = new MeshBuilder(); buildCockpitHalo(m); return m; },
  wheel() { const m = new MeshBuilder(); buildCockpitWheel(m); return m; },
})`, context);
const fullIndex = Uint32Array.from({ length: indexCount }, (_, i) => mesh.readUInt32LE(ix + 4 * i));
const filtered = cockpitIndices(vertices, fullIndex);
assert.ok(filtered.length > indexCount * 0.93 && filtered.length < indexCount);
const wheelMatch = car.match(/m4translate\(CAR\.steerMat, ([\d.]+), ([\d.]+), 0\)/);
const wheelMount = [+wheelMatch[1], +wheelMatch[2], 0];
const h = halo(), w = wheel();
const point = (m, i) => [m.f32[i * 9], m.f32[i * 9 + 1], m.f32[i * 9 + 2]];
const wheelPoints = Array.from({ length: w.nv }, (_, i) => point(w, i).map((v, j) => v + wheelMount[j]));
const haloPoints = Array.from({ length: h.nv }, (_, i) => point(h, i));
const pitch = Math.atan2(eye.focusY - eye.y, eye.focusX - eye.x);
const c = Math.cos(pitch), s0 = Math.sin(pitch), elevation = Math.tan(eye.fov / 2), aspect = 16 / 9;
const project = ([x, y, z]) => {
  const px = x - eye.x, py = y - eye.y, depth = px * c + py * s0;
  return [0.5 + z / (2 * depth * elevation * aspect), 0.5 - (-px * s0 + py * c) / (2 * depth * elevation)];
};
const wheelScreen = wheelPoints.map(project);
const wheelTop = Math.min(...wheelScreen.map(p => p[1]));
const wheelWidth = Math.max(...wheelScreen.map(p => p[0])) - Math.min(...wheelScreen.map(p => p[0]));
assert.ok(wheelTop > 0.55 && wheelTop < 0.75, 'wheel must sit in the lower frame');
assert.ok(wheelWidth > 0.28 && wheelWidth < 0.42, 'compact wheel frame width');
const haloAtCentre = haloPoints.filter(([x,y,z]) => x < 0.69 && y > 0.98 && Math.abs(z) < 0.05).map(project);
const barBottom = Math.max(...haloAtCentre.map(p => p[1]));
assert.ok(barBottom > 0 && barBottom < 0.20, 'halo crossbar must stay near the top');

const origin = [eye.x, eye.y, 0];
const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function intersection(indices, points, ray) {
  let closest = Infinity;
  for (let i = 0; i < indices.length; i += 3) {
    const a = points[indices[i]], b = points[indices[i + 1]], c = points[indices[i + 2]];
    const e1 = sub(b, a), e2 = sub(c, a), p = cross(ray, e2), det = dot(e1, p);
    if (Math.abs(det) < 1e-9) continue;
    const offset = sub(origin, a), u = dot(offset, p) / det;
    if (u < 0 || u > 1) continue;
    const q = cross(offset, e1), v = dot(ray, q) / det, t = dot(e2, q) / det;
    if (v >= 0 && u + v <= 1 && t > 0.1) closest = Math.min(t, closest);
  }
  return closest;
}
const haloIndices = h.idx.subarray(0, h.ni);
let clear = 0;
for (const side of [-0.3, -0.18, 0.18, 0.3]) for (const rise of [-0.11, -0.065, 0]) {
  const ray = [1, rise, side];
  if (Math.min(intersection(filtered, vertices, ray), intersection(haloIndices, haloPoints, ray)) === Infinity) clear++;
}
assert.ok(clear >= 10, 'visible road to both sides of halo');
assert.ok(intersection(haloIndices, haloPoints, [1, -0.05, 0]) < 1, 'centre post is rendered');
console.log({ wheelWidth, wheelTop, barBottom, openRoadRays: clear, testedRoadRays: 12 });
