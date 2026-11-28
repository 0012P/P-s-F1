// Carro: Fórmula 1 2026 (malha do F1_2026_Car_3D_Model.glb convertida por tools/glb2car.py, livery em cores de vértice), contrato com o jogo (CAR) e visualizador (?scene=car).
// Eixos do modelo: x frente, y cima, z direita; origem no centro do entre-eixos, no chão. Materiais: ver mat_car.wgsl (18-21).
const CAR = {
  wheelbase: 3.4, trackF: 1.54, trackR: 1.54, wheelR: 0.354,
  hubs: [[F1_DATA.hubF[0], F1_DATA.hubF[1], -0.77], [F1_DATA.hubF[0], F1_DATA.hubF[1], 0.77], [F1_DATA.hubR[0], F1_DATA.hubR[1], -0.77], [F1_DATA.hubR[0], F1_DATA.hubR[1], 0.77]],
  slotBody: 0, slotWheel: [0, 0, 0, 0], slotSteer: 0,
  steerMat: m4(), exterior: null, interior: null, interiorHalo: null, tris: 0, _t: m4(), _t2: m4(), _t3: m4(), set: null, atlasBG: null, fam: null,
  async build() {
    const fam = CAR.fam = mkFamily('car', { src: 'mat_car', noCube: true });
    CAR.slotBody = objSlot(); for (let i = 0; i < 4; i++) CAR.slotWheel[i] = objSlot(); CAR.slotSteer = objSlot();
    const set = CAR.set = new MeshSet(fam);
    // [material, a, r, g, b] por slot de material do .blend (cores lineares)
    const mb = new MeshBuilder(1 << 17), bd = await f1Decode(F1_DATA.body);
    f1Emit(mb, bd); CAR.tris = mb.ni / 3;
    const body = mb.upload();
    CAR.exterior = set.add(body, CAR.slotBody, 3);
    const interior = cockpitBodyIndices(mb);
    CAR.interior = set.add({ ...body, ib: mkBuf(interior.byteLength, BU.I, interior), count: interior.length }, CAR.slotBody, 1);
    const halo = new MeshBuilder();
    buildCockpitHalo(halo);
    CAR.interiorHalo = set.add(halo.upload(), CAR.slotBody, 1);
    CAR.setCockpit(false);
    const wmF = new MeshBuilder(1 << 14), wmR = new MeshBuilder(1 << 14);
    f1Emit(wmF, await f1Decode(F1_DATA.wheelF)); f1Emit(wmR, await f1Decode(F1_DATA.wheelR));
    const wF = wmF.upload(), wR = wmR.upload(); CAR.tris += 2 * (wmF.ni + wmR.ni) / 3;
    for (let i = 0; i < 4; i++) set.add(i < 2 ? wF : wR, CAR.slotWheel[i], 3);
    const wheel = new MeshBuilder();
    buildCockpitWheel(wheel);
    set.add(wheel.upload(), CAR.slotSteer, 3);
    m4translate(CAR.steerMat, 0.52, 0.672, 0);
    const tex = mkTex(4, 4, 'rgba8unorm-srgb');
    R.drawables.push({ draw(pass, ctx) {
      if (ctx.kind === KIND.SHADOW && ctx.cascade === 3) return;
      if (!CAR.atlasBG) { if (!fam.bgl3) return; CAR.atlasBG = G.dev.createBindGroup({ layout: fam.bgl3, entries: [{ binding: 0, resource: tex.createView() }] }); }
      pass.setBindGroup(3, CAR.atlasBG); set.draw(pass, ctx);
    } });
    m4ident(CAR._t); CAR.place(CAR._t, CAR._z4, CAR._z4); CAR.place(CAR._t, CAR._z4, CAR._z4);
  },
  setCockpit(active) {
    CAR.exterior.flags = active ? 2 : 3;
    CAR.interior.on = active;
    CAR.interiorHalo.on = active;
  },
  _z4: new Float32Array(4),
  // escreve as matrizes de todos os slots (e guarda as anteriores para os vetores de movimento). Sem alocação.
  // esterço (+ = direita) e ângulo do volante vêm de CAR.inp[0..1] (o V8 poria cada número de argumento em caixa na heap).
  inp: new Float64Array(2),
  place(body, spin, susp) {
    const steer = CAR.inp[0], steerWheelAngle = CAR.inp[1];
    const t = CAR._t2, t2 = CAR._t3;
    objPrev(CAR.slotBody).set(objModel(CAR.slotBody)); objModel(CAR.slotBody).set(body);
    for (let i = 0; i < 4; i++) {
      const s = CAR.slotWheel[i], h = CAR.hubs[i], left = (i & 1) === 0;
      objPrev(s).set(objModel(s));
      // roda: T(cubo + suspensão) · Ry(esterço [+π à esquerda]) · Rz(giro)
      const a = -(i < 2 ? ackermann(steer, !left) : 0) + (left ? PI : 0), c = Math.cos(a), sn = Math.sin(a);
      const g = left ? spin[i] : -spin[i], cg = Math.cos(g), sg = Math.sin(g);
      t[0] = c * cg; t[1] = sg; t[2] = -sn * cg; t[3] = 0;
      t[4] = -c * sg; t[5] = cg; t[6] = sn * sg; t[7] = 0;
      t[8] = sn; t[9] = 0; t[10] = c; t[11] = 0;
      t[12] = h[0]; t[13] = h[1] + susp[i]; t[14] = h[2]; t[15] = 1;
      m4mul(objModel(s), body, t);
    }
    objPrev(CAR.slotSteer).set(objModel(CAR.slotSteer));
    const ca = Math.cos(steerWheelAngle), sa = Math.sin(steerWheelAngle); t2.fill(0); t2[0] = 1; t2[5] = ca; t2[6] = sa; t2[9] = -sa; t2[10] = ca; t2[15] = 1;
    m4mul(t, CAR.steerMat, t2); m4mul(objModel(CAR.slotSteer), body, t);
  },
};
// deflate-raw + base64 → { mm, nv, ni, pos(u16×3), nrm(i8×3), mat, par, rgb(u8×3 sRGB), idx(u32) }
async function f1Decode(b64) {
  const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const raw = new Uint8Array(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  const dv = new DataView(raw.buffer), mm = new Float32Array(raw.buffer.slice(0, 24)), nv = dv.getUint32(24, true), ni = dv.getUint32(28, true);
  let o = 32; const pos = new Uint16Array(raw.buffer.slice(o, o + nv * 6)); o += nv * 6;
  const nrm = new Int8Array(raw.buffer.slice(o, o + nv * 3)); o += nv * 3;
  const mat = raw.slice(o, o + nv); o += nv; const par = raw.slice(o, o + nv); o += nv;
  const rgb = raw.slice(o, o + nv * 3); o += nv * 3;
  return { mm, nv, ni, pos, nrm, mat, par, rgb, idx: new Uint32Array(raw.buffer.slice(o, o + ni * 4)) };
}
const _s2l = new Float32Array(256).map((_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
// Cull only the original halo surfaces in the driver's view. The exterior
// and its shadow still use the unmodified, supplied car mesh.
function cockpitBodyIndices(body) {
  const p = body.f32;
  const idx = new Uint32Array(body.ni);
  let count = 0;
  for (let i = 0; i < body.ni; i += 3) {
    const a = body.idx[i] * 9, b = body.idx[i + 1] * 9, c = body.idx[i + 2] * 9;
    const x = (p[a] + p[b] + p[c]) / 3;
    const y = (p[a + 1] + p[b + 1] + p[c + 1]) / 3;
    const z = Math.abs(p[a + 2] + p[b + 2] + p[c + 2]) / 3;
    const crossbar = x > 0.12 && x < 1.055 && y > 0.809 + 0.052 * smooth(0.31, 0.61, z) && z < 0.73;
    const post = x > 0.785 && x < 1.11 && y > 0.72 && y < 0.84 && z < 0.075;
    if (!crossbar && !post) {
      idx[count++] = body.idx[i]; idx[count++] = body.idx[i + 1]; idx[count++] = body.idx[i + 2];
    }
  }
  return idx.subarray(0, count);
}
function buildCockpitHalo(mesh) {
  const edge = [
    [0.16, 0.84, -0.60], [0.29, 0.985, -0.51], [0.47, 1.077, -0.36],
    [0.60, 1.080, -0.20], [0.65, 1.079, -0.09], [0.665, 1.077, 0],
    [0.65, 1.079, 0.09], [0.60, 1.080, 0.20], [0.47, 1.077, 0.36],
    [0.29, 0.985, 0.51], [0.16, 0.84, 0.60],
  ];
  const profile = Array.from({ length: 14 }, (_, i) => {
    const a = i * TAU / 14;
    return [0.043 * Math.cos(a), 0.022 * Math.sin(a)];
  });
  mesh.mat(19).color(0.039, 0.042, 0.049).sweep(edge, profile, { closedProfile: true });
  mesh.sweep([[0.663, 1.079, 0], [0.729, 0.993, 0], [0.795, 0.852, 0], [0.865, 0.721, 0]],
    profile.map(([a, b]) => [a * 0.42, b * 0.88]), { closedProfile: true });
}
function buildCockpitWheel(mesh) {
  mesh.mat(19).color(0.071, 0.075, 0.081).rbox(0, 0, 0, 0.029, 0.121, 0.234, 0.012, 4);
  for (const side of [-1, 1]) {
    mesh.color(0.038, 0.041, 0.047).tube([
      [0, -0.057, side * 0.105], [-0.007, -0.063, side * 0.13],
      [-0.016, -0.038, side * 0.144], [-0.015, 0.036, side * 0.145], [-0.005, 0.06, side * 0.126],
    ], 0.013, 12);
    // The palms and folded fingers share the rotating wheel transform.
    const grip = side * 0.141;
    mesh.mat(19).color(0.042, 0.049, 0.059).tube([
      [-0.048, -0.064, grip], [-0.037, -0.033, grip],
      [-0.032, 0.003, grip], [-0.026, 0.018, grip],
    ], 0.019, 12);
    for (let finger = 0; finger < 4; finger++) {
      const height = 0.021 - finger * 0.0105;
      mesh.color(0.065, 0.074, 0.081).tube([
        [-0.033, height, grip], [-0.024, height + 0.003, grip + side * 0.012],
        [-0.009, height, grip + side * 0.014], [0.001, height - 0.002, grip],
      ], 0.0055, 8);
    }
    mesh.color(0.055, 0.062, 0.071).tube([
      [-0.042, -0.013, grip], [-0.037, 0.003, side * 0.127],
      [-0.028, 0.022, side * 0.119],
    ], 0.0085, 10);
    for (let row = 0; row < 3; row++) {
      const colors = [[0.05, 0.49, 0.32], [0.07, 0.24, 0.72], [0.66, 0.14, 0.065]];
      mesh.mat(18).color(...colors[(row + (side > 0 ? 1 : 0)) % 3]);
      mesh.rbox(-0.018, 0.032 - row * 0.028, side * 0.086, 0.01, 0.012, 0.014, 0.004, 3);
    }
    for (let knob = 0; knob < 2; knob++) {
      mesh.push(m4translate(m4(), -0.019, -0.040, side * (knob ? 0.05 : 0.025)));
      mesh.push(m4rotZ(m4(), Math.PI / 2));
      mesh.mat(18).color(knob ? 0.16 : 0.44, knob ? 0.38 : 0.17, 0.08).cyl(0, 0, 0, 0.009, 0.009, 0.007, 14, true, true);
      mesh.pop(); mesh.pop();
    }
  }
  mesh.mat(22).color(0.04, 0.06, 0.073).box(-0.019, 0.016, 0, 0.003, 0.054, 0.109);
}
function f1Emit(mb, d) {
  const base = mb.nv, m = d.mm;
  for (let i = 0; i < d.nv; i++) {
    const j = i * 3;
    const x = m[0] + d.pos[j] / 65535 * (m[3] - m[0]);
    const y = m[1] + d.pos[j + 1] / 65535 * (m[4] - m[1]);
    const z = m[2] + d.pos[j + 2] / 65535 * (m[5] - m[2]);
    mb.mat(d.mat[i], d.par[i]).color(_s2l[d.rgb[j]], _s2l[d.rgb[j + 1]], _s2l[d.rgb[j + 2]]);
    mb.v(x, y, z, d.nrm[i * 3] / 127, d.nrm[i * 3 + 1] / 127, d.nrm[i * 3 + 2] / 127, 0, 0);
  }
  for (let i = 0; i < d.ni; i += 3) mb.tri(base + d.idx[i], base + d.idx[i + 1], base + d.idx[i + 2]);
}
BUILD.push(async () => {
  bootStage(2);
  await CAR.build();
  if (GAME.mode === 'car') {
    buildTestGround();
    GAME.init = () => { setCamera(4.6, 1.4, -4.6, 0.1, 0.5, 0, 0.5); R.cube.pos.set([0, 0.9, 0]); };
    window.__car = CAR;
  }
});
