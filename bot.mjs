// Plays without a browser: six runs with a dodging bot, one without any input.
import { readFileSync } from 'node:fs';
const { instance } = await WebAssembly.instantiate(readFileSync(new URL('web/game.wasm', import.meta.url)));
const e = instance.exports; e.__wasm_call_ctors?.();
const F = 48, S = 160, B = 48;
const g = e.blood_alloc(256, 16), f = e.blood_alloc(F * 40, 16), s = e.blood_alloc(S * 20, 16), b = e.blood_alloc(B * 20, 16);
function play(seed, smart) {
  e.game_start(g, f, F, s, S, b, B, seed);
  let max = { foes: 0, shots: 0, booms: 0 }, seen = 0, boss = 0;
  for (let n = 0; n < 60 * 150; n++) {
    const V = new DataView(e.memory.buffer);
    const x = V.getFloat32(g, true), y = V.getFloat32(g + 4, true);
    let tx = 240, ty = 540, nf = 0, ns = 0, nb = 0, best = 1e9;
    for (let i = 0; i < F; i++) { const p = f + i * 40; if (!V.getUint32(p + 36, true)) continue; nf++;
      const fx = V.getFloat32(p, true), fy = V.getFloat32(p + 4, true);
      if (fy > 0 && fy < 480 && Math.abs(fx - x) < best) { best = Math.abs(fx - x); tx = fx; } }
    let push = 0;
    for (let i = 0; i < S; i++) { const p = s + i * 20; const side = V.getUint32(p + 16, true); if (!side) continue; ns++;
      const sx = V.getFloat32(p, true), sy = V.getFloat32(p + 4, true);
      if (side === 3) { tx = sx; }
      if (side === 2 && Math.abs(sx - x) < 40 && y - sy < 130 && y - sy > -20) push += sx > x ? -1 : 1; }
    for (let i = 0; i < B; i++) if (V.getUint32(b + i * 20 + 16, true)) nb++;
    max = { foes: Math.max(max.foes, nf), shots: Math.max(max.shots, ns), booms: Math.max(max.booms, nb) };
    if (push) tx = x + push * 60;
    const ev = e.game_step(g, f, F, s, S, b, B, smart ? 16 : 0, tx, ty, 1 / 60);
    seen |= ev;
    const phase = new DataView(e.memory.buffer).getUint32(g + 40, true);
    if (phase) { const D = new DataView(e.memory.buffer);
      return { seed, smart, phase: ['', 'won', 'lost'][phase], t: D.getFloat32(g + 20, true).toFixed(1), score: D.getUint32(g + 28, true), lives: D.getUint32(g + 32, true), seen, ...max }; }
  }
  return 'no end';
}
for (const seed of [1, 2, 3, 4, 5, 6]) console.log(JSON.stringify(play(seed, true)));
console.log(JSON.stringify(play(7, false)));
const t = process.hrtime.bigint(); let n = 0; e.game_start(g, f, F, s, S, b, B, 9);
for (; n < 60 * 60; n++) e.game_step(g, f, F, s, S, b, B, 0, 0, 0, 1 / 60);
console.log('one step on average', Number(process.hrtime.bigint() - t) / n / 1000, 'microseconds');
