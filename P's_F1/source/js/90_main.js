// Inicialização, laço principal e API de captura.
const msgEl = document.getElementById('msg');
const veilMsgEl = document.getElementById('veilmsg');
const setMsg = t => { if (msgEl) msgEl.textContent = t; if (veilMsgEl) veilMsgEl.textContent = t || 'ready'; };
let bootActive = true;
function hideVeil() { bootActive = false; const v = document.getElementById('veil'); if (v) v.style.display = 'none'; }
// Barra de progresso temporal: cada etapa tem o peso da duração medida nesta máquina;
// o preenchimento dentro da etapa é exponencial (anda rápido no início, nunca trava nem
// chega a 100% antes da hora) e um fator de velocidade global recalibra as expectativas
// a cada etapa concluída — noutra máquina a barra estica/encolhe proporcionalmente.
const veilBarEl = document.getElementById('veilbar'), veilPctEl = document.getElementById('veilpct');
const BOOT_STAGES = [
  ['building track…', 630], ['building sky…', 445], ['building the F2 car…', 2950],
  ['sound & effects…', 5], ['game rules…', 5], ['shaping the land…', 760],
  ['trackside details…', 540], ['painting foliage…', 2385], ['growing the forest…', 915],
  ['warming up…', 700], ['baking light…', 130], ['calibrating performance…', 470],
];
const BOOT_TOTAL = BOOT_STAGES.reduce((s, st) => s + st[1], 0);
let bootIx = -1, bootT0 = 0, bootSpeed = 1, bootCum = 0, bootSubFrac = -1;
function bootStage(i, label) {
  const now = performance.now(); console.log('[boot] stage', i, label || BOOT_STAGES[i][0], (now / 1000).toFixed(1) + 's');
  if (bootIx >= 0 && bootIx < BOOT_STAGES.length) {
    const w = BOOT_STAGES[bootIx][1];
    if (w >= 50) bootSpeed = Math.min(4, Math.max(0.25, 0.65 * bootSpeed + 0.35 * (now - bootT0) / w));
  }
  bootIx = i; bootT0 = now; bootCum = 0; bootSubFrac = -1;
  for (let k = 0; k < i; k++) bootCum += BOOT_STAGES[k][1];
  setMsg(label || BOOT_STAGES[i][0]);
}
// Progresso manual dentro da etapa atual (0..1): usado pelos trechos síncronos longos
// (lataria, pintura do atlas), que cedem o fio a cada pedaço para a barra repintar.
function bootSub(f) { if (f > bootSubFrac) bootSubFrac = f; }
const bootYield = () => new Promise(r => setTimeout(r, 0));
function bootFrame() {
  if (!bootActive) return;
  let p = 0;
  if (bootIx >= 0 && bootIx < BOOT_STAGES.length) {
    const w = BOOT_STAGES[bootIx][1], exp = Math.max(40, w * bootSpeed), t = performance.now() - bootT0;
    const f = Math.max(1 - Math.exp(-3 * t / exp), bootSubFrac < 0 ? 0 : Math.min(0.999, bootSubFrac));
    p = (bootCum + f * w) / BOOT_TOTAL;
    if (p > 0.996) p = 0.996;
  }
  if (veilBarEl) veilBarEl.style.width = (p * 100).toFixed(1) + '%';
  if (veilPctEl) veilPctEl.textContent = Math.floor(p * 100) + '%';
  requestAnimationFrame(bootFrame);
}
// chão de teste (asfalto com poças) para os modos de visualização isolada: ?scene=test, ?scene=car ...
function buildTestGround() {
  const fam = R.families.test || mkFamily('test', { src: 'mat_test' });
  const set = new MeshSet(fam); R.drawables.push(set);
  const mb = new MeshBuilder(); mb.mat(4).color(0.2, 0.2, 0.2); mb.quad(-300, 0, 300, 300, 0, 300, 300, 0, -300, -300, 0, -300);
  set.add(mb.upload(), 0, 7); return set;
}
// mundo provisório (campo de alturas colorido por zona) para testar vegetação/adereços isolados: usado quando não há cenário real
function buildPlaceholderWorld() {
  const fam = R.families.test || mkFamily('test', { src: 'mat_test' });
  const set = new MeshSet(fam); R.drawables.push(set);
  const st = 2, w = Math.floor((HF.w - 1) / st), h = Math.floor((HF.h - 1) / st), loc = new Float64Array(4);
  const cols = [[0.05, 0.05, 0.055], [0.5, 0.1, 0.1], [0.105, 0.165, 0.042], [0.34, 0.3, 0.24], [0.08, 0.12, 0.035], [0.07, 0.07, 0.075], [0.3, 0.3, 0.3]];
  const mb = new MeshBuilder(1 << 18); mb.mat(5);
  for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) {
    const x = HF.x0 + i * st, z = HF.z0 + j * st, y = hfAt(x, z);
    const nx = hfAt(x - 1, z) - hfAt(x + 1, z), nz = hfAt(x, z - 1) - hfAt(x, z + 1);
    let c = cols[4]; if (trackFarDist(x, z) < 70) { trackLocate(x, z, -1, loc); c = cols[zoneAt(loc[2], loc[3], loc[1])]; }
    mb.color(c[0], c[1], c[2]); mb.v(x, y + (c === cols[0] ? 0.3 : 0), z, nx, 2, nz, x, z);
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const a = j * (w + 1) + i; mb.quadI(a, a + w + 1, a + w + 2, a + 1); }
  set.add(mb.upload(), 0, 7);
}
function buildTestScene() {
  const set = buildTestGround();
  const mb = new MeshBuilder();
  const gl = new GlassSet(); R.transparents.push(gl);
  const g = new MeshBuilder(); g.mat(0).color(0.75, 0.9, 0.85); g.quad(-1, 0, 4, 1, 0, 4, 1, 1.5, 4, -1, 1.5, 4); gl.add_(g.upload(), 0);
  mb.mat(0).color(0.7, 0.2, 0.15); mb.box(0, 0.5, 0, 1, 1, 1);
  mb.mat(2).color(0.35, 0.55, 0.75); mb.rbox(2.5, 0.6, 0, 1.6, 1.2, 1.2, 0.3, 6);
  mb.mat(1).color(0.9, 0.9, 0.92); mb.cyl(-2.5, 0, 0, 0.5, 1.6, 0.3, 32, true, true);
  mb.mat(0).color(0.8, 0.8, 0.8); mb.tube([[-4, 0.2, 2], [-2, 1.2, 2.5], [0, 0.4, 3], [2, 1.5, 2.5], [4, 0.3, 2]], 0.06, 12);
  mb.mat(0).color(0.3, 0.6, 0.2); for (let i = 0; i < 40; i++) { const a = i * 2.4, r = 8 + i * 1.5; mb.cyl(Math.cos(a) * r, 0, Math.sin(a) * r, 0.3, 6 + (i % 5), 0.2, 10, false, true); }
  mb.mat(3).color(1, 0.2, 0.1); mb.box(0, 1.2, 0, 0.3, 0.3, 0.3);
  set.add(mb.upload(), 0, 7);
}
addEventListener('error', e => { const m = document.getElementById('veilmsg'); if (m) m.textContent = 'error: ' + e.message + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno; console.error(e.error || e.message); });
addEventListener('unhandledrejection', e => { const m = document.getElementById('veilmsg'); if (m) m.textContent = 'error: ' + (e.reason && e.reason.message || e.reason); });
async function main() {
  try {
    bootFrame();   // pinta a barra de progresso até o véu sair
    poolBoot();   // workers do boot (SharedArrayBuffer); se falhar, tudo roda síncrono como antes
    await gpuInit();
    bootStage(0); await new Promise(r => setTimeout(r));
    let _t = performance.now(); const _lg = n => { console.log('[boot]', n, ((performance.now() - _t) / 1000).toFixed(1) + 's'); _t = performance.now(); setMsg('loading: ' + n); };
    trackBuild(); _lg('trackBuild'); console.log('[boot] pool workers:', POOL.list.length, 'bad:', POOL.bad, 'isolated:', typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated);
    await heightFieldBuild(); _lg('heightField');
    await worldMapBuild(); _lg('worldMap');
    aiBuild(); _lg('aiBuild');   // aiBuild define TRK.line (trajetória) antes dos construtores de cena
    rendererInit();
    bootStage(1); await skyInit();
    await new Promise(r => setTimeout(r));
    if (GAME.mode === 'test') buildTestScene();
    if (GAME.mode === 'placeholder') { buildPlaceholderWorld(); GAME.init = () => { const p = trackPos(40, 0, new Float64Array(5)); setCamera(p[0] - 12, p[1] + 3, p[2] + 4, p[0] + 30, p[1] + 1, p[2], 0.9); R.cube.pos.set([p[0], p[1] + 1.2, p[2]]); }; }
    for (let bi = 0; bi < BUILD.length; bi++) { await new Promise(r => setTimeout(r)); await BUILD[bi](); _lg('BUILD[' + bi + ']'); }
    await Promise.all(R.pending);
    if (G.lastErr) throw new Error(G.lastErr);
    perfInit();
    renderStaticShadow();
    bootStage(9); await new Promise(r => setTimeout(r));
    if (GAME.init) GAME.init();
    else { setCamera(6, 2.2, 7, 0, 0.6, 0, 0.9); R.cube.pos.set([0, 1.2, 0]); }
    // aquece o cubemap de ambiente e calcula a luz ambiente (SH) a partir dele; duas rodadas para incluir o rebote
    bootStage(10); await new Promise(r => setTimeout(r));
    for (let k = 0; k < 2; k++) { for (let i = 0; i < 6; i++) renderFrame(); await computeSH(); }
    if (GAME.prewarm) {
      bootStage(11); await new Promise(r => setTimeout(r));
      const worst = await GAME.prewarm(); await computeSH();
      // Cadência: a 120 Hz só sobram 8,3 ms por quadro. Se a vista mais pesada não cabe com folga, os quadros se enfileiram
      // na GPU e o tempo de quadro oscila; nesse caso o jogo roda estável a 60 quadros por segundo (um quadro a cada dois
      // do monitor de 120 Hz). ?hz=120 ou ?hz=60 força a escolha.
      GAME.gpuWorstMs = worst; GAME.minFrameMs = Q.get('hz') === '120' ? 0 : (Q.get('hz') === '60' || worst > 6.2 || graphicsQuality() === 'performance') ? 14.6 : 0;
    }
    for (let i = 0; i < 8; i++) renderFrame();
    R.cam.first = true;
    setMsg(''); hideVeil(); const hint = document.getElementById('hint'); if (hint) setTimeout(() => { hint.style.opacity = 0; }, 9000);
    if (GAME.ui) uiInit();
    GAME.ready = true;
    if (!GAME.capture) requestAnimationFrame(rafLoop);
  } catch (e) { setMsg('error: ' + e.message); hideVeil(); document.getElementById('veilmsg') && (document.getElementById('veilmsg').textContent = 'error: ' + e.message); document.getElementById('veil') && (document.getElementById('veil').style.display = 'flex'); console.error(e); GAME.error = e.message; }
}
let _lastT = 0;
function rafLoop(t) {
  if (GAME.minFrameMs > 0 && _lastT && t - _lastT < GAME.minFrameMs) { requestAnimationFrame(rafLoop); return; }   // cadência de 60 Hz em monitor mais rápido
  if (GAME.ui && uiFrame(t)) { if (UI.st === ST.PAUSA) pauseCameraFrame(t); _lastT = 0; requestAnimationFrame(rafLoop); return; }   // menu aberto: o jogo e o som ficam parados e nada é renderizado
  let dt = _lastT ? (t - _lastT) / 1000 : 1 / 60; RT[3] = dt * 1000; if (dt > 0.05) dt = 0.05; _lastT = t;
  if (PERF.rec) perfFrameTimes(t);
  RT[2] = dt;
  if (GAME.tick) GAME.tick(false); else { RT[1] = dt; RT[0] += dt; }
  renderFrame();
  if (GAME.ui) uiAfter();
  if (PERF.rec) perfJsTime();
  requestAnimationFrame(rafLoop);
}
// --- API de captura (usada pelos scripts em trabalho/) ---
let _cap2d = null;
window.__cap = {
  ready: () => GAME.ready, error: () => GAME.error || G.lastErr || null,
  cam(ex, ey, ez, tx, ty, tz, fov) { if (typeof GS !== 'undefined') { GS.freeCam = true; GS.cut = true; } setCamera(ex, ey, ez, tx, ty, tz, fov); },
  // avança n quadros com passo fixo e renderiza cada um
  frames(n, dt) {
    dt = dt || 1 / 60; RT[2] = dt;
    for (let i = 0; i < n; i++) {
      if (GAME.ui && uiFrame()) continue;   // com ?ui=1&cap=1 (testes): o mesmo laço do jogo, a passo fixo — menu aberto não simula
      RT[3] = dt * 1000; if (GAME.tick) GAME.tick(true); else { RT[1] = dt; RT[0] += dt; } if (!this.noRender) renderFrame();
      if (GAME.ui) uiAfter();
    }
    if (this.noRender) return;
    // copia o quadro para um canvas 2D na mesma tarefa (o conteúdo do canvas WebGPU some depois de apresentado)
    if (!_cap2d) { _cap2d = document.createElement('canvas'); _cap2d.width = G.W; _cap2d.height = G.H; }
    _cap2d.getContext('2d').drawImage(G.canvas, 0, 0);
  },
  shot(type, q) { return _cap2d.toDataURL(type || 'image/png', q); },
  // aplica a pose i e deixa o quadro pronto para shot()
  pose(i) { poseApply(i); if (!_cap2d) { _cap2d = document.createElement('canvas'); _cap2d.width = G.W; _cap2d.height = G.H; } _cap2d.getContext('2d').drawImage(G.canvas, 0, 0); return POSES[i].nome; },
  poses() { return POSES.map(p => p.nome); },
  // medição só de intervalo entre quadros (sem consultas de tempo de GPU): usada para comparar com/sem 'timestamp-query'
  rafLog(n) { const a = new Float32Array(n); let i = 0, last = 0; const f = t => { if (last) a[i++] = t - last; last = t; if (i < n) requestAnimationFrame(f); else window.__rafLog = Array.from(a); }; requestAnimationFrame(f); },
  perfStart() { perfStart(); }, perfReport() { return perfReport(); }, restart() { gameRestart(); },
  // vista de cada câmera de TV para o ponto da pista 35 m antes dela (verificação de linha de visada)
  tvView(i) { const o = i * 4, p = trackPos(GS.tvData[o] - 30, 0, new Float64Array(5)); GS.freeCam = true; GS.frozen = true; GS.cut = true; setCamera(GS.tvData[o + 1], GS.tvData[o + 2], GS.tvData[o + 3], p[0], p[1] + 0.8, p[2], 0.5); return GS.tvN; },
  cadencia() { return { piorVistaMs: GAME.gpuWorstMs, minFrameMs: GAME.minFrameMs, hz: GAME.minFrameMs > 0 ? 60 : 'monitor' }; },
  // estado do jogo para os testes
  // --- som: grava os 16 controles a cada quadro de 1/60 s e sintetiza a trilha fora do tempo real, da mesma simulação
  somGravar(n) { SND.rec = new Int32Array(n * 16); SND.recN = 0; },
  somVolta(n) { this.somGravar(n); GS.frozen = false; GS.freeCam = false; GS.replayOn = true; gameRestart(); RT[2] = 1 / 60; for (let i = 0; i < n; i++) GAME.tick(true); return SND.recN; },
  somRender(mix, mudoDe, pausaDe) { return sndOffline(mix === undefined ? 63 : mix, mudoDe === undefined ? -1 : mudoDe, pausaDe === undefined ? -1 : pausaDe); },
  somPcm(i0, n) { const u = new Uint8Array(SND.pcm.buffer, i0 * 2, Math.min(n, SND.pcm.length - i0) * 2); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); },
  somCtl() { return Array.from(SND.rec.subarray(0, SND.recN * 16)); },
  // nível de pico do som em tempo real (só para os testes: liga um analisador na saída do sintetizador)
  somNivel() { if (!SND.node) return null; if (!SND.an) { SND.an = SND.ctx.createAnalyser(); SND.an.fftSize = 2048; SND.node.connect(SND.an); SND.anBuf = new Float32Array(2048); } SND.an.getFloatTimeDomainData(SND.anBuf); let p = 0; for (const v of SND.anBuf) p = Math.max(p, Math.abs(v)); return p; },
  // estado da interface para os testes
  ui() { return { ligada: GAME.ui, estado: GAME.ui ? Object.keys(ST)[UI.st] : null, menu: GAME.ui && UI.el.style.display !== 'none', painel: HUD.vis, stats: HUD.stats, mudo: SND.mute, som: SND.ctx ? SND.ctx.state : 'nenhum', somOk: SND.ok, somVia: SND.P ? 'AudioWorklet' : SND.node ? 'ScriptProcessor' : null, tempoAudio: SND.ctx ? SND.ctx.currentTime : 0, pose: UI.pose, bench: UI.bench, pad: UI.padN, replay: GS.replayOn, gpuTempo: G.hasTS, perfOn: PERF.on, gpuVivo: PERF.live[0] }; },
  state() { const V = VEH; return { rpm: V.rpm, thr: V.ctl[0], brk: V.ctl[1], keys: GS.keys, volta: LAP[3] === 1 ? V.time - LAP[0] : 0, ultima: LAP[1], melhor: LAP[2], voltas: V.laps, tempo: V.time, camPos: Array.from(R.cam.pos), camFwd: Array.from(R.cam.fwd), x: V.x, z: V.z, y: V.y, yaw: V.yaw, speed: Math.hypot(V.vx, V.vy), vx: V.vx, steer: V.steer, s: V.s, d: V.d, gear: V.gear, cam: GS.cam, lapS: V.lapS, off: V.offCount, hits: V.hits, tick: GS.tick60, zone: V.zone, brake: objParams(carObj().slotBody)[0], slip: Array.from(V.slip), particles: FX.pAlive, roll: V.roll, pitch: V.pitch, spin: V.spin[0] }; },
  dbg(name, scale, alpha) { setDebugView(name, scale, alpha); },
  R, G, GAME, TRK, GS, VEH, FX, RT, renderFrame, SND, HUD, UI, PERF, LAP,
  HF, VEG, WM, // TEMP: exposed for boot-opt determinism checks (revert before finishing)
};
main();
