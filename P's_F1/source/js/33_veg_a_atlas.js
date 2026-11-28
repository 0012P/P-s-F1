// Vegetação — atlas de folhagem gerado por código (caminhos em canvas 2D), com mips que preservam a cobertura do alfa.
// 8 ladrilhos (4x2): 0 ramo de folhas largas | 1 ramo denso de folhas pequenas | 2 folha de palmeira | 3 fronde de samambaia
//                            4 folha palmada grande  | 5 tufo de capim               | 6 ramo ralo         | 7 folhas grandes brilhantes (arbusto)
const VEG_TS = 1024, VEG_TW = 4, VEG_TH = 2;   // ladrilhos de 1024² (o desenho é feito em coordenadas de 512 e escalado)
async function vegAtlasBuild() {
  const TS = VEG_TS, W = TS * VEG_TW, H = TS * VEG_TH;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const rnd = mkRng(90210);
  const rr = (a, b) => a + (b - a) * rnd();
  const hsl = (h, s, l, a) => `hsla(${h.toFixed(1)},${s.toFixed(1)}%,${l.toFixed(1)}%,${a === undefined ? 1 : a})`;
  // folha simples ao longo de +x: comprimento len, meia largura wid
  const leaf = (x, y, ang, len, wid, hue, sat, lig, tipk) => {
    g.save(); g.translate(x, y); g.rotate(ang);
    const k = tipk || 0.72;
    g.fillStyle = hsl(hue, sat, lig);
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(len * 0.25, -wid * 1.15, len * k, -wid * 0.9, len, 0); g.bezierCurveTo(len * k, wid * 0.9, len * 0.25, wid * 1.15, 0, 0); g.fill();
    // metade mais clara (lado iluminado) e nervuras
    g.fillStyle = hsl(hue + 6, sat + 4, lig + 7, 0.55);
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(len * 0.25, -wid * 1.15, len * k, -wid * 0.9, len, 0); g.closePath(); g.fill();
    g.strokeStyle = hsl(hue + 12, sat - 6, lig + 16, 0.75); g.lineWidth = Math.max(1, wid * 0.09);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.96, 0); g.stroke();
    g.lineWidth = Math.max(0.6, wid * 0.04); g.strokeStyle = hsl(hue + 10, sat - 6, lig + 11, 0.4);
    for (let i = 1; i < 6; i++) { const t = i / 6.5; g.beginPath(); g.moveTo(len * t, 0); g.lineTo(len * (t + 0.14), -wid * 0.8 * (1 - t * 0.6)); g.moveTo(len * t, 0); g.lineTo(len * (t + 0.14), wid * 0.8 * (1 - t * 0.6)); g.stroke(); }
    g.restore();
  };
  const stem = (x0, y0, x1, y1, w, h, l) => { g.strokeStyle = hsl(h || 30, 28, l || 20); g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  const tile = (i, fn) => { g.save(); g.beginPath(); g.rect((i % VEG_TW) * TS + 3, Math.floor(i / VEG_TW) * TS + 3, TS - 6, TS - 6); g.clip(); g.translate((i % VEG_TW) * TS, Math.floor(i / VEG_TW) * TS); g.scale(TS / 512, TS / 512); fn(); g.restore(); };
  // galho recursivo com folhas alternadas pequenas. ang = direção (rad, -PI/2 = para cima)
  const twig = (x, y, ang, len, depth, P) => {
    const n = Math.max(2, Math.round(len / P.step)); let px = x, py = y, a = ang;
    for (let i = 1; i <= n; i++) {
      a += rr(-0.13, 0.13) + (P.droop || 0) * Math.cos(a) * 0.06;
      const nx = px + Math.cos(a) * len / n, ny = py + Math.sin(a) * len / n;
      stem(px, py, nx, ny, Math.max(1, P.stemW * (depth + 0.6) * (1 - i / n * 0.6)), 26, 15);
      px = nx; py = ny;
      const side = i % 2 ? 1 : -1, t = i / n;
      if (depth > 0 && i > 1 && i < n && rnd() < P.branchP) twig(px, py, a + side * rr(0.55, 1.0), len * rr(0.36, 0.56) * (1 - t * 0.45), depth - 1, P);
      if (i < 2 && depth === P.depth) continue;
      for (let q = 0; q < P.perNode; q++) {
        if (rnd() > P.leafP) continue;
        const s2 = q % 2 ? -side : side, L = P.leafL * rr(0.7, 1.2);
        const dk = rnd() < 0.32 ? -10 : 0;   // parte das folhas em sombra (camada de trás)
        leaf(px, py, a + s2 * rr(0.55, 1.2) + (P.droop || 0) * 0.5 * Math.cos(a), L, L * P.leafW * rr(0.85, 1.15), P.hue + rr(-10, 9) + (rnd() < 0.06 ? -30 : 0), P.sat + rr(-8, 8), P.lig + rr(-5, 6) + dk, P.tipk);
      }
    }
    leaf(px, py, a + rr(-0.2, 0.2), P.leafL * 1.05, P.leafL * P.leafW, P.hue + rr(-8, 8), P.sat, P.lig + rr(-3, 6), P.tipk);
  };
  // massa de folhagem em leque a partir da base: 3 camadas (fundo escuro e cheio → frente clara e rala) dão profundidade
  // e uma silhueta irregular mas cheia (sem "estrela" de galho solto).
  const cluster = (P, nTw, fan, lenMin, lenMax) => {
    for (let layer = 0; layer < 3; layer++) {
      const Q = Object.assign({}, P, { lig: P.lig + [-12, -3, 6][layer], sat: P.sat + [-8, 0, 4][layer], leafP: P.leafP * [0.9, 0.85, 0.7][layer], hue: P.hue + [6, 0, -4][layer] });
      for (let k = 0; k < nTw; k++) {
        const u = (k + rr(0.1, 0.9)) / nTw - 0.5, a = -PI / 2 + u * fan;
        twig(256 + u * 70 + rr(-10, 10), 502, a, rr(lenMin * (layer === 2 ? 0.55 : 0.8), lenMax) * (1 - 0.42 * Math.abs(u) * 2), P.depth, Q);
      }
    }
  };
  // 0: massa de folhas largas
  tile(0, () => cluster({ depth: 2, step: 13, stemW: 1.5, branchP: 0.55, leafL: 20, leafW: 0.42, perNode: 3, leafP: 0.8, hue: 96, sat: 36, lig: 22, tipk: 0.66 }, 6, 2.5, 330, 455));
  // 1: massa densa de folhas pequenas
  tile(1, () => cluster({ depth: 2, step: 10.5, stemW: 1.2, branchP: 0.5, leafL: 14.5, leafW: 0.42, perNode: 3, leafP: 0.8, hue: 102, sat: 35, lig: 20, tipk: 0.62 }, 7, 2.6, 330, 460));
  await bootYield(); bootSub(0.15);
  // 2: folha de palmeira (ráquis de baixo para cima, folíolos longos e caídos)
  tile(2, () => {
    const n = 46; let px = 256, py = 506;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = 256 + Math.sin(t * 1.1) * 14, y = 506 - t * 496;
      if (i) stem(px, py, x, y, 5 * (1 - t) + 1.2, 70, 26); px = x; py = y;
      if (i < 2) continue;
      const L = (60 + 170 * Math.sin(Math.min(1, t * 1.25) * PI * 0.62)) * rr(0.85, 1.1) * (1 - t * t * 0.55);
      for (let s = -1; s <= 1; s += 2) {
        const a = -PI / 2 + s * (1.25 - t * 0.55) + rr(-0.08, 0.08);
        g.strokeStyle = hsl(88 + rr(-5, 5), 40 + rr(-4, 4), 25 + rr(-2, 3)); g.lineWidth = rr(8.5, 11.5) * (1 - t * 0.35); g.lineCap = 'round';   // folíolos largos: a fronde lê como lâmina, não como hachura
        const ex = x + Math.cos(a) * L, ey = y + Math.sin(a) * L + L * 0.22;
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * L * 0.55, y + Math.sin(a) * L * 0.55 - 6, ex, ey); g.stroke();
        g.strokeStyle = hsl(96, 34, 34, 0.22); g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * L * 0.55, y + Math.sin(a) * L * 0.55 - 6, ex, ey); g.stroke();
      }
    }
  });
  // 3: fronde de samambaia (bipinada)
  tile(3, () => {
    const n = 30; let px = 256, py = 506;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = 256 + Math.sin(t * 2.2) * 10, y = 506 - t * 494;
      if (i) stem(px, py, x, y, 3.2 * (1 - t) + 1, 80, 24); px = x; py = y;
      if (i < 2) continue;
      const L = 190 * Math.pow(Math.sin(Math.min(1, 0.12 + t * 0.95) * PI), 0.75) * (1 - t * 0.5) * rr(0.9, 1.05);
      for (let s = -1; s <= 1; s += 2) {
        const a = -PI / 2 + s * (1.32 - t * 0.35), m = Math.max(4, Math.round(L / 11));
        for (let q = 1; q <= m; q++) {
          const u = q / m, qx = x + Math.cos(a) * L * u, qy = y + Math.sin(a) * L * u, l2 = 17 * (1 - u * 0.75) + 3;
          leaf(qx, qy, a + 1.25, l2, l2 * 0.3, 104 + rr(-8, 8), 42, 27 + rr(-5, 6), 0.6);
          leaf(qx, qy, a - 1.25, l2, l2 * 0.3, 104 + rr(-8, 8), 42, 27 + rr(-5, 6), 0.6);
        }
        g.strokeStyle = hsl(90, 30, 22); g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke();
      }
    }
  });
  await bootYield(); bootSub(0.28);
  // 4: roseta de folhas palmadas (lóbulos finos), várias folhas pequenas em pecíolos, em duas camadas
  tile(4, () => {
    const pal = (cx, cy, R, rot, dl) => {
      stem(256, 506, cx, cy, 3, 55, 24 + dl);
      for (let k = 0; k < 11; k++) { const a = rot + (k - 5) * 0.52, L = R * (1 - Math.abs(k - 5) * 0.06) * rr(0.85, 1.1); leaf(cx, cy, a, L, L * 0.13, 90 + rr(-8, 6), 32, 25 + dl + rr(-3, 4), 0.55); }
    };
    for (let layer = 0; layer < 2; layer++) for (let k = 0; k < 9; k++) {
      const a = -PI / 2 + rr(-1.15, 1.15), r0 = rr(120, 400) * (1 - Math.abs(a + PI / 2) * 0.28);
      pal(256 + Math.cos(a) * r0, 504 + Math.sin(a) * r0, rr(62, 92), a + rr(-0.5, 0.5), layer ? 3 : -7);
    }
  });
  // 5: faixa de capim (lâminas finas enraizadas ao longo de toda a largura, alturas bem variadas, pontas curvas, algumas
  //    secas cor de palha e algumas com espiga). Qualquer janela horizontal do ladrilho é uma touceira — sem forma de leque.
  tile(5, () => {
    const blade = (x0, L, w, a, bend, dry, lig) => {
      const x1 = x0 + Math.cos(a) * L * 0.55, y1 = 508 + Math.sin(a) * L * 0.55, x2 = x0 + Math.cos(a) * L + bend, y2 = 508 + Math.sin(a) * L + Math.abs(bend) * 0.45;
      const gr = g.createLinearGradient(x0, 508, x2, y2); const h = dry ? 52 + rr(-8, 8) : 82 + rr(-14, 14), sa = dry ? 34 : 40, l = lig + rr(-5, 6);
      gr.addColorStop(0, hsl(h + 14, sa, l - 10)); gr.addColorStop(0.55, hsl(h, sa, l + 2)); gr.addColorStop(1, hsl(dry ? h - 4 : h - 26, sa - 4, l + (dry ? 20 : 13)));
      g.fillStyle = gr; g.beginPath(); g.moveTo(x0 - w / 2, 508); g.quadraticCurveTo(x1 - w * 0.4, y1, x2, y2); g.quadraticCurveTo(x1 + w * 0.4, y1, x0 + w / 2, 508); g.fill();
      return [x2, y2, a];
    };
    // camada de fundo: baixa, densa e escura (base do tufo); depois médias; por fim poucas lâminas altas e hastes com espiga
    for (let k = 0; k < 150; k++) blade(rr(14, 498), rr(70, 190), rr(3.5, 6), -PI / 2 + rr(-0.42, 0.42), rr(-22, 22), rnd() < 0.1, 19);
    for (let k = 0; k < 120; k++) blade(rr(18, 494), rr(170, 340), rr(3.5, 6.5), -PI / 2 + rr(-0.32, 0.32), rr(-55, 55), rnd() < 0.16, 24);
    for (let k = 0; k < 46; k++) blade(rr(30, 482), rr(320, 480), rr(3, 5.5), -PI / 2 + rr(-0.22, 0.22), rr(-80, 80), rnd() < 0.22, 27);
    for (let k = 0; k < 9; k++) {
      const e = blade(rr(60, 452), rr(380, 470), 2.4, -PI / 2 + rr(-0.12, 0.12), rr(-28, 28), true, 30);
      g.fillStyle = hsl(46 + rr(-6, 6), 38, 34 + rr(-4, 6)); for (let q = 0; q < 7; q++) { g.beginPath(); g.ellipse(e[0] + rr(-3, 3), e[1] + q * 5 - 4, 2.2, 5.5, rr(-0.5, 0.5), 0, TAU); g.fill(); }
    }
  });
  await bootYield(); bootSub(0.38);
  // 6: massa mais rala de folhas estreitas e pendentes (mais céu passando)
  tile(6, () => cluster({ depth: 2, step: 15, stemW: 1.3, branchP: 0.5, leafL: 25, leafW: 0.19, perNode: 3, leafP: 0.66, hue: 88, sat: 27, lig: 25, tipk: 0.58, droop: 1 }, 5, 2.3, 330, 450));
  // 7: folhas grandes brilhantes em leque (arbusto)
  tile(7, () => {
    for (let k = 0; k < 44; k++) {
      const a = -PI / 2 + rr(-1.15, 1.15), r0 = rr(20, 300) * (1 - Math.abs(a + PI / 2) * 0.3), x = 256 + Math.cos(a) * r0, y = 500 + Math.sin(a) * r0, L = rr(80, 140);
      stem(256, 506, x, y, 2, 60, 18);
      leaf(x, y, a + rr(-0.5, 0.5), L, L * 0.26, 112 + rr(-12, 10), 36, 19 + rr(-5, 8), 0.66);
    }
  });
  // --- lê os pixels, dilata a cor para as áreas transparentes e gera mips preservando a cobertura ---
  const img = g.getImageData(0, 0, W, H).data;
  let cur = new Float32Array(W * H * 4);           // cor linear pré-multiplicada + alfa
  const s2l = new Float32Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; s2l[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  for (let i = 0; i < W * H; i++) { const a = img[i * 4 + 3] / 255; cur[i * 4] = s2l[img[i * 4]] * a; cur[i * 4 + 1] = s2l[img[i * 4 + 1]] * a; cur[i * 4 + 2] = s2l[img[i * 4 + 2]] * a; cur[i * 4 + 3] = a; }
  const levels = Math.log2(TS) + 1 - 2;            // até ladrilhos de 4 px
  const tex = G.dev.createTexture({ size: [W, H], format: 'rgba8unorm-srgb', usage: TU.TB | TU.CD, mipLevelCount: levels });
  const coverage = (buf, w, h, scale) => { let c = 0; for (let i = 0; i < w * h; i++) if (buf[i * 4 + 3] * scale >= 0.5) c++; return c / (w * h); };
  const cov0 = coverage(cur, W, H, 1);
  // pirâmide completa (pré-multiplicada) até 1 px de altura
  const pyr = [{ d: cur, w: W, h: H }];
  while (pyr[pyr.length - 1].h > 1) {
    const s0 = pyr[pyr.length - 1], nw = s0.w >> 1, nh = s0.h >> 1, nx = new Float32Array(nw * nh * 4), c0 = s0.d, w0 = s0.w;
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      const o = (y * nw + x) * 4, a = (y * 2 * w0 + x * 2) * 4, b = a + 4, c = a + w0 * 4, d = c + 4;
      for (let k = 0; k < 4; k++) nx[o + k] = (c0[a + k] + c0[b + k] + c0[c + k] + c0[d + k]) * 0.25;
    }
    pyr.push({ d: nx, w: nw, h: nh });
  }
  // cor preenchida: onde o alfa é baixo, usa a cor do nível mais grosso (já preenchido)
  // (todos os níveis com `up` têm w,h pares — os clamps de borda do upsample nunca disparam e saíram do laço;
  // 1/a é calculado uma vez em vez de 3 divisões por texel.)
  const fillc = new Array(pyr.length);
  for (let m = pyr.length - 1; m >= 0; m--) {
    const s0 = pyr[m], sw = s0.w, sh = s0.h, D = s0.d, n = sw * sh, f = new Float32Array(n * 3), up = m < pyr.length - 1 ? fillc[m + 1] : null, uw = up ? pyr[m + 1].w : 0;
    for (let y = 0; y < sh; y++) {
      const yw = y * sw, y2 = (y >> 1) * uw;
      for (let x = 0; x < sw; x++) {
        const i = yw + x, o3 = i * 3, a = D[i * 4 + 3];
        let r, g2, b;
        if (up) { const q = (y2 + (x >> 1)) * 3; r = up[q]; g2 = up[q + 1]; b = up[q + 2]; }
        else { r = 0.06; g2 = 0.115; b = 0.03; }
        if (a > 1e-3) {
          const k = a >= 0.25 ? 1 : a * 4, inv = 1 / a, o4 = i * 4;
          let c = D[o4] * inv; if (c > 1) c = 1; r += (c - r) * k;
          c = D[o4 + 1] * inv; if (c > 1) c = 1; g2 += (c - g2) * k;
          c = D[o4 + 2] * inv; if (c > 1) c = 1; b += (c - b) * k;
        }
        f[o3] = r; f[o3 + 1] = g2; f[o3 + 2] = b;
      }
    }
    fillc[m] = f;
  }
  // alfa do nível 0 suavizado (box blur separável 5x5 por janela deslizante, 2 iterações):
  // o mesmo papel do gaussiano anterior (o contorno em 0,5 fica liso quando a textura é ampliada
  // pela lente longa das câmeras de TV; com alfa binário o recorte saía em degraus do tamanho do texel),
  // mas O(1) por pixel em vez de 25 toques com ramos por texel.
  const a0 = new Float32Array(W * H), a1 = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) a0[i] = cur[i * 4 + 3];
  const boxR = 2, boxN = 5, boxInv = 1 / 5;
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < H; y++) {
      const row = y * W; let sum = a0[row] * 3 + a0[row + 1] + a0[row + (W > 2 ? 2 : W - 1)];
      for (let x = 0; x < W; x++) { a1[row + x] = sum * boxInv; sum += a0[row + (x + 3 < W ? x + 3 : W - 1)] - a0[row + (x - 2 < 0 ? 0 : x - 2)]; }
    }
    // passada vertical em faixas (a faixa cabe no cache: a passada ingênua anda com passo de 16 KiB e perde o cache a cada texel)
    for (let y0 = 0; y0 < H; y0 += 64) {
      const y1 = Math.min(H, y0 + 64);
      for (let x = 0; x < W; x++) {
        let sum = 0; for (let k = -boxR; k <= boxR; k++) { let yy = y0 + k; if (yy < 0) yy = 0; else if (yy >= H) yy = H - 1; sum += a1[yy * W + x]; }
        for (let y = y0; y < y1; y++) { a0[y * W + x] = sum * boxInv; let ya = y - boxR; if (ya < 0) ya = 0; let yb = y + boxR + 1; if (yb >= H) yb = H - 1; sum += a1[yb * W + x] - a1[ya * W + x]; }
      }
    }
  }
  // ganho de alfa por nível que mantém a cobertura do nível 0 — via histograma (uma passada por nível
  // em vez de 12 varreduras completas por nível na busca binária anterior; mesmo limiar a ~1/512 de precisão).
  // coverage(buf,w,h,s) = fração com alfa*s >= 0,5 ⟺ alfa >= 0,5/s: basta achar o quantil 1-cov0 do histograma.
  const hist = new Uint32Array(512);
  const covScale = (c0, n, target) => {
    hist.fill(0);
    for (let i = 0; i < n; i++) { let b = (c0[i * 4 + 3] * 512) | 0; if (b > 511) b = 511; else if (b < 0) b = 0; hist[b]++; }
    let acc = 0; const need = target * n;
    for (let b = 511; b >= 0; b--) { acc += hist[b]; if (acc >= need) { const t = (b + 0.5) / 512; return clamp(0.5 / t, 0.5, 6); } }
    return 6;
  };
  // LUT sRGB (12 bits): o laço de saída chamava Math.pow 3x por texel (~33M de pow); a LUT dá o mesmo byte.
  const lut = new Uint8Array(4096);
  for (let i = 0; i < 4096; i++) { const v = i / 4095; lut[i] = Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); }
  for (let m = 0; m < levels; m++) {
    await bootYield(); bootSub(0.4 + 0.6 * m / levels);
    const s0 = pyr[m], w = s0.w, h = s0.h, c0 = s0.d, f = fillc[m]; let scale = 1;
    if (m > 0) scale = covScale(c0, w * h, cov0);
    const out = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const a = m === 0 ? a0[i] : c0[i * 4 + 3];
      let q = (f[i * 3] * 4095) | 0; out[i * 4] = lut[q > 4095 ? 4095 : q < 0 ? 0 : q];
      q = (f[i * 3 + 1] * 4095) | 0; out[i * 4 + 1] = lut[q > 4095 ? 4095 : q < 0 ? 0 : q];
      q = (f[i * 3 + 2] * 4095) | 0; out[i * 4 + 2] = lut[q > 4095 ? 4095 : q < 0 ? 0 : q];
      const sa = a * scale; out[i * 4 + 3] = Math.round(255 * (sa > 1 ? 1 : sa < 0 ? 0 : sa));
    }
    G.dev.queue.writeTexture({ texture: tex, mipLevel: m }, out, { bytesPerRow: w * 4 }, [w, h]);
  }
  return tex;
}
