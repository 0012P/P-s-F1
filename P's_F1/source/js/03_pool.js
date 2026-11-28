// Pool de workers para o boot: paraleliza as fases pesadas de CPU (campo de alturas, mapa de
// zonas, folhas do terreno, distribuição da vegetação) em N núcleos via SharedArrayBuffer.
// Cada job envia UMA string de código (funções puras via .toString + driver) e um shard por worker;
// os workers escrevem direto no SAB compartilhado ou devolvem buffers transferíveis.
// Qualquer falha (sem Worker/SAB, erro de spawn, erro no job, timeout) cai no caminho síncrono original.
const POOL = { list: [], n: 0, bad: false, jobs: 0 };
function poolCount() {
  try {
    if (typeof Worker === 'undefined' || typeof SharedArrayBuffer === 'undefined' || !self.crossOriginIsolated) return 0;
    const hc = navigator.hardwareConcurrency || 4;
    return Math.max(2, Math.min(8, hc));
  } catch (e) { return 0; }
}
function poolBoot() {
  if (POOL.list.length || POOL.bad) return POOL.list.length;
  const n = poolCount();
  if (!n) { POOL.bad = true; return 0; }
  // Bootstrap propositalmente simples e sem 'use strict': recebe {id, code, shard},
  // avalia o código (que termina atribuindo self.__res) e devolve o resultado.
  try {
    const url = URL.createObjectURL(new Blob([poolBootSrc()], { type: 'text/javascript' }));
    for (let i = 0; i < n; i++) POOL.list.push(new Worker(url));
    POOL.n = n;
  } catch (e) { POOL.bad = true; POOL.list = []; }
  return POOL.list.length;
}
function poolBootSrc() {
  return 'onmessage = function(e) {\n' +
    '  var m = e.data;\n' +
    '  try {\n' +
    '    self.__shard = m.shard;\n' +
    '    (0, eval)(m.code);\n' +
    '    var r = self.__res, x = self.__xfer || [];\n' +
    '    self.__res = null; self.__xfer = null; self.__shard = null;\n' +
    '    postMessage({ id: m.id, ok: true, r: r }, x);\n' +
    '  } catch (err) { try { postMessage({ id: m.id, ok: false, e: String((err && err.stack) || err) }); } catch (e2) {} }\n' +
    '};';
}
// Monta o código de um job: fns = [[nome, fnOuValor], ...] (+ strings brutas em raw), driver chamado como DRIVER(self.__shard).
function poolCode(fns, raw, driver) {
  let s = '';
  if (raw) for (const r of raw) s += r + '\n';
  for (const [n, v] of fns) s += 'const ' + n + ' = ' + (typeof v === 'function' ? v.toString() : JSON.stringify(v)) + ';\n';
  return 'void function(SH){\n' + s + '\nself.__res = (' + driver + ')(SH);\n}(self.__shard);';
}
// Executa code+shards nos workers (shards.length <= nº workers); devolve results[] na ordem. Rejeita em qualquer erro/timeout.
function poolCall(name, code, shards, timeoutMs) {
  if (!POOL.list.length) return Promise.reject(new Error('pool off'));
  const W = POOL.list, per = Math.ceil(shards.length / W.length);
  const jobs = [];
  for (let i = 0; i < shards.length; i++) jobs.push([i, shards[i]]);
  return new Promise((resolve, reject) => {
    const out = new Array(shards.length);
    let done = 0, failed = null;
    const timer = setTimeout(() => { failed = new Error('pool timeout: ' + name); cleanup(); reject(failed); }, timeoutMs || 120000);
    const cleanup = () => { clearTimeout(timer); for (const w of W) { w.onmessage = null; w.onerror = null; } };
    // distribui redondo: worker i pega os shards i, i+W, ...
    const pending = jobs.slice();
    const assign = (w) => {
      if (failed) return;
      const j = pending.shift();
      if (!j) return;
      const [si, shard] = j;
      w.onmessage = (e) => {
        const m = e.data;
        if (!m || m.id !== si) return;
        if (!m.ok) { failed = new Error('pool job failed: ' + name + ' :: ' + m.e); cleanup(); reject(failed); return; }
        out[si] = m.r; done++;
        if (done === shards.length) { cleanup(); resolve(out); } else assign(w);
      };
      w.onerror = (e) => { if (!failed) { failed = new Error('pool worker error: ' + name + ' :: ' + (e && e.message)); cleanup(); reject(failed); } };
      try { w.postMessage({ id: si, code, shard }); }
      catch (err) { if (!failed) { failed = err; cleanup(); reject(failed); } }
    };
    for (const w of W) assign(w);
  });
}
function poolShutdown() {
  for (const w of POOL.list) { try { w.terminate(); } catch (e) {} }
  POOL.list = []; POOL.n = 0;
}
