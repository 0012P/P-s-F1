// Mapas do mundo na GPU (em volta do circuito): altura (r32float, 1 m/texel) e zonas (rgba8, 0,5 m/texel).
// zona: R = distância à borda do asfalto ([-8,+24] m → 0..1) | G = brita (distância assinada à borda, ±8 m; >0.5 = dentro)
//       B = grama alta/rústica 0..1 (0 = aparada junto à pista) | A = piso de concreto/boxes (distância assinada ±8 m; >0.5 = dentro)
const WM = { height: null, zone: null, x0: 0, z0: 0, sx: 1, sz: 1, zw: 0, zh: 0, zdata: null };
// Driver de worker: preenche as linhas [j0, j1) da máscara de zonas (0,5 m/texel) no SAB compartilhado.
// (No caminho síncrono é chamado direto com um ArrayBuffer comum — mesmo código nos dois casos.)
function worldZoneChunk(SH) {
  const z = new Uint8Array(SH.sab);
  const zw = SH.zw, zh = SH.zh, x0 = SH.x0, z0 = SH.z0, loc = new Float64Array(4);
  const enc = (v, lo, hi) => Math.round(sat((v - lo) / (hi - lo)) * 255);
  for (let j = SH.j0; j < SH.j1; j++) for (let i = 0; i < zw; i++) {
    const x = x0 + i * 0.5, zz = z0 + j * 0.5, o = (j * zw + i) * 4;
    if (trackFarDist(x, zz) > 70) { z[o] = 255; z[o + 1] = 0; z[o + 2] = 255; z[o + 3] = 0; continue; }
    trackLocate(x, zz, -1, loc); const d = loc[1], ad = Math.abs(d), i0 = loc[2], f = loc[3], hw = TRK.hw, left = d < 0;
    z[o] = enc(ad - hw, -8, 24);
    const g = trkAt(left ? TRK.gravL : TRK.gravR, i0, f), g0 = hw + 2.4;
    z[o + 1] = enc(g > 1 ? Math.min(ad - g0, g0 + g - ad) : -8, -8, 8);
    const bar = trkAt(left ? TRK.barL : TRK.barR, i0, f);
    z[o + 2] = enc(ad - bar, -1.0, 5.0);
    // concreto: boxes + paddock à direita da reta, base da arquibancada à esquerda
    const s = loc[0], sr = s > TRK.L / 2 ? s - TRK.L : s, p = TRK.pit; let c = -8;
    if (!left) {
      const d0 = hw, d1 = pitOuter(sr);
      c = Math.min(d - d0, d1 - d, (sr - p.s0) * 0.25, (p.s1 - sr) * 0.25);
      c = Math.max(c, Math.min(d - p.laneD1 + 0.5, p.padD1 - d, sr - (p.bldS0 - 25), p.bldS1 + 25 - sr));
    } else c = Math.min(-d - (hw + 3.2), d - (TRK.stand.d1 - 8), sr - (TRK.stand.s0 - 12), TRK.stand.s1 + 12 - sr);
    z[o + 3] = enc(c, -8, 8);
  }
  return SH.j1 - SH.j0;
}
async function worldMapBuild() {
  const dev = G.dev;
  WM.x0 = HF.x0; WM.z0 = HF.z0; WM.sx = HF.w - 1; WM.sz = HF.h - 1;
  WM.height = mkTex(HF.w, HF.h, 'r32float', TU.TB | TU.CD);
  dev.queue.writeTexture({ texture: WM.height }, HF.d, { bytesPerRow: HF.w * 4 }, [HF.w, HF.h]);
  const zw = WM.zw = (HF.w - 1) * 2 + 1, zh = WM.zh = (HF.h - 1) * 2 + 1;
  const sab = (POOL.list.length && !POOL.bad) ? new SharedArrayBuffer(zw * zh * 4) : new ArrayBuffer(zw * zh * 4);
  const base = { sab, x0: WM.x0, z0: WM.z0, zw, zh };
  if (sab instanceof SharedArrayBuffer) {
    try {
      const code = poolCode(terrPrelude().concat([['worldZoneChunk', worldZoneChunk]]),
        ['const TRK = SH.TRK;', 'const _lq = new Float64Array(12), _th = new Float64Array(4);'], 'worldZoneChunk');
      const P = POOL.list.length, snap = trkSnapshot(), shards = [];
      for (let k = 0; k < P; k++) shards.push(Object.assign({ j0: Math.floor(zh * k / P), j1: Math.floor(zh * (k + 1) / P), TRK: snap }, base));
      await poolCall('worldZone', code, shards);
      WM.zdata = new Uint8Array(sab);
      WM.zone = mkTex(zw, zh, 'rgba8unorm', TU.TB | TU.CD);
      dev.queue.writeTexture({ texture: WM.zone }, WM.zdata, { bytesPerRow: zw * 4 }, [zw, zh]);
      return;
    } catch (e) { /* cai no síncrono */ }
  }
  worldZoneChunk(Object.assign({ j0: 0, j1: zh, TRK: TRK }, base));
  WM.zdata = new Uint8Array(sab);
  WM.zone = mkTex(zw, zh, 'rgba8unorm', TU.TB | TU.CD);
  dev.queue.writeTexture({ texture: WM.zone }, WM.zdata, { bytesPerRow: zw * 4 }, [zw, zh]);
}
