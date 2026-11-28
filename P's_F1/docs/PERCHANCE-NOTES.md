# Uno with a Ladder — Fable version (Perchance port)

Faithful port of the `fable/` game from https://github.com/viktorkav/uno-com-escada
(Fiat Uno Mille EP 1996 with a ladder on the roof, Serra da Mata circuit, WebGPU, no external assets).
Translated to English (menus, HUD, messages, trackside banners). Proper nouns kept (Serra da Mata, Uno).

## O que está onde

- `index.html` (raiz) — o jogo completo, idêntico ao `fable/index.html` original, só que
  como fragmento de body (o `<style>` + HTML + `<script>`; sem `<html>/<head>/<body>`),
  que é o formato que o Perchance espera. Inclui um override `body{text-align:left}` porque
  a plataforma centraliza texto do body por padrão.
- `main.pjs` (raiz) — só `$meta` (título, descrição, `header mode = minimal` para dar
  tela cheia ao canvas).
- `src/fable/source/` — código-fonte legível original (js/ + wgsl/ + shell.html + build.mjs),
  copiado do repositório para edição futura.
- `src/fable/index.html` — o `index.html` construído original, guardado como referência.
- `src/upstream-*` — README, LICENSE e pedidos/ do repositório original.

## Reconstruir o index.html após editar as fontes

Igual ao original (Node 18+, sem dependências), mas apontando para `src/fable`:

```bash
node src/fable/source/build.mjs --src src/fable/source --out /tmp/fable.html
```

Depois converta `/tmp/fable.html` em fragmento Perchance: extraia o conteúdo de
`<style>`, o HTML do `<body>` sem o `<script>`, e o JS do `<script>`, e monte:

```html
<style>...css... body{text-align:left;background:#000;} #c{max-width:100%;max-height:100%;}</style>
...body html...
<script>...js...</script>
```

(O corpo do jogo não contém `[`/`]`, então o templating do Perchance não interfere;
`<script>`/`<style>` nunca são processados.)

## Notas de verificação

- O jogo exige WebGPU (Chrome/Edge desktop). Sem WebGPU ele mostra `erro: ...` em `#msg`.
- Boot é pesado de propósito: `heightFieldBuild` + `CAR.build` + `worldBuild` + `veg`
  levam ~10 s num rasterizador por software (SwiftShader) e alguns segundos numa GPU real
  (alvo original: MacBook Pro M4 Max em 2560×1440). As fases pesadas usam workers
  (SharedArrayBuffer) com fallback síncrono. O `window.__cap.ready()` vira `true` quando termina.
- Para depurar o boot por etapas, remende o `main();` final para
  `window.__main = main;` e exponha as funções de init via `window.__steps`.

## Screen recorder

Press Ctrl+Shift+K (Cmd+Shift+K on Mac) to open the WebP screen recorder
(loader snippet at the end of `shell.html`, library loads on demand). Pick the browser tab,
record a short clip, and download it as an animated WebP — suitable for `$meta.image`
(max 5 MiB). The game ignores Ctrl/Shift-modified keys, so there is no hotkey conflict.

## Boot cost (measured, software-rendered test box)

Total ~10 s here (was ~46 s; target quarter reached via workers + atlas rewrite),
~seconds on the target M4 Max. Where it goes now:

- track ~0.6 s: heightField/zone rows sharded over up to 8 workers (SharedArrayBuffer;
  sync fallback intact) — was ~11 s.
- CAR.build ~2.9 s: parametric body skin (station profile memo by exact x).
- worldBuild ~0.8 s: terrain leaves sharded over workers — was ~6.8 s.
- veg-atlas ~2.4 s: canvas painting (~1 s) + histogram coverage/box-blur/LUT mips
  (~0.2 s) + de-duped divide-light fill loop — was ~11 s.
- veg-place ~0.3 s: placement shards over workers, bit-identical to sync
  (pure vegSeed per-instance variation keeps cell streams untouched) — was ~5.4 s.
- gameWarmup/gamePrewarm/uiWarmup: JIT warmups + cadence calibration (kept).
- gamePrewarm: 36 track viewpoints x 3 frames (was 6) to pick 60/120 Hz cadence.

Workers require crossOriginIsolated + SharedArrayBuffer; any failure falls back
to the original synchronous path. All modes (?scene=test/car/placeholder/world,
?noveg) keep working.

A loading veil covers the canvas during boot (the prewarm used to visibly
fast-forward around the track) with per-phase progress messages.
