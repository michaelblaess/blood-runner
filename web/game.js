// Blood Runner in the browser. The game logic lives entirely in game.wasm (source: game/main.blood).
// This file only draws, plays sound and passes the input on.
const W = 480, H = 640, STEP = 1 / 60;
const FOES = 48, SHOTS = 160, BOOMS = 48, FOE = 40, SHOT = 20, BOOM = 20;
const SCROLL = 70, LOOP = 1920;
const EV = { shot: 1, boom: 2, hurt: 4, big: 8, item: 16, boss: 32, tick: 64 };
const $ = (id) => document.getElementById(id);
const canvas = $('view'), ctx = canvas.getContext('2d'), panel = $('panel'), startButton = $('start'), soundButton = $('sound');
const TEXT = {
  de: {
    title: 'Blood Runner - ein kleines Spiel in Blood', intro: 'Flieg über das Mutterschiff und hol Dir am Ende die Krabbe.', start: 'Losfliegen',
    keys: 'Pfeiltasten oder WASD, am Handy mit dem Finger ziehen.\nGeschossen wird von selbst. P macht Pause, M schaltet den Ton aus.',
    on: 'Ton an', off: 'Ton aus', best: 'Bestwert', crab: 'Achtung, Krabbe!', pause: 'Pause', idle: 'Der Autopilot hat gerade frei.', go: 'Weiterfliegen',
    won: 'Geschafft!', lost: 'Abgeschossen', scrap: 'Die Krabbe ist Schrott. ', points: 'Punkte', record: ', neuer Bestwert!', again: 'Noch mal',
    fail: 'Das Spiel lässt sich in diesem Browser nicht laden.', no: 'Geht leider nicht', blog: 'Zum Blogbeitrag', imprint: 'Impressum', privacy: 'Datenschutz',
  },
  en: {
    title: 'Blood Runner - a small game written in Blood', intro: 'Fly across the mothership and get the crab at the end.', start: 'Take off',
    keys: 'Arrow keys or WASD, on a phone drag with your finger.\nThe ship fires by itself. P pauses, M mutes the sound.',
    on: 'Sound on', off: 'Sound off', best: 'Best', crab: 'Beware of the crab!', pause: 'Paused', idle: 'The autopilot has the day off.', go: 'Keep flying',
    won: 'You made it!', lost: 'Shot down', scrap: 'The crab is scrap. ', points: 'points', record: ', a new best!', again: 'Once more',
    fail: 'This browser cannot load the game.', no: 'Sorry', blog: 'Read the blog post', imprint: 'Imprint', privacy: 'Privacy',
  },
};
const lang = (new URLSearchParams(location.search).get('lang') || navigator.language).startsWith('de') ? 'de' : 'en';
const T = TEXT[lang];
const number = (n) => n.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US');
document.documentElement.lang = lang;
document.title = T.title;
const site = lang === 'de' ? '' : '/en';
for (const [id, text, href] of [['text', T.intro], ['keys', T.keys], ['sound', T.on], ['blog', T.blog, '/blog/blood-vs-rattle/'], ['imprint', T.imprint, lang === 'de' ? '/impressum/' : '/legal/'], ['privacy', T.privacy, lang === 'de' ? '/datenschutz/' : '/privacy/']]) {
  $(id).textContent = text;
  if (href) $(id).href = site + href;
}
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

let wasm, mem, game, foes, shots, booms, sprites, atlas, groundImg;
let mode = 'menu', keys = 0, finger = null, target = [0, 0], last = 0, rest = 0, shake = 0, flash = 0, clock = 0, banner = 0;
let best = 0, sound = true; // best score lives only as long as the page, nothing is stored

const view = () => (mem && mem.buffer === wasm.memory.buffer ? mem : (mem = new DataView(wasm.memory.buffer)));
const f32 = (p) => view().getFloat32(p, true);
const u32 = (p) => view().getUint32(p, true);

// ---------- Sound ----------
let audio, master, music, musicBuffer, noise;
function initAudio() {
  if (audio) { audio.resume(); return; }
  audio = new AudioContext();
  master = audio.createGain();
  master.gain.value = sound ? 1 : 0;
  const limit = audio.createDynamicsCompressor();
  master.connect(limit).connect(audio.destination);
  noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
async function playMusic() {
  stopMusic();
  try {
    musicBuffer ??= await audio.decodeAudioData(await (await fetch('music.mp3')).arrayBuffer());
  } catch { return; } // the game runs without music too
  if (mode !== 'play') return;
  const gain = audio.createGain();
  gain.gain.value = 0.55;
  music = audio.createBufferSource();
  music.buffer = musicBuffer;
  music.loop = true;
  music.gainNode = gain;
  music.connect(gain).connect(master);
  music.start();
}
function stopMusic(fade = 0.1) {
  if (!music) return;
  music.gainNode.gain.setTargetAtTime(0, audio.currentTime, fade);
  music.stop(audio.currentTime + fade * 5);
  music = null;
}
function tone(type, from, to, time, volume) {
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + time);
  g.gain.setValueAtTime(volume, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + time);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + time);
}
function burst(time, from, volume) {
  const s = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain(), t = audio.currentTime;
  s.buffer = noise;
  f.type = 'lowpass';
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(60, t + time);
  g.gain.setValueAtTime(volume, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + time);
  s.connect(f).connect(g).connect(master);
  s.start(t, Math.random() * 0.3, time);
}
function hear(events) {
  if (!audio) return;
  if (events & EV.shot) tone('square', 980, 220, 0.07, 0.035);
  if (events & EV.tick) tone('square', 320, 180, 0.03, 0.03);
  if (events & EV.boom) burst(0.35, 2400, 0.4);
  if (events & EV.big) { burst(1.1, 1600, 0.75); tone('sine', 120, 30, 0.8, 0.5); }
  if (events & EV.hurt) { burst(0.7, 1200, 0.6); tone('sawtooth', 400, 50, 0.6, 0.15); }
  if (events & EV.item) [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone('square', f, f, 0.12, 0.07), i * 60));
  if (events & EV.boss) [0, 450, 900].forEach((d) => setTimeout(() => tone('sawtooth', 220, 440, 0.38, 0.1), d));
}

// ---------- Drawing ----------
const stars = Array.from({ length: 90 }, () => [Math.random() * W, Math.random() * H, 0.3 + Math.random()]);
let sparks = [];
const known = new Set();

function sprite(name, x, y, scale = 1 / 3, angle = 0) {
  const [sx, sy, w, h] = atlas[name];
  ctx.save();
  ctx.translate(x, y);
  if (angle) ctx.rotate(angle);
  ctx.drawImage(sprites, sx, sy, w, h, -w * scale / 2, -h * scale / 2, w * scale, h * scale);
  ctx.restore();
}
function glow(x, y, r, inner, outer, alpha = 1) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1;
}
function drawBackground(time) {
  ctx.fillStyle = '#05060d';
  ctx.fillRect(0, 0, W, H);
  for (const [x, y, z] of stars) {
    ctx.fillStyle = `rgb(170 195 255 / ${0.25 + z * 0.5})`;
    ctx.fillRect(x, (y + time * 26 * z) % H, 1 + z * 0.8, 1 + z * 2.2);
  }
  // The mothership enters from above and repeats
  const off = (time * SCROLL) % LOOP;
  for (const y of [off - LOOP, off]) if (y < H && y > -LOOP) ctx.drawImage(groundImg, 0, y, W, LOOP);
}
function drawFoes() {
  for (const ground of [true, false]) {
    for (let i = 0; i < FOES; i++) {
      const p = foes + i * FOE;
      if (!u32(p + 36) || f32(p + 12) < 0) continue;
      const kind = u32(p + 28), x = f32(p), y = f32(p + 4), t = f32(p + 12), hit = f32(p + 20) > 0;
      if ((kind === 3) !== ground) continue;
      if (!ground) {
        ctx.globalAlpha = 0.38;
        ctx.filter = 'brightness(0)';
        drawFoe(kind, x + 16, y + 24, t);
        ctx.filter = 'none';
        ctx.globalAlpha = 1;
      }
      drawFoe(kind, x, y, t);
      if (hit) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = kind === 4 ? 0.3 : 1;
        drawFoe(kind, x, y, t);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      }
    }
  }
}
function drawFoe(kind, x, y, t) {
  if (kind === 0) sprite(`scout${Math.floor(t * 18) % 6}`, x, y);
  else if (kind === 1) sprite('fighter', x, y);
  else if (kind === 2) sprite('heavy', x, y, 0.34);
  else if (kind === 3) {
    sprite('turret', x, y);
    sprite('gun', x, y, 1 / 3, Math.atan2(f32(game + 4) - y, f32(game) - x) - Math.PI / 2);
  } else {
    const swing = Math.sin(t * 2.2) * 0.25;
    sprite('claw', x - 74, y + 52, 0.42, 0.3 + swing);
    sprite('claw', x + 74, y + 52, 0.42, -0.3 - swing);
    sprite('boss', x, y, 0.42);
  }
}
function drawShots() {
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < SHOTS; i++) {
    const p = shots + i * SHOT, side = u32(p + 16);
    if (!side) continue;
    const x = f32(p), y = f32(p + 4);
    if (side === 1) {
      const a = Math.atan2(f32(p + 12), f32(p + 8));
      ctx.lineCap = 'round';
      for (const [w, c] of [[7, 'rgb(20 120 255 / .35)'], [2.5, '#c8f2ff']]) {
        ctx.strokeStyle = c;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - Math.cos(a) * 15, y - Math.sin(a) * 15);
        ctx.stroke();
      }
    } else if (side === 2) {
      glow(x, y, 13, '#ff3bd0', 'rgb(255 0 120 / 0)');
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(x, y, 3.5, 0, 7);
      ctx.fill();
    } else {
      glow(x, y, 30 + Math.sin(clock * 9) * 5, '#36ff9b', 'rgb(0 255 130 / 0)', 0.8);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#0c7a45';
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, 7);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 17px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('P', x, y + 6);
      ctx.globalCompositeOperation = 'lighter';
    }
  }
  ctx.globalCompositeOperation = 'source-over';
}
function drawBooms(dt) {
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < BOOMS; i++) {
    const p = booms + i * BOOM;
    if (!u32(p + 16)) { known.delete(i); continue; }
    const t = f32(p + 8), x = f32(p), y = f32(p + 4), size = f32(p + 12);
    if (t < 0) continue;
    if (!known.has(i)) {
      known.add(i);
      const n = calm ? 8 : Math.min(40, 10 + size / 3);
      for (let k = 0; k < n; k++) {
        const a = Math.random() * 7, v = (0.5 + Math.random() * 2.6) * size;
        sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 0.35 + Math.random() * 0.6 });
      }
    }
    const grow = 1 - Math.exp(-t * 9), fade = Math.max(0, 1 - t / 0.75);
    if (t < 0.12) glow(x, y, size * 1.5, '#fff', 'rgb(255 210 120 / 0)', 1 - t / 0.12);
    for (let k = 0; k < 6; k++) {
      const a = k * 1.047 + i, d = size * 0.45 * grow * (k % 2 ? 1 : 0.6);
      glow(x + Math.cos(a) * d, y + Math.sin(a) * d, size * (0.35 + grow * 0.35), `rgb(255 ${Math.round(190 * fade + 30)} ${Math.round(90 * fade * fade)})`, 'rgb(160 20 0 / 0)', fade * 0.75);
    }
    ctx.strokeStyle = `rgb(255 190 120 / ${Math.max(0, 0.8 - t * 2)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, size * (0.3 + grow * 1.2), 0, 7);
    ctx.stroke();
  }
  sparks = sparks.filter((s) => (s.t += dt) < s.life);
  for (const s of sparks) {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.vx *= 1 - dt * 2.5;
    s.vy *= 1 - dt * 2.5;
    const a = 1 - s.t / s.life;
    ctx.fillStyle = `rgb(255 ${Math.round(110 + 130 * a)} ${Math.round(150 * a * a)} / ${a})`;
    ctx.fillRect(s.x - 1.5, s.y - 1.5, 1.5 + a * 2, 1.5 + a * 2);
  }
  ctx.globalCompositeOperation = 'source-over';
}
function drawPlayer() {
  const phase = u32(game + 40), safe = f32(game + 16), x = f32(game), y = f32(game + 4);
  if (phase === 2 || y < -60) return;
  const name = `player${Math.max(0, Math.min(4, Math.round(f32(game + 8) * 2 + 2)))}`;
  ctx.globalAlpha = 0.38;
  ctx.filter = 'brightness(0)';
  sprite(name, x + 16, y + 24);
  ctx.filter = 'none';
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'lighter';
  for (const side of [-4.4, 4.4]) glow(x + side, y + 32, 9 + Math.sin(clock * 50) * 2.5, '#9be4ff', 'rgb(0 90 255 / 0)');
  ctx.globalCompositeOperation = 'source-over';
  sprite(name, x, y);
  if (safe > 0 && !phase) {
    ctx.strokeStyle = `rgb(110 210 255 / ${0.35 + Math.sin(clock * 14) * 0.25})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 36, 0, 7);
    ctx.stroke();
  }
}
function label(text, x, y, size, align, color = '#fff') {
  ctx.font = `bold ${size}px "Trebuchet MS", "Segoe UI", sans-serif`;
  ctx.textAlign = align;
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#05060d';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}
function drawHud() {
  label(number(u32(game + 28)), 14, 28, 22, 'left');
  label(`${T.best} ${number(Math.max(best, u32(game + 28)))}`, 14, 46, 12, 'left', '#b9c2d8');
  for (let i = 0; i < u32(game + 32); i++) sprite('player2', W - 22 - i * 28, 24, 0.17);
  const hp = view().getInt32(game + 52, true);
  if (hp > 0) {
    const part = wasm.game_root(hp);
    ctx.fillStyle = '#05060d';
    ctx.fillRect(118, 12, 244, 12);
    ctx.fillStyle = part > 0.5 ? '#ff8a1f' : '#ff2f45';
    ctx.fillRect(120, 14, 240 * part, 8);
  }
  if (banner > 0) label(T.crab, W / 2, 250, 38, 'center', Math.sin(clock * 16) > -0.3 ? '#ff8a1f' : '#fff');
}
function draw(dt) {
  const scale = canvas.width / W;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  if (shake > 0 && !calm) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  drawBackground(f32(game + 20));
  drawFoes();
  drawPlayer();
  drawShots();
  drawBooms(dt);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  if (flash > 0 && !calm) {
    ctx.fillStyle = `rgb(255 255 255 / ${flash * 0.45})`;
    ctx.fillRect(0, 0, W, H);
  }
  drawHud();
}

// ---------- Flow ----------
function show(title, text, button) {
  panel.querySelector('h1').textContent = title;
  $('text').textContent = text;
  startButton.textContent = button;
  panel.hidden = false;
  startButton.focus({ preventScroll: true });
}
function begin() {
  initAudio();
  if (mode === 'pause') { mode = 'play'; panel.hidden = true; return; }
  const seed = Number(new URLSearchParams(location.search).get('seed')) || (Math.random() * 2 ** 31) >>> 0;
  wasm.game_start(game, foes, FOES, shots, SHOTS, booms, BOOMS, seed);
  sparks = [];
  known.clear();
  keys = 0;
  finger = null;
  rest = shake = flash = banner = 0;
  mode = 'play';
  panel.hidden = true;
  playMusic();
}
function pause() {
  if (mode !== 'play') return;
  mode = 'pause';
  keys = 0;
  finger = null;
  audio?.suspend();
  show(T.pause, T.idle, T.go);
}
function finish(won) {
  mode = 'over';
  const lastScore = u32(game + 28);
  const record = lastScore > best;
  best = Math.max(best, lastScore);
  stopMusic(0.6);
  const points = `${number(lastScore)} ${T.points}${record ? T.record : '.'}`;
  show(won ? T.won : T.lost, won ? T.scrap + points : points, T.again);
}
function tick() {
  const e = wasm.game_step(game, foes, FOES, shots, SHOTS, booms, BOOMS, keys | (finger === null ? 0 : 16), target[0], target[1], STEP);
  hear(e);
  if (e & EV.big) { shake = 16; flash = 0.7; }
  if (e & EV.boom) shake = Math.max(shake, 4);
  if (e & EV.hurt) { shake = 14; flash = 0.5; }
  if (e & EV.boss) banner = 2.4;
  const phase = u32(game + 40);
  if (phase && f32(game + 24) > (phase === 1 ? 3 : 1.6)) finish(phase === 1);
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (mode !== 'play') return;
  clock += dt;
  shake = Math.max(0, shake - dt * 30);
  flash = Math.max(0, flash - dt * 3);
  banner = Math.max(0, banner - dt);
  for (rest += dt; rest >= STEP && mode === 'play'; rest -= STEP) tick();
  draw(dt);
}

// ---------- Input ----------
const KEYS = { ArrowLeft: 1, KeyA: 1, ArrowRight: 2, KeyD: 2, ArrowUp: 4, KeyW: 4, ArrowDown: 8, KeyS: 8 };
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (KEYS[e.code] && mode === 'play') { keys |= KEYS[e.code]; e.preventDefault(); }
  if (e.code === 'KeyP' || e.code === 'Escape') { if (mode === 'pause') begin(); else pause(); }
  if (e.code === 'KeyM') toggleSound();
});
addEventListener('keyup', (e) => { keys &= ~(KEYS[e.code] || 0); });
addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
// A finger moves the ship relative to where it touched, so the hand does not cover it
function spot(e) {
  const r = canvas.getBoundingClientRect();
  return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H];
}
canvas.addEventListener('pointerdown', (e) => {
  if (mode !== 'play') return;
  const [x, y] = spot(e);
  finger = { id: e.pointerId, dx: f32(game) - x, dy: f32(game + 4) - y };
  target = [f32(game), f32(game + 4)];
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!finger || finger.id !== e.pointerId) return;
  const [x, y] = spot(e);
  target = [x + finger.dx, y + finger.dy];
});
for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, (e) => { if (finger?.id === e.pointerId) finger = null; });
function toggleSound() {
  sound = !sound;
  soundButton.textContent = sound ? T.on : T.off;
  soundButton.setAttribute('aria-pressed', String(sound));
  if (master) master.gain.value = sound ? 1 : 0;
}
soundButton.addEventListener('click', () => { toggleSound(); soundButton.blur(); });
startButton.addEventListener('click', begin);

function resize() {
  canvas.width = Math.min(960, Math.round(canvas.clientWidth * devicePixelRatio)) || W;
  canvas.height = Math.round(canvas.width * H / W);
  if (wasm) draw(0);
}
const image = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(src)); i.src = src; });
try {
  const [bytes, a, s, g] = await Promise.all([
    fetch('game.wasm').then((r) => { if (!r.ok) throw new Error('game.wasm'); return r.arrayBuffer(); }),
    fetch('sprites.json').then((r) => r.json()), image('sprites.webp'), image('ground.webp'),
  ]);
  const { instance } = await WebAssembly.instantiate(bytes);
  [atlas, sprites, groundImg] = [a, s, g];
  const e = instance.exports;
  e.__wasm_call_ctors?.();
  const block = (n) => e.blood_alloc(n, 16) >>> 0;
  [game, foes, shots, booms] = [block(64), block(FOES * FOE), block(SHOTS * SHOT), block(BOOMS * BOOM)];
  wasm = e;
  e.game_start(game, foes, FOES, shots, SHOTS, booms, BOOMS, 1);
  resize();
  addEventListener('resize', resize);
  startButton.disabled = false;
  startButton.textContent = T.start;
  startButton.focus({ preventScroll: true });
  requestAnimationFrame(frame);
} catch (error) {
  console.error(error);
  $('text').textContent = T.fail;
  startButton.textContent = T.no;
}
