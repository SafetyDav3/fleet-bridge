// Fleet's waiting games: seven small originals to play while Claude works. Forklift Crossing (drive the pallet to the
// shipping dock), Flappy Gusset (a sheet-metal pigeon through the I-beams), Inbox Asteroids (clear the inbox),
// Backlog Breaker (smash the to-do list), Night Shift Pinball, Steel Toe Sam (run to the punch clock) and Dope Run
// (a buy-low, sell-high trading game, played with buttons).
// One canvas, drawn in the theme's own colours, no libraries. A game pauses itself the moment a project needs you.
(() => {
'use strict';
const W = 800, H = 600;
const $ = id => document.getElementById(id);
const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
const store = { get() { try { return JSON.parse(localStorage.getItem('fleet-games') || '{}') || {}; } catch { return {}; } }, set(v) { try { localStorage.setItem('fleet-games', JSON.stringify(v)); } catch {} } };
let best = store.get();
let ov = null, cv = null, cx = null, game = null, raf = 0, last = 0, paused = false, P = null, seen = new Set(), pending = null;
const keys = {};

function palette() {
  const g = getComputedStyle(document.documentElement), v = (k, d) => (g.getPropertyValue(k) || '').trim() || d;
  return { bg: v('--bg', '#05060c'), ink: v('--ink', '#f2e8dc'), mut: v('--mut', '#9a93a8'), or: v('--or', '#ff9c38'), sk: v('--sk', '#8fb8ff'), rd: v('--rd', '#ff5b4f'),
    gn: v('--gn', '#7ee08a'), li: v('--li', '#c9a0f0'), ln: v('--ln', '#262a40'), pn: v('--pn', '#0d0f1c'), card: v('--card', '#0b0d18'),
    font: getComputedStyle(document.body).fontFamily || 'sans-serif' };
}
function text(t, x, y, size, color, align = 'center', weight = 700) { cx.font = weight + ' ' + size + 'px ' + P.font; cx.fillStyle = color; cx.textAlign = align; cx.textBaseline = 'middle'; cx.fillText(t, x, y); }
// words that must fit a width: the font shrinks until they do
function fit(t, x, y, max, size, color, weight = 700) { cx.font = weight + ' ' + size + 'px ' + P.font; let s2 = size; while (s2 > 8 && cx.measureText(t).width > max) { s2 -= .5; cx.font = weight + ' ' + s2 + 'px ' + P.font; } text(t, x, y, s2, color, 'center', weight); }
function hud(g) {
  cx.fillStyle = P.bg; cx.globalAlpha = .7; cx.fillRect(0, 0, W, 34); cx.globalAlpha = 1;
  text('SCORE ' + g.score, 16, 18, 18, P.ink, 'left');
  text('BEST ' + Math.max(best[g.id] || 0, g.score), W / 2, 18, 18, P.mut);
  if (g.lives != null) text('♥'.repeat(Math.max(0, g.lives)), W - 16, 18, 18, P.rd, 'right');
}
// a line of comedy in the middle of the screen, fading out
function say(g, t, secs = 2.2) { g.msg = t; g.msgT = secs; }
function panel(x, y, w, h, edge) {
  cx.fillStyle = 'rgba(0,0,0,.45)'; cx.beginPath(); cx.roundRect(x + 6, y + 8, w, h, 16); cx.fill();
  cx.fillStyle = P.bg; cx.globalAlpha = .92; cx.beginPath(); cx.roundRect(x, y, w, h, 16); cx.fill(); cx.globalAlpha = 1;
  cx.strokeStyle = edge || P.ln; cx.lineWidth = 2; cx.stroke();
}
function drawMsg(g) {
  const blink = .8 + Math.sin(now() * 3) * .2;
  if (g.over) {
    const lines = (g.stats ? g.stats() : []).filter(Boolean), h = 170 + lines.length * 26;
    panel(W / 2 - 250, H / 2 - h / 2, 500, h, P.rd);
    text(g.overText || 'GAME OVER', W / 2, H / 2 - h / 2 + 40, 34, P.rd);
    text(String(g.score), W / 2, H / 2 - h / 2 + 88, 40, P.ink, 'center', 800);
    text(g.newBest ? 'NEW BEST!' : 'Best ' + (best[g.id] || 0), W / 2, H / 2 - h / 2 + 122, 16, g.newBest ? P.gn : P.mut, 'center', 700);
    lines.forEach((l, i) => text(l, W / 2, H / 2 - h / 2 + 152 + i * 26, 15, P.mut, 'center', 600));
    cx.globalAlpha = blink; text('Space to play again', W / 2, H / 2 + h / 2 - 22, 18, P.sk); cx.globalAlpha = 1;
  }
  if (g.msgT > 0 && g.msg && !g.ready) {
    const my = g.over ? H / 2 - (170 + (g.stats ? g.stats().filter(Boolean).length : 0) * 26) / 2 - 34 : H / 2 - 40;
    cx.globalAlpha = Math.min(1, g.over ? 1 : g.msgT); cx.fillStyle = 'rgba(0,0,0,.5)'; cx.font = '700 26px ' + P.font; const mw = cx.measureText(g.msg).width; cx.fillRect(W / 2 - mw / 2 - 16, my - 21, mw + 32, 42); text(g.msg, W / 2, my, 26, P.or); cx.globalAlpha = 1;
  }
  if (g.ready) {
    panel(70, H / 2 - 130, W - 140, 270, P.or);
    cx.shadowColor = P.or; cx.shadowBlur = 18; text(g.title, W / 2, H / 2 - 82, 44, P.or, 'center', 900); cx.shadowBlur = 0;
    text(g.howto, W / 2, H / 2 - 30, 18, P.ink, 'center', 600);
    if (g.tips) g.tips.forEach((t, i) => text(t, W / 2, H / 2 + 4 + i * 24, 14, P.mut, 'center', 600));
    text('Best ' + (best[g.id] || 0), W / 2, H / 2 + 86, 15, P.mut, 'center', 700);
    cx.globalAlpha = blink; text('Press Space to start', W / 2, H / 2 + 114, 20, P.sk); cx.globalAlpha = 1;
  }
}
// ---- sound: tiny effects made in code (no files), only while Fleet's sound is on; M turns game sound off ----
let actx = null, gameMute = !!store.get().__mute;
const SFX = {   // [frequency, glide-to, length s, wave, level, noise]
  blip: [[660, 0, .06, 'square', .25]], jump: [[300, 700, .14, 'square', .2]], coin: [[988, 0, .06, 'square', .2], [1319, 0, .12, 'square', .2, 0, .06]],
  hit: [[200, 60, .14, 'sawtooth', .3]], boom: [[120, 30, .5, 'sawtooth', .35, 1]], power: [[440, 0, .08, 'triangle', .3], [660, 0, .08, 'triangle', .3, 0, .08], [880, 0, .16, 'triangle', .3, 0, .16]],
  laser: [[1200, 300, .1, 'square', .15]], bounce: [[520, 0, .04, 'triangle', .3]], thud: [[110, 50, .1, 'sine', .5]], lose: [[440, 110, .6, 'triangle', .3]],
  win: [[523, 0, .1, 'square', .2], [659, 0, .1, 'square', .2, 0, .1], [784, 0, .1, 'square', .2, 0, .2], [1047, 0, .3, 'square', .2, 0, .3]],
  flap: [[180, 320, .07, 'triangle', .25]], bumper: [[740, 370, .09, 'square', .22]], tick: [[1500, 0, .02, 'square', .12]], cash: [[1568, 0, .05, 'square', .18], [2093, 0, .14, 'square', .18, 0, .05]],
  siren: [[700, 1000, .25, 'triangle', .2], [1000, 700, .25, 'triangle', .2, 0, .25]],
};
function sfx(name) {
  if (gameMute || !(window.fleetSoundOn ? window.fleetSoundOn() : true) || !SFX[name]) return;
  try {
    actx = actx || new AudioContext(); if (actx.state === 'suspended') actx.resume();
    const t0 = actx.currentTime + .01, out = actx.createGain(); out.gain.value = .35; out.connect(actx.destination);
    for (const [f, to, len, type, lvl, noise, at = 0] of SFX[name]) {
      const g = actx.createGain(), s = t0 + at; g.gain.setValueAtTime(lvl, s); g.gain.exponentialRampToValueAtTime(.001, s + len); g.connect(out);
      if (noise) { const b = actx.createBuffer(1, actx.sampleRate * len, actx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length); const n = actx.createBufferSource(); n.buffer = b; const lp = actx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; n.connect(lp); lp.connect(g); n.start(s); }
      else { const o = actx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, s); if (to) o.frequency.exponentialRampToValueAtTime(to, s + len); o.connect(g); o.start(s); o.stop(s + len + .02); }
    }
  } catch {}
}
// floating words and points that rise from where something happened
function float(g, x, y, t, color, size = 18) { (g.floats || (g.floats = [])).push({ x, y, t: .9, life: .9, s: t, color: color || P.ink, size }); }
// a short freeze on a big hit: the frame holds so the hit lands
function freeze(g, secs) { g.freeze = Math.max(g.freeze || 0, secs); }
// ---- effects shared by every game: particles (sparks, dust, debris, confetti) and screen shake ----
const fxOf = g => g.sfx || (g.sfx = []);
function burst(g, x, y, color, n = 12, sp = 180, life = .6, size = 3, grav = 0) {
  const a = fxOf(g); if (a.length > 400) return;
  for (let i = 0; i < n; i++) { const t = Math.random() * Math.PI * 2, v = sp * (.25 + Math.random() * .75); a.push({ x, y, vx: Math.cos(t) * v, vy: Math.sin(t) * v, t: life * (.5 + Math.random() * .5), life, color, size: size * (.6 + Math.random() * .8), grav }); }
}
function stepFx(g, dt) {
  const a = fxOf(g), drag = Math.pow(.15, dt);
  for (const q of a) { q.t -= dt; q.vx *= drag; q.vy = q.grav ? q.vy + q.grav * dt : q.vy * drag; q.x += q.vx * dt; q.y += q.vy * dt; }
  g.sfx = a.filter(q => q.t > 0); if (g.shake) g.shake = Math.max(0, g.shake - dt * 40);
  if (g.floats) { for (const f of g.floats) { f.t -= dt; f.y -= 50 * dt; } g.floats = g.floats.filter(f => f.t > 0); }
}
function drawFx(g, ox = 0) {
  for (const q of fxOf(g)) { cx.globalAlpha = Math.max(0, Math.min(1, q.t / q.life * 1.5)); cx.fillStyle = q.color; cx.fillRect(q.x - ox - q.size / 2, q.y - q.size / 2, q.size, q.size); }
  for (const f of g.floats || []) { cx.globalAlpha = Math.min(1, f.t / f.life * 2); const sc = 1 + Math.max(0, f.t - f.life + .15) * 3; cx.strokeStyle = 'rgba(0,0,0,.6)'; cx.lineWidth = 4; cx.font = '800 ' + f.size * sc + 'px ' + P.font; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.strokeText(f.s, f.x - ox, f.y); cx.fillStyle = f.color; cx.fillText(f.s, f.x - ox, f.y); }
  cx.globalAlpha = 1;
}
const now = () => performance.now() / 1000;
function vignette() { const v = cx.createRadialGradient(W / 2, H / 2, H * .35, W / 2, H / 2, H * .85); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.35)'); cx.fillStyle = v; cx.fillRect(0, 0, W, H); }
function end(g, overText) {
  if (g.over) return;
  g.over = true; g.overText = overText; g.overAt = performance.now();
  if (g.score > (best[g.id] || 0)) { best[g.id] = g.score; g.newBest = true; store.set(best); }
  sfx(g.newBest ? 'win' : 'lose');
}

// ===================================================== Forklift Crossing
const COLS = 13, CW = W / COLS, ROWS = 10, CH = (H - 40) / ROWS, TOP = 40;
const DESKS = [1, 4, 6, 8, 11];
const FORK_QUIPS = ['Fender bender. Fill out the form.', 'Forklift vs forklift. Nobody wins.', 'Beep beep beep. Too late.', 'Pallet dropped. Everyone saw.', "That's a write-up.", 'Insurance would like a word.', 'The Roomba wins again.'];
const BELT_QUIPS = ['Drove off the conveyor. Bold.', 'The scrap pit claims another forklift.', 'Forklifts do not float.', 'That belt does not stop for anybody.'];
function forklift() {
  const g = { id: 'forklift', title: 'FORKLIFT CROSSING', howto: 'Drive the pallet to an open dock door. Ride the pallets over the conveyors.', score: 0, lives: 3, level: 1, ready: true, streak: 0, delivered: 0,
    tips: ['Grab coffee (slows traffic), a clock (+10 s) or a hard hat (one free bump).', 'Oil slicks slide you one more. Watch for the semi from level 3.'],
    controls: [[['↑', '↓', '←', '→'], 'drive'], [['Space'], 'start'], [['P'], 'pause'], [['Esc'], 'close']] };
  g.reset = () => { g.px = 6; g.py = ROWS - 1; g.fx = g.px * CW; g.rx = g.fx; g.ry = g.py * CH; g.top = ROWS - 1; g.time = 30; g.dead = 0; g.hop = 0; g.spin = 0; };
  g.clock = 0; g.puff = 0; g.items = []; g.spawnT = 4; g.slow = 0; g.hat = false; g.safe = 0; g.truck = null; g.truckT = 10;
  g.stats = () => ['Level ' + g.level + '  ·  ' + g.delivered + ' pallets delivered'];
  g.build = () => {
    const sp = 1 + .18 * (g.level - 1);
    g.lanes = [
      { row: 1, belt: true, dir: 1, v: 70 * sp, len: 3, gap: 5.5 }, { row: 2, belt: true, dir: -1, v: 95 * sp, len: 2, gap: 4 }, { row: 3, belt: true, dir: 1, v: 55 * sp, len: 4, gap: 6.5 },
      { row: 5, dir: -1, v: 110 * sp, len: 2, gap: 5, kind: 'fork' }, { row: 6, dir: 1, v: 70 * sp, len: 1, gap: 3.5, kind: 'jack' }, { row: 7, dir: -1, v: 140 * sp, len: 2, gap: 6, kind: 'cart' },
      { row: 8, dir: 1, v: 90 * sp, len: 3, gap: 7, kind: 'lift' }];
    if (g.level >= 2) g.lanes[4] = { row: 6, dir: 1, v: 190 * sp, len: 1, gap: 6, kind: 'roomba' };
    g.oil = []; if (g.level >= 2) for (let k = 0; k < Math.min(4, g.level); k++) g.oil.push({ row: 5 + Math.floor(Math.random() * 4), col: 1 + Math.floor(Math.random() * (COLS - 2)) });
    for (const L of g.lanes) { L.items = []; for (let x = rnd(0, L.gap) * CW; x < W + CW * 6; x += (L.len + rnd(L.gap * .6, L.gap * 1.3)) * CW) L.items.push(x); }
  };
  g.filled = []; g.build(); g.reset();
  g.key = k => {
    if (g.ready || g.over || g.dead > 0) return;
    const m = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[k]; if (!m) return;
    const step = () => { g.px = Math.max(0, Math.min(COLS - 1, Math.round(g.fx / CW) + m[0])); g.fx = g.px * CW; g.py = Math.max(0, Math.min(ROWS - 1, g.py + m[1])); };
    step(); sfx('tick');
    if (g.oil.some(o => o.row === g.py && o.col === g.px)) { step(); g.spin = .35; sfx('bounce'); float(g, g.px * CW + CW / 2, TOP + g.py * CH, 'SLIDE!', P.sk, 14); }   // an oil slick: slide one more
    if (g.py < g.top) { g.top = g.py; g.score += 10; }
    g.hop = .14;
  };
  const die = (q, fatal) => {
    if (g.safe > 0 && !fatal) return;
    if (g.hat && !fatal) { g.hat = false; g.safe = 1.2; g.shake = 5; sfx('hit'); say(g, 'Hard hat took that one. Lucky.', 1.4); return; }
    g.streak = 0; sfx('boom'); freeze(g, .1); g.lives--; g.dead = 1.1; say(g, q); g.shake = 9; const cx0 = g.rx + CW / 2, cy0 = TOP + g.ry + CH / 2; burst(g, cx0, cy0, '#8a5a2b', 18, 260, .9, 6, 500); burst(g, cx0, cy0, '#ffd23f', 12, 220, .7, 4, 500); if (g.lives <= 0) end(g, 'KEYS, PLEASE'); };
  g.update = dt => {
    if (g.ready || g.over) return;
    g.clock += dt; g.rx += (g.fx - g.rx) * Math.min(1, dt * 22); g.ry += (g.py * CH - g.ry) * Math.min(1, dt * 22); g.hop = Math.max(0, g.hop - dt);
    if ((g.puff -= dt) <= 0 && !(g.dead > 0)) { g.puff = .22; fxOf(g).push({ x: g.rx + CW / 2 + rnd(-4, 4), y: TOP + g.ry + CH / 2 + 20, vx: rnd(-10, 10), vy: rnd(20, 40), t: .7, life: .7, color: P.mut, size: rnd(4, 7), grav: 0 }); }
    const ldt = g.slow > 0 ? dt * .45 : dt; g.slow = Math.max(0, g.slow - dt); g.safe = Math.max(0, g.safe - dt); g.spin = Math.max(0, g.spin - dt);
    for (const L of g.lanes) { const span = W + CW * 12; L.items = L.items.map(x => { let n = x + L.dir * L.v * ldt; if (L.dir > 0 && n > W + CW * 2) n -= span; if (L.dir < 0 && n < -CW * (L.len + 2)) n += span; return n; }); }
    // the semi: a warning on one lane, then a long truck through it, from level 3
    if (g.level >= 3) { if (!g.truck && (g.truckT -= dt) <= 0) { const dir = Math.random() < .5 ? 1 : -1; g.truck = { row: 5 + Math.floor(Math.random() * 4), dir, x: dir > 0 ? -CW * 6 : W + CW, warn: 1.5 }; sfx('siren'); }
      if (g.truck) { if (g.truck.warn > 0) g.truck.warn -= dt; else { g.truck.x += g.truck.dir * 620 * ldt; if (g.truck.x > W + CW * 2 || g.truck.x < -CW * 8) { g.truck = null; g.truckT = rnd(7, 12); } } } }
    // power-ups on the walkway and the warehouse floor
    if ((g.spawnT -= dt) <= 0) { g.spawnT = rnd(6, 10); const used = g.items.map(i => i.col + ',' + i.row); const row = Math.random() < .6 ? 4 : 9, col = Math.floor(Math.random() * COLS); if (!used.includes(col + ',' + row)) g.items.push({ row, col, kind: pick(['coffee', 'clock', 'hat']), t: 7 }); }
    for (const it of g.items) it.t -= dt; g.items = g.items.filter(it => it.t > 0);
    if (g.dead > 0) { g.dead -= dt; if (g.dead <= 0 && !g.over) g.reset(); return; }
    const got = g.items.find(it => it.row === g.py && it.col === Math.round(g.fx / CW));
    if (got) { g.items = g.items.filter(it => it !== got); sfx('power'); const X = got.col * CW + CW / 2, Y = TOP + got.row * CH; burst(g, X, Y + CH / 2, P.gn, 12, 200, .6, 4);
      if (got.kind === 'coffee') { g.slow = 6; float(g, X, Y, 'COFFEE: TRAFFIC SLOWED', P.gn, 15); } else if (got.kind === 'clock') { g.time = Math.min(40, g.time + 10); float(g, X, Y, '+10 SECONDS', P.gn, 15); } else { g.hat = true; float(g, X, Y, 'HARD HAT', P.gn, 15); } }
    g.time -= dt; if (g.time <= 0) return die('The truck left without you.', true);
    const L = g.lanes.find(l => l.row === g.py), x0 = g.fx + 10, x1 = g.fx + CW - 10;
    if (L && L.belt) {
      const on = L.items.some(x => x1 > x && x0 < x + L.len * CW);
      if (!on) return die(pick(BELT_QUIPS), true);
      g.fx += L.dir * L.v * dt; if (g.fx < -CW / 2 || g.fx > W - CW / 2) return die('Rode the conveyor right out of the building.', true);
    } else if (L) { if (L.items.some(x => x1 > x + 6 && x0 < x + L.len * CW - 6)) return die(pick(FORK_QUIPS)); }
    if (g.truck && !(g.truck.warn > 0) && g.truck.row === g.py && x1 > g.truck.x + 6 && x0 < g.truck.x + CW * 5 - 6) return die(pick(['Flattened by the 2:15 freight.', 'The semi had right of way.', 'That driver did not even slow down.']));
    if (g.py === 0) {
      const col = Math.round(g.fx / CW);
      if (!DESKS.includes(col) || g.filled.includes(col)) return die(DESKS.includes(col) ? "That truck's already full." : "That's a wall, not a dock door.", true);
      g.streak++; g.delivered++; const quick = g.time > 20, pts = (50 + Math.ceil(g.time) * 2) * (quick ? 2 : 1) * Math.min(4, g.streak); g.filled.push(col); g.score += pts; sfx('cash'); freeze(g, .06);
      float(g, col * CW + CW / 2, TOP + CH + 10, '+' + pts + (quick ? '  SPEEDY x2' : '') + (g.streak > 1 ? '  STREAK x' + Math.min(4, g.streak) : ''), quick || g.streak > 1 ? P.gn : P.or, 16); for (const c of [P.or, P.gn, P.sk, P.li]) burst(g, col * CW + CW / 2, TOP + CH / 2, c, 10, 260, 1.1, 5, 300); say(g, pick(['Delivered. The truck driver nods.', 'Pallet on the truck.', 'Shipping thanks you.', 'Not a scratch on it. Mostly.']));
      if (g.filled.length === DESKS.length) { sfx('win'); g.level++; g.score += 200; g.filled = []; g.build(); say(g, 'Level ' + g.level + ': rush hour on the shop floor.', 2.6); }
      g.reset();
    }
  };
  g.draw = () => {
    const y = r => TOP + r * CH, t = g.clock;
    cx.fillStyle = P.card; cx.fillRect(0, TOP, W, H - TOP);
    // the shipping dock: dock doors with a light over each, green when it still wants a pallet
    cx.fillStyle = P.ln; cx.fillRect(0, y(0), W, CH);
    for (const c of DESKS) {
      const X = c * CW, full = g.filled.includes(c);
      cx.fillStyle = P.bg; cx.fillRect(X + 4, y(0) + 6, CW - 8, CH - 6);
      cx.strokeStyle = P.pn; cx.lineWidth = 2; for (let k = 1; k < 5; k++) { cx.beginPath(); cx.moveTo(X + 6, y(0) + 6 + k * 10); cx.lineTo(X + CW - 6, y(0) + 6 + k * 10); cx.stroke(); }
      cx.fillStyle = full ? P.rd : P.gn; cx.shadowColor = cx.fillStyle; cx.shadowBlur = 10; cx.beginPath(); cx.arc(X + CW / 2, y(0) + 4, 4, 0, 7); cx.fill(); cx.shadowBlur = 0;
      if (full) box(X + CW / 2, y(0) + CH / 2 + 6);
    }
    text('SHIPPING DOCK', 6, y(0) + 12, 11, P.mut, 'left');
    // the conveyors: a dark pit with rollers that turn the way the belt runs
    cx.fillStyle = P.bg; cx.fillRect(0, y(1), W, CH * 3);
    for (const L of g.lanes) if (L.belt) {
      const Y = y(L.row), off = (t * L.v * L.dir) % 24;
      cx.fillStyle = P.pn; cx.fillRect(0, Y + 8, W, CH - 16);
      cx.strokeStyle = P.ln; cx.lineWidth = 3; for (let x = off - 24; x < W + 24; x += 24) { cx.beginPath(); cx.moveTo(x, Y + 10); cx.lineTo(x, Y + CH - 10); cx.stroke(); }
      cx.fillStyle = P.mut; cx.globalAlpha = .35; for (let x = (off * 2) % 120 - 120; x < W; x += 120) { const d = L.dir; cx.beginPath(); cx.moveTo(x, Y + CH / 2 - 8); cx.lineTo(x + 10 * d, Y + CH / 2); cx.lineTo(x, Y + CH / 2 + 8); cx.fill(); } cx.globalAlpha = 1;
    }
    text('CONVEYORS: ride the pallets. The scrap pit is below.', W - 8, y(1) + 6, 11, P.mut, 'right');
    cx.fillStyle = P.pn; cx.fillRect(0, y(4), W, CH);
    cx.fillStyle = '#ffd23f'; cx.globalAlpha = .5; for (let x = 0; x < W; x += 40) { cx.beginPath(); cx.moveTo(x, y(4)); cx.lineTo(x + 20, y(4)); cx.lineTo(x + 8, y(4) + 6); cx.lineTo(x - 12, y(4) + 6); cx.fill(); cx.beginPath(); cx.moveTo(x, y(5) - 6); cx.lineTo(x + 20, y(5) - 6); cx.lineTo(x + 8, y(5)); cx.lineTo(x - 12, y(5)); cx.fill(); } cx.globalAlpha = 1;
    text('SAFE WALKWAY', W / 2, y(4) + CH / 2, 14, P.mut);
    for (let r = 5; r <= 8; r++) { cx.strokeStyle = '#ffd23f'; cx.globalAlpha = .25; cx.setLineDash([18, 14]); cx.lineWidth = 3; cx.beginPath(); cx.moveTo(0, y(r) + CH); cx.lineTo(W, y(r) + CH); cx.stroke(); cx.setLineDash([]); cx.globalAlpha = 1; }
    cx.fillStyle = P.pn; cx.fillRect(0, y(9), W, CH); text('WAREHOUSE', 6, y(9) + 12, 11, P.mut, 'left');
    for (let k = 0; k < 6; k++) { cx.fillStyle = P.ln; cx.fillRect(60 + k * 130, y(9) + 30, 60, 20); }
    for (const o of g.oil) { const X = o.col * CW + CW / 2, Y = y(o.row) + CH / 2; cx.fillStyle = '#111318'; cx.globalAlpha = .85; cx.beginPath(); cx.ellipse(X, Y, CW * .42, CH * .32, 0, 0, 7); cx.fill(); cx.globalAlpha = .35; const sh = cx.createLinearGradient(X - 20, Y - 10, X + 20, Y + 10); sh.addColorStop(0, P.li); sh.addColorStop(.5, P.sk); sh.addColorStop(1, P.gn); cx.fillStyle = sh; cx.beginPath(); cx.ellipse(X - 4, Y - 3, CW * .22, CH * .12, .3 + Math.sin(t) * .1, 0, 7); cx.fill(); cx.globalAlpha = 1; }
    for (const it of g.items) { const X = it.col * CW + CW / 2, Y = y(it.row) + CH / 2 + Math.sin(t * 4 + it.col) * 3, blink = it.t < 2 && Math.floor(t * 8) % 2; if (blink) continue;
      cx.fillStyle = P.gn; cx.globalAlpha = .18; cx.beginPath(); cx.arc(X, Y, 22, 0, 7); cx.fill(); cx.globalAlpha = 1;
      if (it.kind === 'coffee') { cx.fillStyle = P.ink; cx.fillRect(X - 9, Y - 8, 18, 18); cx.strokeStyle = P.ink; cx.lineWidth = 3; cx.beginPath(); cx.arc(X + 10, Y, 5, -1.4, 1.4); cx.stroke(); cx.fillStyle = '#6b3e1e'; cx.fillRect(X - 7, Y - 6, 14, 4); }
      else if (it.kind === 'clock') { cx.fillStyle = P.ink; cx.beginPath(); cx.arc(X, Y, 12, 0, 7); cx.fill(); cx.strokeStyle = P.bg; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(X, Y); cx.lineTo(X, Y - 8); cx.moveTo(X, Y); cx.lineTo(X + 6, Y); cx.stroke(); }
      else { cx.fillStyle = '#ffd23f'; cx.beginPath(); cx.arc(X, Y + 4, 13, Math.PI, 0); cx.fill(); cx.fillRect(X - 17, Y + 3, 34, 4); } }
    for (const L of g.lanes) for (const x of L.items) L.belt ? pallet(x, y(L.row), L.len) : vehicle(L.kind, x, y(L.row), L.len, L.dir, t);
    if (g.truck) { const Y = y(g.truck.row);
      if (g.truck.warn > 0) { if (Math.floor(t * 8) % 2) { cx.fillStyle = P.rd; cx.globalAlpha = .25; cx.fillRect(0, Y, W, CH); cx.globalAlpha = 1; text(g.truck.dir > 0 ? 'TRUCK!  ▶▶' : '◀◀  TRUCK!', g.truck.dir > 0 ? 70 : W - 70, Y + CH / 2, 18, P.rd, 'center', 900); } }
      else { const X = g.truck.x, w = CW * 5; cx.save(); cx.translate(X + (g.truck.dir < 0 ? w : 0), Y); cx.scale(g.truck.dir < 0 ? -1 : 1, 1);
        cx.fillStyle = 'rgba(0,0,0,.35)'; cx.fillRect(6, 14, w, CH - 14); cx.fillStyle = P.ink; cx.fillRect(0, 6, w * .74, CH - 14); cx.fillStyle = P.mut; cx.fillRect(4, 10, w * .74 - 8, 4);
        text('GERARDEN FREIGHT', w * .37, CH / 2, 13, P.bg, 'center', 900);
        cx.fillStyle = P.rd; cx.fillRect(w * .76, 10, w * .22, CH - 20); cx.fillStyle = P.sk; cx.fillRect(w * .86, 14, w * .1, 12);
        cx.fillStyle = '#1e1e1e'; for (const wx of [20, 60, w * .66, w * .84, w * .94]) { cx.beginPath(); cx.arc(wx, CH - 6, 7, 0, 7); cx.fill(); } cx.restore(); } }
    if (g.slow > 0) { cx.fillStyle = P.sk; cx.globalAlpha = .07; cx.fillRect(0, y(1), W, CH * 8); cx.globalAlpha = 1; text('SLOW TRAFFIC ' + Math.ceil(g.slow), 12, y(4) + CH / 2, 13, P.gn, 'left', 800); }
    drawFx(g);
    if (!(g.dead > 0) && !(g.safe > 0 && Math.floor(t * 12) % 2)) lift(g.rx + CW / 2, TOP + g.ry + CH / 2, t);
    hud(g);
    cx.fillStyle = P.ln; cx.fillRect(W - 230, 10, 120, 14); cx.fillStyle = g.time > 10 ? P.or : P.rd; cx.fillRect(W - 230, 10, 120 * Math.max(0, g.time) / 30, 14); text('SHIFT', W - 236, 17, 12, P.mut, 'right');
    vignette(); drawMsg(g);
  };
  function lift(x, y, t) {
    const s2 = 1 + Math.sin((.14 - g.hop) / .14 * Math.PI) * (g.hop > 0 ? .12 : 0);
    cx.save(); cx.translate(x, y); cx.scale(s2, s2); if (g.spin > 0) cx.rotate((.35 - g.spin) / .35 * Math.PI * 2);
    cx.fillStyle = 'rgba(0,0,0,.35)'; cx.beginPath(); cx.ellipse(2, 8, 22, 18, 0, 0, 7); cx.fill();               // shadow
    cx.fillStyle = '#9aa0aa'; cx.fillRect(-10, -27, 4, 18); cx.fillRect(6, -27, 4, 18);                       // forks
    box(0, -22);
    cx.fillStyle = '#e6b800'; cx.fillRect(-14, -10, 28, 31); cx.fillStyle = '#ffd23f'; cx.fillRect(-14, -10, 28, 6);   // body, lit on top
    cx.fillStyle = '#3a3a3a'; cx.fillRect(-10, 8, 20, 12);                                                      // counterweight
    cx.fillStyle = P.bg; cx.fillRect(-9, -4, 18, 11); cx.strokeStyle = '#ffd23f'; cx.lineWidth = 2; cx.strokeRect(-9, -4, 18, 11);   // cab and its roof guard
    cx.fillStyle = '#1e1e1e'; for (const [wx, wy] of [[-18, -7], [14, -7], [-18, 9], [14, 9]]) cx.fillRect(wx, wy, 4, 10);
    if (g.hat) { cx.fillStyle = '#ffd23f'; cx.beginPath(); cx.arc(0, -2, 9, Math.PI, 0); cx.fill(); }
    const on = Math.floor(t * 4) % 2; cx.fillStyle = on ? '#ff8a00' : '#7a3d00'; if (on) { cx.shadowColor = '#ff8a00'; cx.shadowBlur = 14; } cx.beginPath(); cx.arc(0, 2, 3.5, 0, 7); cx.fill(); cx.shadowBlur = 0;   // the beacon
    cx.restore();
  }
  function box(x, y) { cx.fillStyle = '#8a5a2b'; cx.fillRect(x - 12, y - 8, 24, 16); cx.strokeStyle = '#5e3c1a'; cx.lineWidth = 2; cx.strokeRect(x - 12, y - 8, 24, 16); cx.beginPath(); cx.moveTo(x - 12, y); cx.lineTo(x + 12, y); cx.stroke(); }
  function mug(x, y, s) {
    cx.save(); cx.translate(x, y); cx.scale(s, s);
    cx.fillStyle = P.ink; cx.fillRect(-12, -10, 22, 24); cx.strokeStyle = P.ink; cx.lineWidth = 4; cx.beginPath(); cx.arc(12, 2, 6, -Math.PI / 2, Math.PI / 2); cx.stroke();
    cx.fillStyle = '#6b3f1f'; cx.fillRect(-10, -8, 18, 5);
    cx.strokeStyle = P.mut; cx.lineWidth = 2; for (const dx of [-6, 0, 6]) { cx.beginPath(); cx.moveTo(dx - 2, -14); cx.quadraticCurveTo(dx + 3, -19, dx - 1, -24); cx.stroke(); }
    cx.restore();
  }
  function pallet(x, y, len) {
    const w = len * CW - 6;
    cx.fillStyle = 'rgba(0,0,0,.35)'; cx.fillRect(x + 7, y + 14, w, CH - 20);
    cx.fillStyle = '#8a5a2b'; cx.fillRect(x + 3, y + 10, w, CH - 20); cx.fillStyle = '#a86f38'; cx.fillRect(x + 3, y + 10, w, 4);
    cx.fillStyle = '#5e3c1a'; for (let i = 0; i < len * 3; i++) cx.fillRect(x + 8 + i * (w - 10) / (len * 3), y + 13, 4, CH - 24);
  }
  function vehicle(kind, x, y, len, dir, t) {
    if (kind === 'roomba') {
      const X = x + CW / 2, Y = y + CH / 2;
      cx.fillStyle = 'rgba(0,0,0,.35)'; cx.beginPath(); cx.arc(X + 3, Y + 4, 16, 0, 7); cx.fill();
      cx.fillStyle = '#4a4f59'; cx.beginPath(); cx.arc(X, Y, 16, 0, 7); cx.fill(); cx.strokeStyle = '#8a909c'; cx.lineWidth = 2; cx.beginPath(); cx.arc(X, Y, 11, 0, 7); cx.stroke();
      const on = Math.floor(t * 3) % 2; cx.fillStyle = on ? P.gn : '#225533'; cx.beginPath(); cx.arc(X + (dir > 0 ? 8 : -8), Y, 3, 0, 7); cx.fill();
      cx.strokeStyle = P.mut; cx.lineWidth = 1.5; const a = t * 12; for (const sgn of [-1, 1]) { cx.beginPath(); cx.moveTo(X + sgn * 14, Y + 10); cx.lineTo(X + sgn * 14 + Math.cos(a) * 6, Y + 10 + Math.sin(a) * 6); cx.stroke(); }
      return;
    }
    const w = len * CW - 8, c = kind === 'fork' ? P.or : kind === 'cart' ? P.sk : kind === 'lift' ? P.li : P.gn, h = CH - 26;
    cx.fillStyle = 'rgba(0,0,0,.35)'; cx.fillRect(x + 8, y + 22, w * .8, h);
    cx.save(); cx.translate(x + 4 + (dir < 0 ? w : 0), y + 8); cx.scale(dir < 0 ? -1 : 1, 1);
    // headlights reaching ahead
    const beam = cx.createLinearGradient(w * .75, 0, w * .75 + 70, 0); beam.addColorStop(0, 'rgba(255,240,170,.35)'); beam.addColorStop(1, 'rgba(255,240,170,0)');
    cx.fillStyle = beam; cx.beginPath(); cx.moveTo(w * .75, 14); cx.lineTo(w * .75 + 70, 4); cx.lineTo(w * .75 + 70, h + 16); cx.lineTo(w * .75, h + 6); cx.fill();
    cx.fillStyle = c; cx.fillRect(0, 10, w * .75, h); cx.fillStyle = 'rgba(255,255,255,.18)'; cx.fillRect(0, 10, w * .75, 4);
    cx.fillStyle = '#fff7c2'; cx.fillRect(w * .75 - 3, 12, 3, 4); cx.fillRect(w * .75 - 3, h + 4, 3, 4);
    cx.fillStyle = '#1e1e1e'; for (const wx of [10, w * .6]) { cx.beginPath(); cx.arc(wx, h + 12, 7, 0, 7); cx.fill(); cx.strokeStyle = P.mut; cx.lineWidth = 1.5; const a = x / 7; cx.beginPath(); cx.moveTo(wx, h + 12); cx.lineTo(wx + Math.cos(a) * 6, h + 12 + Math.sin(a) * 6); cx.stroke(); }
    if (kind === 'fork') { cx.fillStyle = '#9aa0aa'; cx.fillRect(w * .75, 0, 5, h + 10); cx.fillRect(w * .75, h + 2, w * .25, 4); const on = Math.floor(t * 4 + x) % 2; cx.fillStyle = on ? '#ff8a00' : '#7a3d00'; cx.fillRect(w * .3, 4, 8, 6); }
    if (kind === 'lift') { cx.strokeStyle = '#d9d9e0'; cx.lineWidth = 2; cx.beginPath(); for (let i = 0; i < 3; i++) { cx.moveTo(4, 8 - i * 4); cx.lineTo(w * .7, 2 - i * 4); } cx.stroke(); }
    cx.restore();
    if (kind === 'cart') text('GOLF CART', x + w * .4 + 4, y + CH / 2 + 2, 10, P.bg);
    if (kind === 'jack') text('JACK', x + w * .4 + 4, y + CH / 2 + 2, 9, P.bg);
  }
  return g;
}

// ===================================================== Flappy Gusset
const GUSSET_QUIPS = ['Not to spec.', 'Gusset has left the building.', 'That beam was load-bearing. So was Gusset.', 'Somebody weld that back together.', 'Rejected at QC.', 'Pigeon down. Repeat: pigeon down.'];
function gusset() {
  const g = { id: 'gusset', title: 'FLAPPY GUSSET', howto: 'Space, Up or click to flap between the I-beams', score: 0, ready: true, beamsPassed: 0, boltsGot: 0, close: 0,
    tips: ['Grab bolts between the beams (+2). Scrape a beam without touching it for a Close one (+1).', 'Medals at 10, 25, 50 and 100. From 15 the beams start to move. Night falls as you go.'],
    controls: [[['Space', '↑', 'click'], 'flap'], [['P'], 'pause'], [['Esc'], 'close']] };
  g.y = H / 2; g.vy = 0; g.beams = []; g.t = 1; g.flap = 0; g.ground = 0;
  g.onStart = () => { g.vy = -430; g.flap = .18; sfx('flap'); };
  const medal = n => n >= 100 ? 'PLATINUM' : n >= 50 ? 'GOLD' : n >= 25 ? 'SILVER' : n >= 10 ? 'BRONZE' : '';
  g.stats = () => [medal(g.score) ? medal(g.score) + ' MEDAL' : 'No medal yet: 10 for bronze', g.beamsPassed + ' beams  ·  ' + g.boltsGot + ' bolts  ·  ' + g.close + ' close ones'];
  g.key = k => { if (g.ready || g.over) return; if (k === 'up' || k === 'action') { g.vy = -430; g.flap = .18; sfx('flap'); } };
  g.update = dt => {
    if (g.ready || g.over) return;
    const speed = 190 + g.score * 3; g.ground = (g.ground + speed * dt) % 40;
    g.t -= dt; if (g.t <= 0) { const gap = Math.max(130, 175 - g.score * 1.5); const gy = rnd(110, H - 110 - gap), mv = g.score >= 15 && Math.random() < Math.min(.7, (g.score - 10) / 40) ? rnd(30, 60) : 0; g.beams.push({ x: W + 40, gy, gy0: gy, mv, ph: rnd(0, 6), gap, scored: false, bolt: Math.random() < .45 }); g.t = 1.55; }
    g.vy += 1450 * dt; g.y += g.vy * dt; g.flap = Math.max(0, g.flap - dt); g.far = (g.far || 0) + speed * dt;
    if (g.flap > .15) burst(g, 188, g.y + 6, P.or, 2, 90, .35, 3, 200);
    for (const b of g.beams) {
      b.x -= speed * dt; if (b.mv) b.gy = Math.max(50, Math.min(H - 60 - b.gap, b.gy0 + Math.sin(now() * 1.8 + b.ph) * b.mv));
      if (b.bolt && Math.abs(b.x + 35 - 200) < 22 && Math.abs(b.gy + b.gap / 2 - g.y) < 26) { b.bolt = false; g.score += 2; g.boltsGot++; sfx('coin'); float(g, 200, g.y - 20, '+2', P.or, 16); burst(g, 200, g.y, P.or, 8, 160, .4, 3); }
      if (!b.scored && b.x + 70 < 200) { b.scored = true; g.score++; g.beamsPassed++; sfx('blip');
        const room = Math.min(g.y - 14 - b.gy, b.gy + b.gap - g.y - 14); if (room < 9) { g.score++; g.close++; float(g, 230, g.y - 26, 'CLOSE ONE +1', P.gn, 15); }
        const m = medal(g.score); if (m && m !== g.medal) { g.medal = m; sfx('power'); say(g, m + ' MEDAL', 1.6); }
        else if (g.score % 10 === 0) say(g, pick(['QC passed.', 'Certified pigeon.', 'Ten for ten. Nice welds.']), 1.4); }
    }
    g.beams = g.beams.filter(b => b.x > -100);
    const hit = g.y > H - 40 - 14 || g.y < 40 || g.beams.some(b => 200 + 16 > b.x && 200 - 16 < b.x + 70 && (g.y - 14 < b.gy || g.y + 14 > b.gy + b.gap));
    if (hit) { sfx('boom'); freeze(g, .15); say(g, pick(GUSSET_QUIPS), 3); g.shake = 10; burst(g, 200, g.y, P.mut, 22, 300, 1, 5, 700); burst(g, 200, g.y, P.or, 14, 260, .6, 3, 300); end(g, 'GUSSET CRASHED'); }
  };
  g.draw = () => {
    const sky = cx.createLinearGradient(0, 34, 0, H); sky.addColorStop(0, P.bg); sky.addColorStop(1, P.card); cx.fillStyle = sky; cx.fillRect(0, 34, W, H - 34);
    // far away: the shop's skyline of stacks and roofs; nearer: roof trusses. Each moves slower the further it is.
    const far = g.far || 0;
    cx.fillStyle = P.pn; for (let i = -1; i < 7; i++) { const x = i * 150 - (far * .15) % 150; cx.fillRect(x, H - 190, 110, 150); cx.fillRect(x + 20, H - 260, 18, 80); cx.fillRect(x + 70, H - 230, 14, 50); }
    cx.strokeStyle = P.ln; cx.lineWidth = 3; for (let i = -1; i < 10; i++) { const x = i * 100 - (far * .4) % 100; cx.beginPath(); cx.moveTo(x, 34); cx.lineTo(x + 50, 74); cx.lineTo(x + 100, 34); cx.moveTo(x + 50, 34); cx.lineTo(x + 50, 74); cx.stroke(); }
    const night = Math.min(1, g.score / 60);
    if (night > 0) { cx.fillStyle = '#000014'; cx.globalAlpha = night * .45; cx.fillRect(0, 34, W, H - 34); cx.globalAlpha = night;
      for (let k = 0; k < 40; k++) { cx.fillStyle = P.ink; cx.fillRect((k * 173 - far * .05) % W < 0 ? (k * 173 - far * .05) % W + W : (k * 173 - far * .05) % W, 44 + (k * 61) % 200, 2, 2); }
      cx.fillStyle = '#ffd27a'; for (let i = -1; i < 7; i++) { const x = i * 150 - (far * .15) % 150; for (let k = 0; k < 6; k++) if ((i * 7 + k * 3) % 4) cx.fillRect(x + 10 + (k % 3) * 32, H - 175 + Math.floor(k / 3) * 40, 14, 10); } cx.globalAlpha = 1; }
    for (const b of g.beams) { beam(b.x, 34, b.gy - 34, true); beam(b.x, b.gy + b.gap, H - 40 - b.gy - b.gap, false);
      if (b.mv) { cx.fillStyle = P.sk; cx.globalAlpha = .6; text('↕', b.x + 35, b.gy - 22, 16, P.sk); cx.globalAlpha = 1; }
      if (b.bolt) { const X = b.x + 35, Y = b.gy + b.gap / 2, sx = Math.abs(Math.cos(now() * 4 + b.ph)); cx.save(); cx.translate(X, Y); cx.scale(Math.max(.2, sx), 1); cx.fillStyle = P.or; cx.shadowColor = P.or; cx.shadowBlur = 10; cx.beginPath(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; cx.lineTo(Math.cos(a) * 9, Math.sin(a) * 9); } cx.fill(); cx.shadowBlur = 0; cx.fillStyle = P.bg; cx.beginPath(); cx.arc(0, 0, 3.5, 0, 7); cx.fill(); cx.restore(); } }
    cx.fillStyle = P.pn; cx.fillRect(0, H - 40, W, 40); cx.fillStyle = '#ffd23f'; cx.globalAlpha = .55;
    for (let x = -g.ground; x < W + 40; x += 40) { cx.beginPath(); cx.moveTo(x, H); cx.lineTo(x + 20, H - 40); cx.lineTo(x + 34, H - 40); cx.lineTo(x + 14, H); cx.fill(); } cx.globalAlpha = 1;
    drawFx(g);
    // Gusset: a triangle of plate with two bolt holes, a flapping wing and an unimpressed eye; a shadow under him
    cx.fillStyle = 'rgba(0,0,0,.3)'; const sh = Math.max(.3, 1 - (H - 40 - g.y) / 500); cx.beginPath(); cx.ellipse(200, H - 38, 20 * sh, 5 * sh, 0, 0, 7); cx.fill();
    const wing = g.flap > 0 ? -18 + (0.18 - g.flap) * 120 : 10 + Math.sin(now() * 18) * 3;
    cx.save(); cx.translate(200, g.y); cx.rotate(Math.max(-.5, Math.min(1.1, g.vy / 600)));
    const plate = cx.createLinearGradient(-18, -14, 18, 14); plate.addColorStop(0, P.ink); plate.addColorStop(1, P.mut);
    cx.fillStyle = plate; cx.beginPath(); cx.moveTo(-18, 14); cx.lineTo(18, 14); cx.lineTo(-18, -14); cx.closePath(); cx.fill();
    cx.strokeStyle = P.bg; cx.lineWidth = 1.5; cx.stroke();
    cx.fillStyle = P.card; for (const [hx, hy] of [[-10, 7], [2, 7]]) { cx.beginPath(); cx.arc(hx, hy, 3, 0, 7); cx.fill(); }
    cx.fillStyle = P.sk; cx.beginPath(); cx.moveTo(-6, 2); cx.lineTo(8, Math.min(10, wing)); cx.lineTo(14, 2); cx.closePath(); cx.fill();
    cx.fillStyle = P.or; cx.beginPath(); cx.moveTo(18, 6); cx.lineTo(27, 9); cx.lineTo(18, 12); cx.fill();
    cx.fillStyle = P.bg; cx.fillRect(9, 4, 5, 2); cx.restore();
    vignette(); hud(g); if (g.medal) text(g.medal, W - 16, 18, 15, g.medal === 'GOLD' ? '#ffd23f' : g.medal === 'SILVER' ? '#d6dbe4' : g.medal === 'BRONZE' ? '#cd8a4f' : P.sk, 'right', 900); drawMsg(g);
  };
  function beam(x, y, h, top) {
    if (h <= 0) return;
    cx.fillStyle = 'rgba(0,0,0,.3)'; cx.fillRect(x + 8, y, 70, h);
    const steel = cx.createLinearGradient(x, 0, x + 70, 0); steel.addColorStop(0, P.sk); steel.addColorStop(.5, P.ink); steel.addColorStop(1, P.sk);
    cx.fillStyle = steel; cx.fillRect(x, y, 70, h);
    cx.fillStyle = P.card; cx.fillRect(x + 10, y + 8, 50, Math.max(0, h - 16));
    cx.fillStyle = steel; cx.fillRect(x + 31, y, 8, h);
    // the flange plate at the open end, with rivets
    const fy = top ? y + h - 12 : y; cx.fillStyle = P.sk; cx.fillRect(x - 6, fy, 82, 12);
    cx.fillStyle = P.bg; for (let k = 0; k < 5; k++) { cx.beginPath(); cx.arc(x + 2 + k * 16.5, fy + 6, 2, 0, 7); cx.fill(); }
  }
  return g;
}

// ===================================================== Inbox Asteroids
const MAIL_BIG = ['Quick question?', 'Reply-all', 'Per my last email', 'Circle back', 'URGENT!!!', 'Meeting moved', 'Synergy sync', 'Just checking in', 'New policy (PDF)'];
const MAIL_MID = ['FYI', 'Re: Re:', 'Fwd:', 'cc: all', '1 more thing'];
const MAIL_SMALL = ['?', '!', 're', 'fwd', 'cc'];
const SHIP_QUIPS = ["You've been added to a meeting.", 'Out of office.', 'Marked as spam.', 'Inbox zero is a myth.', 'Your calendar is now full.'];
function asteroids() {
  const g = { id: 'inbox', title: 'INBOX ASTEROIDS', howto: 'Left/Right to turn, Up to thrust, Space to reply (fire)', score: 0, lives: 3, wave: 0, ready: true, mult: 1, combo: 0, hits: 0, bestMult: 1,
    tips: ['Down jumps to hyperspace. Quick hits build a multiplier, up to x5.', 'Grab Spam Filter (spread), Out of Office (shield) and Unsubscribe (bomb). Shoot the meeting invite.'],
    controls: [[['←', '→'], 'turn'], [['↑'], 'thrust'], [['↓'], 'hyperspace'], [['Space'], 'reply (fire)'], [['P'], 'pause'], [['Esc'], 'close']] };
  g.ups = []; g.ufo = null; g.ufoT = 14; g.enemy = []; g.spread = 0; g.shield = 0; g.hyper = 0;
  g.stats = () => ['Wave ' + g.wave + '  ·  ' + g.hits + ' emails answered', 'Best multiplier x' + g.bestMult];
  const ship = () => ({ x: W / 2, y: H / 2 + 20, vx: 0, vy: 0, a: -Math.PI / 2, safe: 2 });
  g.s = ship(); g.shots = []; g.rocks = []; g.cool = 0; g.boom = [];
  g.stars = Array.from({ length: 90 }, () => ({ x: rnd(0, W), y: rnd(34, H), z: rnd(.2, 1) }));
  const rock = (x, y, size, label) => { const sp = rnd(40, 90) * (4 - size) * .6 + 20 * g.wave; const a = rnd(0, Math.PI * 2);
    return { x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, size, rot: rnd(-.3, .3), spin: rnd(-.8, .8), r: [0, 16, 30, 52][size], label: label || pick([0, MAIL_SMALL, MAIL_MID, MAIL_BIG][size]) }; };
  g.next = () => { g.wave++; g.card = { t: 2, s: 'WAVE ' + g.wave }; for (let i = 0; i < 3 + g.wave; i++) { const edge = Math.random() < .5; g.rocks.push(rock(edge ? rnd(0, W) : pick([0, W]), edge ? pick([40, H]) : rnd(40, H), 3)); } };
  g.next();
  g.key = (k, down) => {
    if (g.ready || g.over || !g.s || !down) return; const s = g.s;
    if (k === 'down' && g.hyper <= 0) { burst(g, s.x, s.y, P.sk, 14, 200, .5, 3); s.x = rnd(40, W - 40); s.y = rnd(80, H - 40); s.vx = s.vy = 0; s.safe = .6; g.hyper = 1.2; sfx('power'); burst(g, s.x, s.y, P.sk, 14, 200, .5, 3); return; }
    if (k === 'action' && g.cool <= 0 && g.shots.length < (g.spread > 0 ? 15 : 6)) {
      for (const da of g.spread > 0 ? [-.22, 0, .22] : [0]) { const a = s.a + da; g.shots.push({ x: s.x + Math.cos(a) * 18, y: s.y + Math.sin(a) * 18, vx: s.vx + Math.cos(a) * 540, vy: s.vy + Math.sin(a) * 540, life: .9 }); }
      g.cool = .17; sfx('laser');
    }
  };
  const UPS = { spread: ['SPAM FILTER', 'spread shot'], shield: ['OUT OF OFFICE', 'shield'], bomb: ['UNSUBSCRIBE', 'bomb'] };
  const score = (pts, x, y) => { g.combo = 1.2; g.mult = Math.min(5, g.mult + .25); g.bestMult = Math.max(g.bestMult, Math.floor(g.mult)); const p = pts * Math.floor(g.mult); g.score += p; g.hits++; float(g, x, y, '+' + p, Math.floor(g.mult) > 1 ? P.gn : P.ink, 14 + Math.floor(g.mult) * 2); };
  const blowUp = (r, born) => {
    r.dead = true; score([0, 100, 50, 20][r.size], r.x, r.y); g.boom.push({ x: r.x, y: r.y, t: .4, r: r.r }); burst(g, r.x, r.y, P.ink, 6 + r.size * 4, 220, .7, 5, 0); burst(g, r.x, r.y, r.label === 'URGENT!!!' || r.label === 'Reply-all' ? P.rd : P.sk, 8, 260, .5, 3); g.shake = Math.max(g.shake || 0, r.size * 1.5); sfx(r.size > 1 ? 'boom' : 'thud');
    if (r.size > 1) for (let i = 0; i < (r.label === 'Reply-all' ? 3 : 2); i++) born.push(rock(r.x, r.y, r.size - 1));
    if (Math.random() < .09) g.ups.push({ x: r.x, y: r.y, vx: rnd(-30, 30), vy: rnd(-30, 30), kind: pick(Object.keys(UPS)), t: 9 });
    if (r.label === 'Reply-all') say(g, 'Reply-all multiplies. Of course it does.', 1.8);
  };
  const wrap = o => { o.x = (o.x + W) % W; o.y = 34 + ((o.y - 34 + (H - 34)) % (H - 34)); };
  g.update = dt => {
    if (g.ready || g.over) return;
    g.cool -= dt; g.hyper -= dt; g.spread = Math.max(0, g.spread - dt); g.shield = Math.max(0, g.shield - dt); const s = g.s;
    if (g.card) { g.card.t -= dt; if (g.card.t <= 0) g.card = null; }
    if ((g.combo -= dt) <= 0) g.mult = Math.max(1, g.mult - dt * 2);
    if (s) {
      if (keys.left) s.a -= 4 * dt; if (keys.right) s.a += 4 * dt;
      if (keys.up) { s.vx += Math.cos(s.a) * 300 * dt; s.vy += Math.sin(s.a) * 300 * dt; const b = s.a + Math.PI + rnd(-.3, .3); fxOf(g).push({ x: s.x - Math.cos(s.a) * 12, y: s.y - Math.sin(s.a) * 12, vx: s.vx + Math.cos(b) * 160, vy: s.vy + Math.sin(b) * 160, t: .35, life: .35, color: Math.random() < .5 ? P.or : '#ffd23f', size: rnd(2, 4), grav: 0 }); }
      const v = Math.hypot(s.vx, s.vy); if (v > 380) { s.vx *= 380 / v; s.vy *= 380 / v; }
      s.vx *= Math.pow(.6, dt); s.vy *= Math.pow(.6, dt); s.x += s.vx * dt; s.y += s.vy * dt; wrap(s); s.safe -= dt;
      if (keys.action) g.key('action', true);
    } else if ((g.respawn -= dt) <= 0 && g.lives > 0) g.s = ship();
    for (const o of g.shots) { o.x += o.vx * dt; o.y += o.vy * dt; o.life -= dt; wrap(o); }
    for (const r of g.rocks) { r.x += r.vx * dt; r.y += r.vy * dt; r.rot += r.spin * dt; wrap(r); }
    for (const st of g.stars) { st.x -= (s ? s.vx : 0) * st.z * .08 * dt; st.y -= (s ? s.vy : 0) * st.z * .08 * dt; st.x = (st.x + W) % W; st.y = 34 + ((st.y - 34 + (H - 34)) % (H - 34)); }
    for (const b of g.boom) b.t -= dt; g.boom = g.boom.filter(b => b.t > 0);
    const born = [];
    for (const r of g.rocks) for (const o of g.shots) if (o.life > 0 && !r.dead && Math.hypot(o.x - r.x, o.y - r.y) < r.r) { o.life = 0; blowUp(r, born); }
    // the meeting invite: a saucer from wave 2 that crosses and fires at you
    if (g.wave >= 2 && !g.ufo && (g.ufoT -= dt) <= 0) { const d = Math.random() < .5 ? 1 : -1; g.ufo = { x: d > 0 ? -40 : W + 40, y: rnd(90, H - 90), d, fire: 1.2, hp: 2 }; sfx('siren'); say(g, pick(['You have been invited to a meeting.', 'Meeting invite incoming. No agenda.']), 1.6); }
    if (g.ufo) { const u = g.ufo; u.x += u.d * 120 * dt; u.y += Math.sin(now() * 2.4) * 60 * dt;
      if ((u.fire -= dt) <= 0 && s) { u.fire = 1.5; const a = Math.atan2(s.y - u.y, s.x - u.x) + rnd(-.25, .25); g.enemy.push({ x: u.x, y: u.y, vx: Math.cos(a) * 220, vy: Math.sin(a) * 220, life: 2.4 }); sfx('blip'); }
      for (const o of g.shots) if (o.life > 0 && Math.hypot(o.x - u.x, o.y - u.y) < 28) { o.life = 0; if (--u.hp <= 0) { score(300, u.x, u.y); burst(g, u.x, u.y, P.li, 30, 300, .9, 4); sfx('boom'); g.shake = 8; say(g, 'Meeting declined.', 1.4); g.ufo = null; g.ufoT = rnd(12, 18); break; } sfx('bounce'); }
      if (g.ufo && (u.x < -60 || u.x > W + 60)) { g.ufo = null; g.ufoT = rnd(12, 18); } }
    for (const e of g.enemy) { e.x += e.vx * dt; e.y += e.vy * dt; e.life -= dt; wrap(e); } g.enemy = g.enemy.filter(e => e.life > 0);
    for (const u of g.ups) { u.x += u.vx * dt; u.y += u.vy * dt; u.t -= dt; wrap(u);
      if (s && Math.hypot(u.x - s.x, u.y - s.y) < 26) { u.t = 0; sfx('power'); float(g, u.x, u.y - 16, UPS[u.kind][0], P.gn, 16);
        if (u.kind === 'spread') g.spread = 9; else if (u.kind === 'shield') g.shield = 10;
        else { g.shake = 12; freeze(g, .1); burst(g, s.x, s.y, P.gn, 40, 500, .8, 4); for (const r of g.rocks) if (!r.dead && (r.size === 1 || Math.hypot(r.x - s.x, r.y - s.y) < 260)) blowUp(r, born); say(g, 'Unsubscribed from everything.', 1.6); } } }
    g.ups = g.ups.filter(u => u.t > 0);
    g.rocks = g.rocks.filter(r => !r.dead).concat(born); g.shots = g.shots.filter(o => o.life > 0);
    const shot = s && g.enemy.find(e => Math.hypot(e.x - s.x, e.y - s.y) < 14), bump = s && g.rocks.find(r => Math.hypot(r.x - s.x, r.y - s.y) < r.r + 10);
    if (s && s.safe <= 0 && (shot || bump) && g.shield > 0) { g.shield = 0; s.safe = 1; sfx('hit'); g.shake = 6; if (shot) shot.life = 0; say(g, 'Out of office took that one.', 1.2); }
    else if (s && s.safe <= 0 && (shot || bump)) {
      sfx('hit'); freeze(g, .12); g.mult = 1; g.boom.push({ x: s.x, y: s.y, t: .8, r: 40 }); burst(g, s.x, s.y, P.or, 30, 320, 1, 4); burst(g, s.x, s.y, P.ink, 16, 200, 1.2, 3); g.shake = 12; g.s = null; g.respawn = 1.6; g.lives--; say(g, pick(SHIP_QUIPS));
      if (g.lives <= 0) end(g, 'BURIED IN EMAIL');
    }
    if (!g.rocks.length) { g.score += 500; sfx('win'); float(g, W / 2, H / 2, 'INBOX ZERO  +500', P.gn, 26); say(g, 'Inbox zero! (For now.)', 2.4); g.next(); }
  };
  g.draw = () => {
    cx.fillStyle = P.bg; cx.fillRect(0, 34, W, H - 34);
    const neb = cx.createRadialGradient(W * .7, H * .35, 20, W * .7, H * .35, 380); neb.addColorStop(0, P.li); neb.addColorStop(1, 'rgba(0,0,0,0)'); cx.globalAlpha = .12; cx.fillStyle = neb; cx.fillRect(0, 34, W, H - 34); cx.globalAlpha = 1;
    for (const st of g.stars) { cx.globalAlpha = .3 + st.z * .6; cx.fillStyle = P.ink; cx.fillRect(st.x, st.y, st.z * 2.2, st.z * 2.2); } cx.globalAlpha = 1;
    for (const r of g.rocks) {
      const w = r.r * 1.9, h = r.r * 1.25, hot = r.label === 'URGENT!!!' || r.label === 'Reply-all';
      cx.save(); cx.translate(r.x, r.y); cx.rotate(r.rot);
      cx.fillStyle = 'rgba(0,0,0,.35)'; cx.fillRect(-w / 2 + 4, -h / 2 + 5, w, h);
      cx.fillStyle = P.card; cx.fillRect(-w / 2, -h / 2, w, h);
      cx.strokeStyle = hot ? P.rd : P.sk; cx.lineWidth = 2; if (hot) { cx.shadowColor = P.rd; cx.shadowBlur = 12; }
      cx.strokeRect(-w / 2, -h / 2, w, h); cx.shadowBlur = 0;
      cx.beginPath(); cx.moveTo(-w / 2, -h / 2); cx.lineTo(0, h * .05); cx.lineTo(w / 2, -h / 2); cx.stroke();
      fit(r.label, 0, h * .25, w - 8, r.size === 3 ? 13 : r.size === 2 ? 12 : 11, P.ink);
      cx.restore();
    }
    for (const o of g.shots) { cx.strokeStyle = P.or; cx.lineWidth = 3; cx.globalAlpha = .5; cx.beginPath(); cx.moveTo(o.x, o.y); cx.lineTo(o.x - o.vx * .03, o.y - o.vy * .03); cx.stroke(); cx.globalAlpha = 1; cx.fillStyle = '#fff3c4'; cx.shadowColor = P.or; cx.shadowBlur = 10; cx.beginPath(); cx.arc(o.x, o.y, 3, 0, 7); cx.fill(); cx.shadowBlur = 0; }
    for (const b of g.boom) { cx.strokeStyle = P.or; cx.lineWidth = 2; cx.globalAlpha = Math.min(1, b.t * 2); cx.beginPath(); cx.arc(b.x, b.y, b.r * (1.3 - b.t), 0, 7); cx.stroke(); cx.globalAlpha = 1; }
    for (const u of g.ups) { if (u.t < 2 && Math.floor(now() * 8) % 2) continue; const c = u.kind === 'spread' ? P.or : u.kind === 'shield' ? P.sk : P.gn;
      cx.save(); cx.translate(u.x, u.y); cx.rotate(Math.sin(now() * 3) * .2); cx.shadowColor = c; cx.shadowBlur = 16; cx.fillStyle = P.card; cx.strokeStyle = c; cx.lineWidth = 2.5; cx.beginPath(); cx.roundRect(-34, -13, 68, 26, 13); cx.fill(); cx.stroke(); cx.shadowBlur = 0; fit(UPS[u.kind][0], 0, 1, 60, 10, c, 900); cx.restore(); }
    if (g.ufo) { const u = g.ufo; cx.save(); cx.translate(u.x, u.y);
      cx.fillStyle = 'rgba(0,0,0,.35)'; cx.beginPath(); cx.ellipse(4, 8, 36, 12, 0, 0, 7); cx.fill();
      cx.fillStyle = P.li; cx.beginPath(); cx.ellipse(0, 0, 36, 12, 0, 0, 7); cx.fill(); cx.fillStyle = P.card; cx.beginPath(); cx.ellipse(0, -8, 16, 12, 0, Math.PI, 0); cx.fill(); cx.strokeStyle = P.li; cx.lineWidth = 2; cx.stroke();
      for (let k = -2; k <= 2; k++) { cx.fillStyle = Math.floor(now() * 6 + k) % 2 ? '#ffd23f' : P.bg; cx.beginPath(); cx.arc(k * 12, 3, 3, 0, 7); cx.fill(); }
      text('MEETING', 0, 22, 10, P.li, 'center', 900); cx.restore(); }
    for (const e of g.enemy) { cx.fillStyle = P.li; cx.shadowColor = P.li; cx.shadowBlur = 10; cx.beginPath(); cx.arc(e.x, e.y, 4, 0, 7); cx.fill(); cx.shadowBlur = 0; }
    drawFx(g);
    const s = g.s;
    if (s && g.shield > 0) { cx.strokeStyle = P.sk; cx.globalAlpha = .45 + Math.sin(now() * 8) * .2; cx.lineWidth = 3; cx.beginPath(); cx.arc(s.x, s.y, 26, 0, 7); cx.stroke(); cx.globalAlpha = 1; }
    if (s && !(s.safe > 0 && Math.floor(s.safe * 10) % 2)) {
      cx.save(); cx.translate(s.x, s.y); cx.rotate(s.a);
      if (s.safe > 0) { cx.strokeStyle = P.sk; cx.globalAlpha = .4; cx.lineWidth = 2; cx.beginPath(); cx.arc(0, 0, 24, 0, 7); cx.stroke(); cx.globalAlpha = 1; }
      cx.fillStyle = P.pn; cx.strokeStyle = P.ink; cx.lineWidth = 2.5;
      cx.beginPath(); cx.moveTo(18, 0); cx.lineTo(-12, -11); cx.lineTo(-6, 0); cx.lineTo(-12, 11); cx.closePath(); cx.fill(); cx.stroke();
      cx.fillStyle = P.sk; cx.beginPath(); cx.arc(4, 0, 3, 0, 7); cx.fill();
      if (keys.up) { cx.fillStyle = P.or; cx.shadowColor = P.or; cx.shadowBlur = 14; cx.beginPath(); cx.moveTo(-8, -5); cx.lineTo(-20 - Math.random() * 10, 0); cx.lineTo(-8, 5); cx.fill(); cx.shadowBlur = 0; }
      cx.restore();
    }
    if (g.card && !g.ready && !g.over) { cx.globalAlpha = Math.min(1, g.card.t * 2); text(g.card.s, W / 2, H / 2 - 110, 40, P.sk, 'center', 900); cx.globalAlpha = 1; }
    const m = Math.floor(g.mult); if (m > 1) text('x' + m, 16, 54, 22, P.gn, 'left', 900);
    const act = [g.spread > 0 && 'SPREAD ' + Math.ceil(g.spread), g.shield > 0 && 'SHIELD ' + Math.ceil(g.shield)].filter(Boolean).join('   '); if (act) text(act, W - 16, 54, 13, P.gn, 'right', 800);
    vignette(); hud(g); text('WAVE ' + g.wave, W / 2 + 120, 18, 14, P.mut); drawMsg(g);
  };
  return g;
}


// ===================================================== Backlog Breaker
const TICKETS = ['Fix the printer', 'TPS report', 'Update QuickBooks', 'Reply to Bob', 'Clean the break room', 'Order steel', 'Safety meeting', 'Expense report', 'Password reset', 'Label the bins', 'Sweep bay 3', 'Inventory count', 'Call the vendor', 'New hire forms', 'Calibrate the scale', 'Find the tape measure'];
// Designed walls: 1 a ticket, 2 a tough one, # a Policy (cannot be cleared), lower-case rows slide side to side. Every fifth wall is the Annual Audit.
const WALLS = [
  ['11111111', '11111111', '11111111'],
  ['...11...', '..1111..', '.111111.', '11122111'],
  ['2.2.2.2.', '.1.1.1.1', '11111111', '#..##..#'],
  ['1.1.1.1.m', '22222222', '.1.1.1.1m', '11111111'],
  'boss',
  ['2222222', '#1111111', '#1.22.1#', '#1111111#'],
  ['1.1.1.1.m', '.2.2.2.2m', '1.1.1.1.m', '22222222', '#......#'],
  ['11#11#11', '22.22.22', '11111111', '.222222.'],
];
function breaker() {
  const g = { id: 'backlog', title: 'BACKLOG BREAKER', howto: 'Left/Right or the mouse to move, Space to launch', score: 0, lives: 3, level: 1, ready: true, chain: 0, cleared: 0,
    tips: ['Grey Policy notes never clear. Hit tickets in a row without the paddle for a chain bonus.', 'Catch Overtime (more balls), Hands (wider), Stapler (Space fires). Every fifth wall: the Annual Audit.'],
    controls: [[['←', '→', 'mouse'], 'move'], [['Space'], 'launch'], [['P'], 'pause'], [['Esc'], 'close']] };
  const COLS = 8, BW = (W - 40) / COLS, BH = 30;
  g.pw = 120; g.px = W / 2; g.balls = []; g.drops = []; g.wide = 0; g.squash = 0;
  g.lasers = []; g.stapler = 0; g.stun = 0; g.writeups = [];
  g.stats = () => ['Wall ' + g.level + '  ·  ' + g.cleared + ' tickets closed'];
  g.wall = () => {
    g.bricks = []; g.boss = null; const def = WALLS[(g.level - 1) % WALLS.length], lap = Math.floor((g.level - 1) / WALLS.length);
    g.card = { t: 2.2, s: def === 'boss' ? 'WALL ' + g.level + ': THE ANNUAL AUDIT' : 'WALL ' + g.level };
    if (def === 'boss') {
      for (let c = 0; c < COLS; c++) g.bricks.push({ x: 20 + c * BW, y: 70, hp: 1, label: pick(TICKETS) });
      g.boss = { x: W / 2 - BW * 1.5, y: 150, w: BW * 3, h: 70, hp: 14 + lap * 6, max: 14 + lap * 6, boss: true, fire: 2, dir: 1 }; g.bricks.push(g.boss); return;
    }
    def.forEach((row, r) => { const moving = row.endsWith('m'); [...row.replace(/m$/, '')].slice(0, COLS).forEach((ch, c) => { if (ch === '.') return;
      g.bricks.push({ x: 20 + c * BW, bx: 20 + c * BW, y: 70 + r * (BH + 6), hp: ch === '2' ? 2 + lap : 1 + (lap > 1 ? 1 : 0), policy: ch === '#', moving, label: ch === '#' ? pick(['POLICY', 'COMPLIANCE', 'HR SAYS NO', 'LEGAL HOLD']) : pick(TICKETS) }); }); });
  };
  const hitBrick = (k, viaLaser) => {
    k.hitT = .15;
    if (k.policy) { sfx('thud'); return; }
    if (k.boss) { k.hp--; sfx('hit'); g.shake = 5; freeze(g, .04); burst(g, k.x + k.w / 2, k.y + k.h, P.rd, 10, 220, .5, 4, 400); float(g, k.x + k.w / 2, k.y - 10, '+50', P.or, 16); g.score += 50;
      if (k.hp <= 0) { k.gone = true; g.score += 1000; sfx('win'); freeze(g, .2); g.shake = 14; for (const c of [P.rd, P.or, P.ink, P.sk]) burst(g, k.x + k.w / 2, k.y + k.h / 2, c, 24, 360, 1.2, 5, 500); float(g, k.x + k.w / 2, k.y, 'AUDIT PASSED  +1000', P.gn, 26); say(g, 'Audit passed. Nobody knows how.', 2.2); } return; }
    if (--k.hp > 0) { sfx('bounce'); return; }
    k.gone = true; g.cleared++; if (!viaLaser) g.chain++; const pts = 25 + Math.max(0, g.chain - 1) * 10; g.score += pts; sfx('blip');
    float(g, k.x + BW / 2, k.y + BH / 2, '+' + pts, g.chain > 2 ? P.gn : P.ink, g.chain > 2 ? 18 : 14);
    burst(g, k.x + BW / 2, k.y + BH / 2, P.sk, 14, 240, .7, 4, 600); burst(g, k.x + BW / 2, k.y + BH / 2, P.ink, 6, 160, .5, 6, 600);
    if (Math.random() < .15) g.drops.push({ x: k.x + BW / 2, y: k.y, kind: pick(['overtime', 'hands', 'hands', 'meeting', 'stapler', 'stapler']) });
  };
  g.serve = () => { g.balls = [{ x: g.px, y: H - 60, vx: 0, vy: 0, stuck: true }]; };
  g.wall(); g.serve();
  g.key = (k, down) => {
    if (k !== 'action' || g.ready || g.over || down === false) return;
    const stuck = g.balls.filter(b => b.stuck); for (const b of stuck) { b.stuck = false; b.vx = rnd(-160, 160); b.vy = -(340 + Math.min(10, g.level) * 22); sfx('bounce'); }
    if (!stuck.length && g.stapler > 0 && g.lasers.length < 6) { g.lasers.push({ x: g.px - g.pw / 2 + 8, y: H - 56 }, { x: g.px + g.pw / 2 - 8, y: H - 56 }); sfx('laser'); }
  };
  g.pointer = x => { g.px = x; };
  g.update = dt => {
    if (g.ready || g.over) return;
    const pw = g.wide > 0 ? 190 : 120; g.wide -= dt; g.stapler = Math.max(0, g.stapler - dt); g.stun = Math.max(0, g.stun - dt);
    if (g.card) { g.card.t -= dt; if (g.card.t <= 0) g.card = null; }
    const pv = g.stun > 0 ? 200 : 620; if (keys.left) g.px -= pv * dt; if (keys.right) g.px += pv * dt;
    for (const k of g.bricks) if (k.moving && !k.gone) k.x = k.bx + Math.sin(now() * 1.3) * BW * .9;
    if (g.boss && !g.boss.gone) { const b = g.boss; b.x += b.dir * (80 + g.level * 4) * dt; if (b.x < 20 || b.x + b.w > W - 20) { b.dir = -b.dir; b.x = Math.max(20, Math.min(W - 20 - b.w, b.x)); }
      if ((b.fire -= dt) <= 0) { b.fire = rnd(1.4, 2.4); g.writeups.push({ x: b.x + b.w / 2, y: b.y + b.h }); sfx('blip'); } }
    for (const w2 of g.writeups) { w2.y += 210 * dt; if (w2.y > H - 58 && w2.y < H - 36 && Math.abs(w2.x - g.px) < g.pw / 2 + 8) { w2.got = true; g.stun = 1.6; sfx('hit'); float(g, g.px, H - 80, 'WRITTEN UP: SLOWED', P.rd, 16); } }
    g.writeups = g.writeups.filter(w2 => !w2.got && w2.y < H);
    for (const l of g.lasers) { l.y -= 700 * dt; for (const k of g.bricks) if (!k.gone && l.x > k.x && l.x < k.x + (k.w || BW - 4) && l.y > k.y && l.y < k.y + (k.h || BH)) { hitBrick(k, true); l.gone = true; break; } }
    g.lasers = g.lasers.filter(l => !l.gone && l.y > 40); g.px = Math.max(pw / 2, Math.min(W - pw / 2, g.px)); g.pw = pw;
    for (const b of g.balls) {
      if (b.stuck) { b.x = g.px; b.y = H - 60; continue; }
      for (let i = 0; i < 3; i++) {
        b.x += b.vx * dt / 3; b.y += b.vy * dt / 3;
        if (b.x < 8 || b.x > W - 8) { b.vx = -b.vx; b.x = Math.max(8, Math.min(W - 8, b.x)); }
        if (b.y < 42) { b.vy = Math.abs(b.vy); }
        if (b.vy > 0 && b.y > H - 58 && b.y < H - 40 && Math.abs(b.x - g.px) < g.pw / 2 + 8) { g.squash = .15; g.chain = 0; sfx('bounce'); burst(g, b.x, H - 52, P.or, 5, 140, .3, 3); const t = (b.x - g.px) / (g.pw / 2), sp = Math.min(720, Math.hypot(b.vx, b.vy) * 1.015); b.vx = sp * Math.sin(t * 1.05); b.vy = -sp * Math.cos(t * 1.05); }
        for (const k of g.bricks) { const kw = k.w || BW - 4, kh = k.h || BH; if (!k.gone && b.x > k.x - 7 && b.x < k.x + kw + 7 && b.y > k.y - 7 && b.y < k.y + kh + 7) {
          const ox = Math.min(b.x - (k.x - 7), k.x + kw + 7 - b.x), oy = Math.min(b.y - (k.y - 7), k.y + kh + 7 - b.y);
          if (ox < oy) { b.vx = -b.vx; b.x += Math.sign(b.vx) * 2; } else { b.vy = -b.vy; b.y += Math.sign(b.vy) * 2; }
          hitBrick(k); break;
        } }
      }
    }
    for (const b of g.balls) if (!b.stuck) {
      let sp = Math.hypot(b.vx, b.vy); if (sp < 300) { b.vx *= 300 / sp; b.vy *= 300 / sp; sp = 300; }
      if (Math.abs(b.vy) < sp * .3) { const sgn = b.vy < 0 ? -1 : 1; b.vy = sgn * sp * .3; b.vx = Math.sign(b.vx || 1) * Math.sqrt(sp * sp - b.vy * b.vy); }
    }
    for (const b of g.balls) { b.trail = b.trail || []; b.trail.push([b.x, b.y]); if (b.trail.length > 8) b.trail.shift(); }
    g.squash = Math.max(0, g.squash - dt); for (const k of g.bricks) if (k.hitT) k.hitT = Math.max(0, k.hitT - dt);
    g.balls = g.balls.filter(b => b.y < H + 20);
    for (const d of g.drops) {
      d.y += 160 * dt;
      if (d.y > H - 58 && d.y < H - 36 && Math.abs(d.x - g.px) < g.pw / 2 + 10) {
        d.got = true; sfx('power'); float(g, d.x, H - 80, d.kind.toUpperCase(), P.gn, 16);
        if (d.kind === 'overtime') { const b0 = g.balls.find(b => !b.stuck) || g.balls[0]; if (b0) for (const s2 of [-1, 1]) g.balls.push({ x: b0.x, y: b0.y, vx: s2 * 220, vy: -340, stuck: false }); say(g, 'Overtime approved. More balls.', 1.6); }
        else if (d.kind === 'hands') { g.wide = 12; say(g, 'Extra hands on deck.', 1.4); }
        else if (d.kind === 'stapler') { g.stapler = 9; say(g, 'The stapler. Space to fire.', 1.4); }
        else { for (const b of g.balls) { b.vx *= .7; b.vy *= .7; } say(g, 'A meeting. Everything slows down.', 1.6); }
      }
    }
    g.drops = g.drops.filter(d => !d.got && d.y < H);
    if (!g.balls.length) { g.lives--; g.shake = 10; g.chain = 0; sfx('lose'); g.writeups = []; say(g, pick(['Dropped the ball. Literally.', "That one's going in the backlog.", 'Missed it. Like the deadline.'])); if (g.lives <= 0) end(g, 'THE BACKLOG WON'); else g.serve(); }
    if (g.bricks.every(k => k.gone || k.policy)) { g.level++; g.score += 300; sfx('win'); say(g, 'Backlog cleared. Just kidding, here is more.', 2.6); g.lasers = []; g.writeups = []; g.wall(); g.serve(); }
  };
  g.draw = () => {
    const bg = cx.createLinearGradient(0, 34, 0, H); bg.addColorStop(0, P.card); bg.addColorStop(1, P.bg); cx.fillStyle = bg; cx.fillRect(0, 34, W, H - 34);
    cx.strokeStyle = P.ln; cx.lineWidth = 1; cx.globalAlpha = .5; for (let x = 0; x < W; x += 40) { cx.beginPath(); cx.moveTo(x, 34); cx.lineTo(x, H); cx.stroke(); } for (let y = 34; y < H; y += 40) { cx.beginPath(); cx.moveTo(0, y); cx.lineTo(W, y); cx.stroke(); } cx.globalAlpha = 1;
    if (g.boss && !g.boss.gone) { const b = g.boss, jig = b.hitT ? Math.sin(b.hitT * 80) * 3 : 0;
      cx.fillStyle = 'rgba(0,0,0,.4)'; cx.fillRect(b.x + 8, b.y + 10, b.w, b.h);
      const fold = cx.createLinearGradient(0, b.y, 0, b.y + b.h); fold.addColorStop(0, P.rd); fold.addColorStop(1, '#8a1f1a'); cx.fillStyle = fold;
      cx.beginPath(); cx.moveTo(b.x + jig, b.y + 10); cx.lineTo(b.x + 40 + jig, b.y + 10); cx.lineTo(b.x + 50 + jig, b.y); cx.lineTo(b.x + 110 + jig, b.y); cx.lineTo(b.x + 120 + jig, b.y + 10); cx.lineTo(b.x + b.w + jig, b.y + 10); cx.lineTo(b.x + b.w + jig, b.y + b.h); cx.lineTo(b.x + jig, b.y + b.h); cx.fill();
      text('ANNUAL AUDIT', b.x + b.w / 2 + jig, b.y + 34, 18, P.ink, 'center', 900); const ey = b.y + 54; cx.fillStyle = P.bg; cx.fillRect(b.x + 20, ey, b.w - 40, 6); cx.fillStyle = P.gn; cx.fillRect(b.x + 20, ey, (b.w - 40) * b.hp / b.max, 6); }
    for (const w2 of g.writeups) { cx.fillStyle = P.rd; cx.save(); cx.translate(w2.x, w2.y); cx.rotate(Math.sin(now() * 6 + w2.x) * .3); cx.fillRect(-10, -12, 20, 24); cx.fillStyle = P.ink; for (let k = 0; k < 3; k++) cx.fillRect(-6, -6 + k * 6, 12, 2); cx.restore(); }
    for (const l of g.lasers) { cx.strokeStyle = P.sk; cx.shadowColor = P.sk; cx.shadowBlur = 8; cx.lineWidth = 3; cx.beginPath(); cx.moveTo(l.x, l.y); cx.lineTo(l.x, l.y + 16); cx.stroke(); cx.shadowBlur = 0; }
    for (const k of g.bricks) if (!k.gone && !k.boss) {
      if (k.policy) { const x = k.x + 2, w = BW - 6; cx.fillStyle = 'rgba(0,0,0,.35)'; cx.fillRect(x + 4, k.y + 5, w, BH); cx.fillStyle = P.ln; cx.fillRect(x, k.y, w, BH); cx.strokeStyle = P.mut; cx.lineWidth = 2; cx.strokeRect(x, k.y, w, BH); cx.fillStyle = P.mut; for (const dx of [6, w - 10]) { cx.beginPath(); cx.arc(x + dx + 2, k.y + BH / 2, 3, 0, 7); cx.fill(); } fit(k.label, k.x + BW / 2, k.y + BH / 2 + 1, BW - 30, 11, P.mut, 900); continue; }
      const x = k.x + 2, w = BW - 6, tough = k.hp > 1, jig = k.hitT ? Math.sin(k.hitT * 80) * 2 : 0;
      cx.fillStyle = 'rgba(0,0,0,.35)'; cx.fillRect(x + 4, k.y + 5, w, BH);
      // a sticky note: a lighter top strip, a folded corner, a pin
      cx.fillStyle = tough ? P.rd : P.pn; cx.fillRect(x + jig, k.y, w, BH);
      cx.fillStyle = 'rgba(255,255,255,.14)'; cx.fillRect(x + jig, k.y, w, 6);
      cx.fillStyle = tough ? P.bg : P.sk; cx.globalAlpha = .4; cx.beginPath(); cx.moveTo(x + w + jig, k.y + BH - 10); cx.lineTo(x + w + jig, k.y + BH); cx.lineTo(x + w - 10 + jig, k.y + BH); cx.fill(); cx.globalAlpha = 1;
      cx.strokeStyle = tough ? P.rd : P.sk; cx.lineWidth = 2; cx.strokeRect(x + jig, k.y, w, BH);
      fit(k.label, k.x + BW / 2 + jig, k.y + BH / 2 + 2, BW - 14, 13, tough ? P.bg : P.ink);
    }
    for (const d of g.drops) { const c = d.kind === 'meeting' ? P.mut : d.kind === 'stapler' ? P.sk : P.gn, bob = Math.sin(now() * 8 + d.x) * 2; cx.shadowColor = c; cx.shadowBlur = 10; cx.fillStyle = c; cx.fillRect(d.x - 34, d.y - 10 + bob, 68, 20); cx.shadowBlur = 0; text(d.kind.toUpperCase(), d.x, d.y + bob, 11, P.bg); }
    drawFx(g);
    // the paddle: squashes a little when it hits
    const sq = g.squash > 0 ? Math.sin(g.squash / .15 * Math.PI) * 4 : 0;
    cx.fillStyle = 'rgba(0,0,0,.3)'; cx.fillRect(g.px - g.pw / 2 + 4, H - 46, g.pw, 12);
    const pad = cx.createLinearGradient(0, H - 52, 0, H - 40); pad.addColorStop(0, '#ffd27a'); pad.addColorStop(1, P.or);
    cx.fillStyle = pad; cx.shadowColor = P.or; cx.shadowBlur = g.wide > 0 ? 18 : 8; cx.beginPath(); cx.roundRect(g.px - g.pw / 2 - sq, H - 52 + sq / 2, g.pw + sq * 2, 12 - sq / 2, 6); cx.fill(); cx.shadowBlur = 0;
    text('ME', g.px, H - 46, 10, P.bg);
    for (const b of g.balls) {
      if (b.trail) b.trail.forEach(([x, y], i) => { cx.globalAlpha = i / b.trail.length * .35; cx.fillStyle = P.sk; cx.beginPath(); cx.arc(x, y, 7 * i / b.trail.length, 0, 7); cx.fill(); }); cx.globalAlpha = 1;
      const ball = cx.createRadialGradient(b.x - 2, b.y - 3, 1, b.x, b.y, 8); ball.addColorStop(0, '#ffffff'); ball.addColorStop(1, P.ink);
      cx.fillStyle = ball; cx.beginPath(); cx.arc(b.x, b.y, 7, 0, 7); cx.fill();
    }
    if (g.card && !g.ready && !g.over) { cx.globalAlpha = Math.min(1, g.card.t * 2); text(g.card.s, W / 2, H / 2 + 40, 32, g.boss ? P.rd : P.sk, 'center', 900); cx.globalAlpha = 1; }
    if (g.chain > 2) text('CHAIN ' + g.chain, 16, 54, 16, P.gn, 'left', 900);
    const act = [g.stapler > 0 && 'STAPLER ' + Math.ceil(g.stapler), g.wide > 0 && 'WIDE ' + Math.ceil(g.wide), g.stun > 0 && 'SLOWED'].filter(Boolean).join('   '); if (act) text(act, W - 16, 54, 13, g.stun > 0 ? P.rd : P.gn, 'right', 800);
    vignette(); hud(g); text('WALL ' + g.level, W / 2 + 120, 18, 14, P.mut); drawMsg(g);
  };
  return g;
}

// ===================================================== Night Shift Pinball
function pinball() {
  const g = { id: 'pinball', title: 'NIGHT SHIFT PINBALL', howto: 'Left/Right (or Z and /) for the flippers, hold Space to pull the plunger', score: 0, lives: 3, ready: true, mult: 1, tilt: 0, tilted: false, locks: 0, hits: 0, kick: true, spin: 0, spinA: 0,
    tips: ['Drop all five S-H-I-F-T targets to raise the multiplier. Two balls in the Break Room start multiball.', 'Up nudges the table. Nudge too much and it tilts. The SAW lights the kickback on the left.'],
    controls: [[['←', 'Z'], 'left flipper'], [['→', '/'], 'right flipper'], [['↑'], 'nudge'], [['Space'], 'hold, let go to launch'], [['P'], 'pause'], [['Esc'], 'close']] };
  g.stats = () => ['Multiplier x' + g.mult + '  ·  ' + g.hits + ' bumper hits'];
  const TGT = [...'SHIFT'].map((ch, i) => ({ ch, x: 230 + i * 56, y: 112, up: true }));
  const HOLE = { x: 600, y: 230, r: 16 };
  const R = 10, GR = 820, FR = 8;   // ball radius, gravity down the table, flipper half-thickness at the pivot
  // the table: walls as line segments; a launch lane on the right
  const segs = [[40, 560, 40, 120], [40, 120, 120, 50], [120, 50, 640, 50], [640, 50, 720, 120], [720, 120, 720, 580], [680, 580, 680, 140],
    [70, 470, 220, 521], [655, 468, 460, 521], [110, 380, 110, 440], [110, 440, 200, 478], [570, 380, 570, 440], [570, 440, 480, 478]];
  const SLINGS = [9, 11];   // the two lower guides kick the ball away, like slingshots
  const bumpers = [{ x: 260, y: 200, r: 30, label: 'LASER', pts: 100 }, { x: 420, y: 200, r: 30, label: 'WELDER', pts: 100 }, { x: 340, y: 300, r: 30, label: 'PRESS BRAKE', pts: 150 }, { x: 180, y: 290, r: 22, label: 'SAW', pts: 50 }, { x: 500, y: 290, r: 22, label: 'DRILL', pts: 50 }];
  const fl = [{ x: 220, y: 530, len: 108, side: 1, a: .5, rest: .5, up: -.45, w: 0 }, { x: 460, y: 530, len: 108, side: -1, a: .5, rest: .5, up: -.45, w: 0 }];
  // A flipper is a tapered bar turning about its pivot. The ball bounces off it relative to the flipper's own speed where they meet,
  // so a flip hits hard at the tip and soft near the pivot, the way a real one does.
  const flipperHit = (b, f) => {
    const ex = f.x + Math.cos(f.a) * f.len * f.side, ey = f.y + Math.sin(f.a) * f.len, dx = ex - f.x, dy = ey - f.y;
    let t = ((b.x - f.x) * dx + (b.y - f.y) * dy) / (dx * dx + dy * dy); t = Math.max(0, Math.min(1, t));
    const px = f.x + t * dx, py = f.y + t * dy, ox = b.x - px, oy = b.y - py, d = Math.hypot(ox, oy), rad = R + FR * (1 - t * .35);
    if (d >= rad || d === 0) return false;
    const nx = ox / d, ny = oy / d; b.x = px + nx * rad; b.y = py + ny * rad;
    const vpx = -f.side * (py - f.y) * f.w, vpy = f.side * (px - f.x) * f.w, vn = (b.vx - vpx) * nx + (b.vy - vpy) * ny;
    if (vn < 0) { const e = Math.abs(f.w) > 2 ? .5 : .2; b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny; }
    return true;
  };
  g.balls = [];
  Object.defineProperty(g, 'ball', { get: () => g.balls[0], set: v => { g.balls[0] = v; } });
  g.serve = () => { g.balls = [{ x: 700, y: 560, vx: 0, vy: 0, inLane: true, trail: [] }]; g.pull = 0; g.save = 0; g.tilted = false; g.tilt = 0; g.bonus = 0; };
  g.serve(); g.flash = [];
  const add = (pts, x, y) => { const p = pts * g.mult; g.score += p; if (x != null) float(g, x, y, '+' + p, g.mult > 1 ? P.gn : P.ink, 14); };
  g.key = (k, down) => {
    if (!down || g.ready || g.over) return;
    if ((k === 'left' || k === 'right') && !g.tilted) sfx('tick');
    if (k === 'up' && !g.tilted) { for (const b of g.balls) if (!b.inLane) { b.vx += rnd(-140, 140); b.vy -= 160; } g.shake = 6; sfx('thud'); g.tilt += .38;
      if (g.tilt > 1) { g.tilted = true; sfx('lose'); say(g, 'TILT. Flippers off. Hands off the machine.', 2.2); } else if (g.tilt > .6) say(g, 'Careful...', .8); }
  };
  const hitSeg = (b, x1, y1, x2, y2, bounce, kick) => {
    const dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy; let t = ((b.x - x1) * dx + (b.y - y1) * dy) / L2; t = Math.max(0, Math.min(1, t));
    const cxp = x1 + t * dx, cyp = y1 + t * dy, ox = b.x - cxp, oy = b.y - cyp, d = Math.hypot(ox, oy);
    if (d >= R || d === 0) return false;
    const nx = ox / d, ny = oy / d; b.x = cxp + nx * R; b.y = cyp + ny * R;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) { b.vx -= (1 + bounce) * vn * nx; b.vy -= (1 + bounce) * vn * ny; }
    if (kick) { b.vx += nx * kick.n + kick.tx; b.vy += ny * kick.n + kick.ty; }
    return true;
  };
  g.update = dt => {
    if (g.ready || g.over) return;
    g.tilt = Math.max(0, g.tilt - dt * .25); g.spin = Math.max(0, g.spin - dt * 1.5); g.spinA += g.spin * dt * 30;
    if (g.spin > 0 && Math.floor(g.spinA / 3.14) !== Math.floor((g.spinA - g.spin * dt * 30) / 3.14)) { add(10); sfx('tick'); }
    if (g.hold) { g.hold.t -= dt; if (g.hold.t <= 0) {                        // the Break Room lets the ball go, or starts multiball
      g.locks++; sfx('power');
      if (g.locks >= 2) { g.locks = 0; for (let k = 0; k < 2; k++) g.balls.push({ x: HOLE.x, y: HOLE.y + 20, vx: rnd(-260, -80), vy: rnd(100, 260), trail: [] }); say(g, 'MULTIBALL. Everybody on break.', 2); sfx('siren'); g.save = Math.max(g.save, 6); }
      else say(g, 'One in the Break Room. One more for multiball.', 1.6);
      g.balls.push({ x: HOLE.x, y: HOLE.y + 22, vx: rnd(-200, -60), vy: 220, trail: [] }); g.hold = null; } }
    const lane = g.balls.find(b => b.inLane);
    if (lane) { if (keys.action) g.pull = Math.min(1, g.pull + dt * 1.2); else if (g.pull > 0) { lane.vy = -(600 + g.pull * 700) * rnd(.97, 1.03); lane.inLane = false; g.pull = 0; sfx('jump'); if (!g.saveUsed) g.save = 4; } lane.y = 560 + g.pull * 20; }
    // the flippers move inside the small steps too, so a fast flipper can never jump past the ball
    const N = 8, h = dt / N;
    g.sling = Math.max(0, (g.sling || 0) - dt);
    for (let i = 0; i < N; i++) {
      for (const f of fl) { const up = !g.tilted && (f.side > 0 ? keys.left : keys.right), want = up ? f.up : f.rest, prev = f.a; f.a += Math.sign(want - f.a) * Math.min(Math.abs(want - f.a), (up ? 24 : 14) * h); f.w = (f.a - prev) / h; }
      for (const b of g.balls) {
        if (b.inLane || b.gone) continue;
        b.vy += GR * h; b.x += b.vx * h; b.y += b.vy * h;
        segs.forEach((s2, k) => { if (hitSeg(b, s2[0], s2[1], s2[2], s2[3], .45) && SLINGS.includes(k) && !g.sling) {
          const nx = s2[3] - s2[1], ny = -(s2[2] - s2[0]), L = Math.hypot(nx, ny), sgn = (b.x - s2[0]) * nx + (b.y - s2[1]) * ny > 0 ? 1 : -1;
          b.vx += sgn * nx / L * 380; b.vy += sgn * ny / L * 380; g.sling = .15; add(10); sfx('bumper'); burst(g, b.x, b.y, P.gn, 6, 200, .3, 3); } });
        // the one-way gate at the top of the launch lane: a launched ball goes out, nothing falls back in
        if (b.x < 650) b.out = true; if (b.out) hitSeg(b, 680, 140, 720, 120, .3);
        for (const tg of TGT) if (tg.up && hitSeg(b, tg.x - 16, tg.y, tg.x + 16, tg.y, .6)) {
          tg.up = false; add(250, tg.x, tg.y - 14); sfx('blip'); burst(g, tg.x, tg.y, P.sk, 8, 200, .4, 3);
          if (TGT.every(x => !x.up)) { g.mult = Math.min(5, g.mult + 1); for (const x of TGT) x.up = true; add(1000); sfx('win'); freeze(g, .1); say(g, 'SHIFT complete. Multiplier x' + g.mult + '.', 2); }
        }
        if (!g.hold && Math.hypot(b.x - HOLE.x, b.y - HOLE.y) < HOLE.r && Math.hypot(b.vx, b.vy) < 900) { b.gone = true; g.hold = { t: 1 }; add(500, HOLE.x, HOLE.y - 20); sfx('thud'); continue; }
        for (const u of bumpers) { const dx = b.x - u.x, dy = b.y - u.y, d = Math.hypot(dx, dy); if (d < u.r + R) { const nx = dx / d, ny = dy / d; b.x = u.x + nx * (u.r + R); b.y = u.y + ny * (u.r + R); const sp = Math.max(520, Math.hypot(b.vx, b.vy)); b.vx = nx * sp; b.vy = ny * sp;
          g.hits++; g.bonus += 10; add(u.pts, u.x, u.y - u.r - 8); g.flash.push({ u, t: .25 }); burst(g, b.x, b.y, P.or, 8, 260, .4, 3); g.shake = Math.max(g.shake || 0, 3); sfx('bumper');
          if (u.label === 'SAW' && !g.kick) { g.kick = true; say(g, 'Kickback lit.', 1); } else if (Math.random() < .12) say(g, pick(['The ' + u.label.toLowerCase() + ' approves.', 'Ding ding ding.', 'Somebody call maintenance.']), 1.2); } }
        for (const f of fl) flipperHit(b, f);
        const v = Math.hypot(b.vx, b.vy); if (v > 1500) { b.vx *= 1500 / v; b.vy *= 1500 / v; }
      }
    }
    for (const b of g.balls) {
      if (b.inLane || b.gone) continue;
      // the spinner gate up the right side: going up through it spins it
      if (b.vy < -200 && b.x > 566 && b.x < 634 && b.y < 175 && b.y > 150) g.spin = Math.min(6, Math.max(g.spin, -b.vy / 250));
      // the kickback down the left: sends the ball back up once, relit by the SAW
      if (g.kick && b.x < 66 && b.y > 485 && b.y < 545 && b.vy > 0) { g.kick = false; b.vy = -1150; b.vx = 20; sfx('jump'); g.shake = 6; float(g, 90, 480, 'KICKBACK', P.gn, 16); }
      (b.trail || (b.trail = [])).push([b.x, b.y]); if (b.trail.length > 10) b.trail.shift();
      if (b.vy > 0 && b.x > 680 && b.y > 540) { if (g.balls.length > 1 || g.hold) { b.vy = -1250; b.vx = 0; b.x = 700; b.y = 540; } else { b.inLane = true; b.vx = b.vy = 0; b.x = 700; } }   // back in the lane
      if (b.y > H + 20) b.gone = true;
    }
    for (const x of g.flash) x.t -= dt; g.flash = g.flash.filter(x => x.t > 0);
    g.save = Math.max(0, g.save - dt);
    const lost = g.balls.filter(b => b.gone && b.y > H), live = g.balls.filter(b => !b.gone);
    if (lost.length && g.save > 0 && !live.length && !g.hold) { g.saveUsed = true; say(g, 'Ball saved. Lucky.', 1.6); g.serve(); return; }
    g.balls = live;
    if (!g.balls.length && !g.hold) {
      const bonus = g.tilted ? 0 : g.bonus * g.mult; g.score += bonus; g.lives--; g.shake = 10; sfx('lose');
      say(g, (bonus ? 'Bonus ' + bonus + '. ' : '') + pick(['Drain. The forklift will get it.', 'Lost it in the scrap bin.', 'That ball clocked out early.']), 2.4);
      if (g.lives <= 0) end(g, 'LAST CALL'); else { g.serve(); g.saveUsed = false; }
    }
  };
  g.draw = () => {
    const t = now();
    cx.fillStyle = P.bg; cx.fillRect(0, 34, W, H - 34);
    // the playfield: a lit wooden-ish board inside the walls, with lane arrows that chase
    const pf = cx.createRadialGradient(380, 260, 40, 380, 300, 420); pf.addColorStop(0, P.pn); pf.addColorStop(1, P.card);
    cx.fillStyle = pf; cx.beginPath(); cx.moveTo(40, 560); cx.lineTo(40, 120); cx.lineTo(120, 50); cx.lineTo(640, 50); cx.lineTo(720, 120); cx.lineTo(720, 580); cx.lineTo(40, 580); cx.fill();
    for (let k = 0; k < 4; k++) { const on = Math.floor(t * 6) % 4 === k; cx.fillStyle = on ? P.or : P.ln; cx.beginPath(); cx.moveTo(340 - 12, 470 - k * 26); cx.lineTo(340, 458 - k * 26); cx.lineTo(352, 470 - k * 26); cx.fill(); }
    text('NIGHT SHIFT', 340, 146, 20, P.li, 'center', 800);
    cx.lineCap = 'round';
    cx.strokeStyle = 'rgba(0,0,0,.4)'; cx.lineWidth = 6; for (const s2 of segs) { cx.beginPath(); cx.moveTo(s2[0] + 3, s2[1] + 4); cx.lineTo(s2[2] + 3, s2[3] + 4); cx.stroke(); }
    cx.strokeStyle = P.sk; cx.lineWidth = 4; for (const s2 of segs) { cx.beginPath(); cx.moveTo(s2[0], s2[1]); cx.lineTo(s2[2], s2[3]); cx.stroke(); }
    for (const u of bumpers) {
      const f = g.flash.find(x => x.u === u), lit = !!f, ring = lit ? 1 + (.25 - f.t) * 2 : 1;
      cx.fillStyle = 'rgba(0,0,0,.4)'; cx.beginPath(); cx.arc(u.x + 4, u.y + 6, u.r, 0, 7); cx.fill();
      if (lit) { cx.strokeStyle = P.or; cx.globalAlpha = f.t * 4; cx.lineWidth = 3; cx.beginPath(); cx.arc(u.x, u.y, u.r * ring + 6, 0, 7); cx.stroke(); cx.globalAlpha = 1; }
      const cap = cx.createRadialGradient(u.x - u.r * .3, u.y - u.r * .4, 2, u.x, u.y, u.r); cap.addColorStop(0, lit ? '#fff3c4' : P.ln); cap.addColorStop(1, lit ? P.or : P.pn);
      cx.fillStyle = cap; if (lit) { cx.shadowColor = P.or; cx.shadowBlur = 24; } cx.beginPath(); cx.arc(u.x, u.y, u.r, 0, 7); cx.fill(); cx.shadowBlur = 0;
      cx.strokeStyle = P.or; cx.lineWidth = 3; cx.stroke();
      fit(u.label, u.x, u.y, u.r * 1.8, 11, lit ? P.bg : P.ink, 800);
    }
    for (const f of fl) {
      const ex = f.x + Math.cos(f.a) * f.len * f.side, ey = f.y + Math.sin(f.a) * f.len;
      const ang = Math.atan2(ey - f.y, ex - f.x), r1 = FR, r2 = FR * .65, bar = (ox, oy) => { cx.beginPath(); cx.arc(f.x + ox, f.y + oy, r1, ang + Math.PI / 2, ang - Math.PI / 2); cx.arc(ex + ox, ey + oy, r2, ang - Math.PI / 2, ang + Math.PI / 2); cx.closePath(); cx.fill(); };
      cx.fillStyle = 'rgba(0,0,0,.4)'; bar(3, 5);
      const fg = cx.createLinearGradient(f.x, f.y - FR, f.x, f.y + FR); fg.addColorStop(0, '#d8ffd0'); fg.addColorStop(.35, P.gn); fg.addColorStop(1, P.gn); cx.fillStyle = fg; bar(0, 0);
      cx.strokeStyle = 'rgba(0,0,0,.35)'; cx.lineWidth = 1.5; cx.stroke();
      cx.fillStyle = P.ink; cx.beginPath(); cx.arc(f.x, f.y, 5, 0, 7); cx.fill();
    }
    // the plunger: a spring that compresses
    cx.strokeStyle = P.mut; cx.lineWidth = 2; cx.beginPath(); const top = 584 + g.pull * 20; for (let k = 0; k <= 8; k++) cx.lineTo(k % 2 ? 690 : 710, top + 4 + k * (596 - top - 4) / 8); cx.stroke();
    cx.fillStyle = P.mut; cx.fillRect(686, 572 + g.pull * 20, 28, 12);
    if (g.tilted) { cx.fillStyle = P.rd; cx.globalAlpha = .12; cx.fillRect(0, 34, W, H - 34); cx.globalAlpha = 1; } text('LAUNCH', 700, 200, 10, P.mut); cx.strokeStyle = P.mut; cx.lineWidth = 2; cx.setLineDash([5, 4]); cx.beginPath(); cx.moveTo(680, 140); cx.lineTo(720, 120); cx.stroke(); cx.setLineDash([]);
    for (const tg of TGT) { if (tg.up) { cx.fillStyle = 'rgba(0,0,0,.4)'; cx.fillRect(tg.x - 14, tg.y + 2, 32, 14); cx.fillStyle = P.sk; cx.fillRect(tg.x - 16, tg.y - 8, 32, 16); text(tg.ch, tg.x, tg.y, 13, P.bg, 'center', 900); } else { cx.fillStyle = P.ln; cx.fillRect(tg.x - 16, tg.y - 2, 32, 4); text(tg.ch, tg.x, tg.y + 14, 12, P.gn, 'center', 900); } }
    cx.fillStyle = '#000'; cx.beginPath(); cx.arc(HOLE.x, HOLE.y, HOLE.r, 0, 7); cx.fill(); cx.strokeStyle = g.hold ? P.or : P.li; cx.lineWidth = 3; cx.stroke(); text('BREAK ROOM', HOLE.x, HOLE.y - 28, 10, P.li, 'center', 900);
    for (let k = 0; k < 2; k++) { cx.fillStyle = k < g.locks ? P.or : P.ln; cx.beginPath(); cx.arc(HOLE.x - 8 + k * 16, HOLE.y + 28, 4, 0, 7); cx.fill(); }
    cx.save(); cx.translate(600, 162); cx.scale(1, Math.cos(g.spinA)); cx.fillStyle = g.spin > 0 ? P.or : P.mut; cx.fillRect(-34, -5, 68, 10); cx.restore(); text('SPINNER', 600, 186, 9, P.mut, 'center', 800);
    cx.fillStyle = g.kick ? P.gn : P.ln; if (g.kick) { cx.shadowColor = P.gn; cx.shadowBlur = 12; } cx.beginPath(); cx.moveTo(45, 520); cx.lineTo(55, 502); cx.lineTo(65, 520); cx.fill(); cx.shadowBlur = 0; text('KICK', 55, 532, 9, g.kick ? P.gn : P.mut, 'center', 800);
    if (g.save > 0) { cx.globalAlpha = .5 + Math.sin(t * 10) * .5; text('BALL SAVE', 340, 560, 12, P.gn, 'center', 900); cx.globalAlpha = 1; }
    drawFx(g);
    for (const b of g.balls) {
      (b.trail || []).forEach(([x, y], i) => { cx.globalAlpha = i / b.trail.length * .3; cx.fillStyle = P.sk; cx.beginPath(); cx.arc(x, y, R * i / b.trail.length, 0, 7); cx.fill(); }); cx.globalAlpha = 1;
      const chrome = cx.createRadialGradient(b.x - 3, b.y - 4, 1, b.x, b.y, R + 1); chrome.addColorStop(0, '#ffffff'); chrome.addColorStop(.5, P.ink); chrome.addColorStop(1, P.mut);
      cx.fillStyle = 'rgba(0,0,0,.35)'; cx.beginPath(); cx.arc(b.x + 3, b.y + 5, R, 0, 7); cx.fill();
      cx.fillStyle = chrome; cx.beginPath(); cx.arc(b.x, b.y, R, 0, 7); cx.fill();
    }
    if (g.mult > 1) text('x' + g.mult, 60, 70, 22, P.gn, 'center', 900);
    if (g.tilt > .3) { cx.fillStyle = P.ln; cx.fillRect(W - 140, 44, 100, 8); cx.fillStyle = g.tilted ? P.rd : P.or; cx.fillRect(W - 140, 44, 100 * Math.min(1, g.tilt), 8); text(g.tilted ? 'TILT' : 'TILT METER', W - 150, 48, 11, g.tilted ? P.rd : P.mut, 'right', 900); }
    cx.lineCap = 'butt';
    vignette(); hud(g); drawMsg(g);
  };
  return g;
}


// ===================================================== Steel Toe Sam (a platformer)
// The level is made from a seed, piece by piece, with rules that keep it beatable: gaps of 2 or 3 tiles, steps of
// at most 2, spikes of at most 2 on flat ground, platforms no higher than a jump.
const T = 40, ROWS_S = 15;
function seeded(n) { let a = n * 2654435761 >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function makeLevel(n) {
  const r = seeded(n + 7), ri = (a, b) => a + Math.floor(r() * (b - a + 1)), cols = 120 + n * 25;
  const g = Array.from({ length: ROWS_S }, () => Array(cols).fill('.'));
  const ground = (x, top) => { for (let y = top; y < ROWS_S; y++) g[y][x] = '#'; };
  let x = 0, top = 12, lastGap = true, cp = null; const items = [], movers = [];
  for (; x < 10; x++) ground(x, top);
  while (x < cols - 16) {
    const kind = r();
    if (kind < .18 && !lastGap) {
      if (n > 1 && r() < .4) { const gw = ri(5, 7); movers.push({ x0: x * T, x1: (x + gw - 3) * T, y: top * T, w: 3 * T, sp: 70 + Math.min(60, n * 6), ph: r() }); x += gw; }   // a wide gap with a crane platform across it
      else x += ri(2, 3);
      lastGap = true; continue;
    }                       // a gap
    const afterGap = lastGap; lastGap = false;
    if (kind < .32) { let nt = Math.max(9, Math.min(12, top + ri(-2, 2))); if (afterGap) nt = Math.max(nt, top); /* never land a jump on higher ground */ top = nt; for (let i = ri(3, 6); i > 0; i--) ground(x++, top); continue; }   // a step
    const len = ri(5, 9), start = x;
    for (let i = 0; i < len; i++) ground(x++, top);
    if (!cp && x > cols / 2) { cp = { x: (start + 1) * T, y: (top - 1) * T }; g[top - 1][start + 1] = 'C'; continue; }   // the checkpoint, halfway
    if (kind < .5) {                                                                                  // a platform with bolts, maybe a crate
      const py = top - ri(3, 4), px = start + 1, pl = Math.min(len - 2, ri(3, 5));
      for (let i = 0; i < pl; i++) { g[py][px + i] = '='; if (py - 1 >= 0) g[py - 1][px + i] = 'o'; }
      if (r() < .6) g[py][px + ri(0, pl - 1)] = '?';
    } else if (kind < .7) { const q = r(), t = n > 1 && q < .22 ? 'jack' : n > 2 && q < .4 ? 'bird' : q < .75 ? 'vac' : 'screw'; items.push({ t, x: (start + len - 2) * T, y: t === 'bird' ? (top - 5) * T : (top - 1) * T }); for (let i = start + 1; i < start + 4; i++) g[top - 3][i] = 'o'; }
    else if (kind < .82) { const sx = start + ri(2, Math.max(2, len - 3)); g[top - 1][sx] = '^'; if (r() < .5 && sx + 1 < start + len - 1) g[top - 1][sx + 1] = '^'; }
    else { for (let i = 0; i < 3; i++) g[top - 4][start + 2 + i] = i === 1 ? '?' : '='; }
  }
  for (; x < cols; x++) ground(x, top);
  const flag = cols - 6; g[top - 1][flag] = 'F';
  return { g, cols, items, movers, cp, flagX: flag * T, startY: (12 - 1) * T };
}
const SAM_SCENES = ['The warehouse', 'The paint booth', 'The yard, night shift'];
const SAM_HURT = ['Wear your steel toes.', "That's going in the incident log.", 'Sam needs a minute.', 'OSHA has entered the chat.', 'Walk it off, Sam.'];
function sam() {
  const g = { id: 'sam', title: 'STEEL TOE SAM', howto: 'Run to the punch clock before quitting time. Stomp the shop vacs.', score: 0, lives: 3, level: 1, ready: true, bolts: 0, stomps: 0, chain: 0,
    tips: ['Hold jump to jump higher. Stomp again before you land for double points.', 'Hit PO crates from below. A hard hat saves you once. The flag halfway is a checkpoint.'],
    controls: [[['←', '→'], 'run'], [['↑', 'Space'], 'jump (hold for higher)'], [['P'], 'pause'], [['Esc'], 'close']] };
  const solid = c => c === '#' || c === '=' || c === '?' || c === 'x';
  g.load = () => { const L = makeLevel(g.level); g.L = L; g.check = null; g.mobs = L.items.map(m => ({ ...m, vx: m.t === 'vac' ? -60 : m.t === 'jack' ? -50 : m.t === 'bird' ? -80 : -130, y0: m.y, w: m.t === 'jack' ? 44 : 34, h: m.t === 'vac' ? 30 : m.t === 'jack' ? 32 : 26, alive: true, cool: 0 }));
    g.movers = L.movers.map(m => ({ ...m, x: m.x0 + (m.x1 - m.x0) * m.ph, dir: 1, dx: 0 })); g.pops = []; g.time = 150; g.card = { t: 2.4, s: 'LEVEL ' + g.level + '  ·  ' + SAM_SCENES[(g.level - 1) % 3].toUpperCase() }; g.spawn(); };
  g.stats = () => ['Level ' + g.level + ': ' + SAM_SCENES[(g.level - 1) % 3], 'Bolts ' + g.bolts + '  ·  Stomps ' + g.stomps];
  g.spawn = () => { g.sq = 0; g.chain = 0; g.p = { x: g.check ? g.check.x : 2 * T, y: g.check ? g.check.y - 40 : g.L.startY - 40, vx: 0, vy: 0, w: 24, h: 36, ground: false, coyote: 0, buf: 0, face: 1, hat: g.p ? g.p.hat : false, hurt: 0, run: 0 }; g.cam = 0; g.dead = 0; };
  g.load();
  const tile = (tx, ty) => (ty < 0 || ty >= ROWS_S || tx < 0 || tx >= g.L.cols) ? (ty >= ROWS_S ? '.' : '#') : g.L.g[ty][tx];
  const hit = (o, ax) => {       // move o along one axis and stop it at solid tiles
    const x0 = Math.floor(o.x / T), x1 = Math.floor((o.x + o.w - 1) / T), y0 = Math.floor(o.y / T), y1 = Math.floor((o.y + o.h - 1) / T);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      if (!solid(tile(tx, ty))) continue;
      if (ax === 'x') { if (o.vx > 0) o.x = tx * T - o.w; else if (o.vx < 0) o.x = (tx + 1) * T; o.vx = 0; return 'x'; }
      if (o.vy > 0) { o.y = ty * T - o.h; o.vy = 0; return 'down'; }
      if (o.vy < 0) { o.y = (ty + 1) * T; o.vy = 0; return { up: true, tx, ty }; }
    }
    return null;
  };
  const hurt = (why, fatal) => {
    const p = g.p; if (p.hurt > 0 || g.dead) return;
    if (p.hat && !fatal) { p.hat = false; p.hurt = 1.5; sfx('hit'); say(g, 'Lost the hard hat. Still got the steel toes.', 1.6); return; }
    sfx('hit'); freeze(g, .12);
    g.lives--; g.dead = 1.4; g.shake = 10; burst(g, p.x + p.w / 2, p.y + p.h / 2, P.or, 20, 280, .9, 4, 600); say(g, why || pick(SAM_HURT), 2); if (g.lives <= 0) end(g, 'SENT HOME EARLY');
  };
  g.key = (k, down) => { if (k === 'up' || k === 'action') g.p.buf = .12; };
  g.update = dt => {
    if (g.ready || g.over) return;
    if (g.card) { g.card.t -= dt; if (g.card.t <= 0) g.card = null; }
    for (const m of g.movers) { const nx = m.x + m.dir * m.sp * dt; m.dx = Math.max(m.x0, Math.min(m.x1, nx)) - m.x; m.x += m.dx; if (m.x <= m.x0 || m.x >= m.x1) m.dir = -m.dir; }
    if (g.clear > 0) { g.clear -= dt; if (g.clear <= 0) g.load(); return; }
    if (g.dead > 0) { g.dead -= dt; if (g.dead <= 0 && !g.over) g.spawn(); return; }
    const p = g.p, run = keys.left ? -1 : keys.right ? 1 : 0, max = p.coffee > 0 ? 420 : 300, jumpHeld = keys.up || keys.action;
    g.time -= dt; if (g.time <= 0) { g.time = 150; hurt('Quitting time. Sam missed the punch clock.', true); }
    p.coffee = Math.max(0, (p.coffee || 0) - dt); p.hurt = Math.max(0, p.hurt - dt);
    const acc = p.ground ? 2600 : 1600;
    if (run) { p.vx += run * acc * dt; p.face = run; } else { const f = (p.ground ? 2600 : 600) * dt; p.vx = Math.abs(p.vx) <= f ? 0 : p.vx - Math.sign(p.vx) * f; }
    p.vx = Math.max(-max, Math.min(max, p.vx));
    p.coyote = p.ground ? .09 : p.coyote - dt; p.buf -= dt;
    if (p.buf > 0 && p.coyote > 0) { sfx('jump'); p.vy = -760; p.buf = 0; p.coyote = 0; p.ground = false; g.sq = -.16; burst(g, p.x + p.w / 2, p.y + p.h, P.mut, 6, 100, .3, 3, 0); }
    p.vy += (p.vy < 0 && jumpHeld ? 1350 : 2300) * dt; p.vy = Math.min(p.vy, 900);
    p.x += p.vx * dt; hit(p, 'x'); if (p.x < 0) { p.x = 0; p.vx = 0; }
    const wasUp = !p.ground, fall = p.vy, foot0 = p.y + p.h;
    p.y += p.vy * dt; const h2 = hit(p, 'y'); p.ground = h2 === 'down';
    // crane platforms: land on them from above, and ride along
    for (const m of g.movers) if (p.vy >= 0 && foot0 <= m.y + 4 && p.y + p.h >= m.y && p.x + p.w > m.x + 2 && p.x < m.x + m.w - 2) { p.y = m.y - p.h; p.vy = 0; p.ground = true; p.x += m.dx; }
    if (p.ground) g.chain = 0;
    if (p.ground && wasUp && fall > 300) { sfx('thud'); g.sq = .16; burst(g, p.x + p.w / 2, p.y + p.h, P.mut, 8, 120, .4, 4, 0); }
    g.sq = Math.max(0, g.sq - dt);
    if (p.ground && Math.abs(p.vx) > 250 && Math.random() < dt * 14) fxOf(g).push({ x: p.x + p.w / 2 - p.face * 8, y: p.y + p.h - 2, vx: -p.face * rnd(20, 60), vy: rnd(-40, -10), t: .4, life: .4, color: P.mut, size: rnd(3, 5), grav: 0 });
    if (h2 && h2.up && tile(h2.tx, h2.ty) === '?') {                      // a crate hit from below: a bolt, a hard hat or a coffee
      sfx('bounce'); g.L.g[h2.ty][h2.tx] = 'x'; g.bump = { tx: h2.tx, ty: h2.ty, t: .15 }; burst(g, h2.tx * T + T / 2, h2.ty * T + T, P.or, 8, 160, .4, 3, 600); const roll = Math.random();
      g.pops.push({ x: h2.tx * T + 8, y: h2.ty * T - 30, vy: -260, kind: roll < .2 && !p.hat ? 'hat' : roll < .35 ? 'coffee' : 'bolt', t: 0 });
    }
    p.run += Math.abs(p.vx) * dt;
    // bolts, spikes and the punch clock, from the tiles Sam overlaps
    for (let ty = Math.floor(p.y / T); ty <= Math.floor((p.y + p.h - 1) / T); ty++) for (let tx = Math.floor(p.x / T); tx <= Math.floor((p.x + p.w - 1) / T); tx++) {
      const c = tile(tx, ty);
      if (c === 'C' && !g.check) { g.check = g.L.cp; sfx('power'); float(g, tx * T + 20, ty * T - 10, 'CHECKPOINT', P.gn, 20); burst(g, tx * T + 20, ty * T, P.gn, 16, 200, .8, 4, 300); }
      if (c === 'o') { sfx('coin'); g.L.g[ty][tx] = '.'; g.score += 10; burst(g, tx * T + 20, ty * T + 20, P.or, 6, 140, .35, 3); if (++g.bolts % 100 === 0) { g.lives++; say(g, '100 bolts. Extra life. Do not ask how.', 1.6); } }
      if (c === '^' && p.y + p.h > ty * T + 18) hurt(pick(['Sharp scrap. Should have been in the bin.', 'Deburr your scrap, people.']));
    }
    if (p.x + p.w > g.L.flagX && !g.dead) { const bonus = Math.ceil(g.time) * 5; g.score += 1000 + bonus; g.tally = { base: 1000, bonus }; g.level++; sfx('win'); say(g, pick(['Clocked out. See you tomorrow.', 'Punched out on time. A miracle.', 'Overtime avoided.']), 2.4); for (let k = 0; k < 4; k++) burst(g, p.x + rnd(-80, 80), p.y - rnd(0, 120), pick([P.or, P.gn, P.sk, P.li]), 14, 240, 1.2, 4, 300); g.clear = 2.2; return; }
    if (p.y > ROWS_S * T + 60) return hurt('Fell in the pit. The pit was not on the drawing.', true);
    for (const o of g.pops) {
      o.t += dt; if (o.kind === 'bolt') { o.vy += 900 * dt; o.y += o.vy * dt; if (o.t > .5) { o.gone = true; g.score += 10; g.bolts++; sfx('coin'); float(g, o.x + 12, o.y, '+10', P.or, 14); } continue; }
      o.vy = Math.min(o.vy + 900 * dt, 400); o.y += o.vy * dt; const tb = Math.floor((o.y + 24) / T), tx2 = Math.floor((o.x + 12) / T); if (solid(tile(tx2, tb))) { o.y = tb * T - 24; o.vy = 0; }
      if (Math.abs(o.x + 12 - (p.x + p.w / 2)) < 24 && Math.abs(o.y + 12 - (p.y + p.h / 2)) < 30) { o.gone = true; sfx('power'); float(g, o.x + 12, o.y, o.kind === 'hat' ? 'HARD HAT' : 'COFFEE!', P.gn); if (o.kind === 'hat') { p.hat = true; say(g, 'Hard hat on. One free mistake.', 1.6); } else { p.coffee = 8; say(g, 'Coffee! Sam is unstoppable. For 8 seconds.', 1.6); } }
    }
    g.pops = g.pops.filter(o => !o.gone);
    for (const m of g.mobs) {
      if (!m.alive) continue;
      if (Math.abs(m.x - p.x) > W * 1.2) continue;                     // asleep until Sam is near
      m.cool = Math.max(0, m.cool - dt);
      if (m.t === 'bird') {                                            // the shop pigeon: bobs along, then dives at Sam and climbs back
        if (m.dive) { m.x += m.dive.vx * dt; m.y += m.dive.vy * dt; m.dive.t -= dt; if (m.dive.t <= 0) { m.dive = null; m.cool = 1.6; } }
        else { m.x += m.vx * dt; m.y += (m.y0 + Math.sin(now() * 3 + m.x * .01) * 14 - m.y) * Math.min(1, dt * 3);
          if (!m.cool && Math.abs(p.x - m.x) < 220 && p.y > m.y) { const dx = p.x - m.x, dy = p.y - m.y, d = Math.hypot(dx, dy) || 1; m.dive = { vx: dx / d * 320, vy: dy / d * 320, t: .7 }; m.vx = Math.sign(dx) * 80 || m.vx; sfx('flap'); } }
        if (!m.dive && m.y > m.y0) m.y -= 120 * dt;
      } else {
        if (m.t === 'jack') {                                          // the pallet jack: rolls slowly, then charges when Sam is level with it
          if (m.charge > 0) { m.charge -= dt; if (m.charge <= 0) { m.vx = Math.sign(m.vx) * 50; m.cool = 1.2; } }
          else if (!m.cool && Math.abs(p.y + p.h - (m.y + m.h)) < 30 && Math.abs(p.x - m.x) < 320 && Math.sign(p.x - m.x) === Math.sign(m.vx)) { m.charge = 1.4; m.vx = Math.sign(m.vx) * 330; sfx('siren'); }
        }
        m.vy = (m.vy || 0) + 2000 * dt; const pv = m.vx; m.x += m.vx * dt; if (hit(m, 'x')) { m.vx = -pv; if (m.charge > 0) { m.charge = 0; m.vx = Math.sign(m.vx) * 50; m.cool = 1; g.shake = 4; sfx('thud'); } }
        m.y += m.vy * dt; const mh = hit(m, 'y');
        if ((m.t === 'vac' || m.t === 'jack') && mh === 'down') { const ahead = Math.floor((m.vx > 0 ? m.x + m.w + 2 : m.x - 2) / T), below = Math.floor((m.y + m.h + 2) / T); if (!solid(tile(ahead, below))) { m.vx = -m.vx; if (m.charge > 0) m.charge = 0; } }
        if (m.y > ROWS_S * T + 100) m.alive = false;
      }
      if (p.x < m.x + m.w && p.x + p.w > m.x && p.y < m.y + m.h && p.y + p.h > m.y) {
        if (p.vy > 60 && p.y + p.h - m.y < 22) {
          const pts = (m.t === 'jack' ? 200 : m.t === 'bird' ? 150 : 100) * Math.pow(2, g.chain); g.chain = Math.min(g.chain + 1, 4); g.stomps++;
          m.alive = false; burst(g, m.x + m.w / 2, m.y + m.h / 2, m.t === 'vac' ? P.rd : m.t === 'bird' ? P.ink : P.mut, 16, 240, .6, 5, 700); g.shake = 4; freeze(g, .05); sfx(g.chain > 1 ? 'coin' : 'thud');
          float(g, m.x + m.w / 2, m.y - 10, '+' + pts + (g.chain > 1 ? '  x' + Math.pow(2, g.chain - 1) : ''), g.chain > 1 ? P.gn : P.or, g.chain > 1 ? 22 : 18);
          p.vy = jumpHeld ? -720 : -460; g.score += pts;
          if (Math.random() < .3) say(g, pick(m.t === 'bird' ? ['Pigeon: relocated.', 'No birds in the shop. Rule 4.'] : m.t === 'jack' ? ['Pallet jack: parked.', 'Who left that running?'] : ['Shop vac: emptied.', 'Screw: tightened.', 'Stomped. Very professional.']), 1.2);
        }
        else hurt(m.t === 'vac' ? 'Sucked up by the shop vac.' : m.t === 'jack' ? 'Run over by a pallet jack. Again.' : m.t === 'bird' ? 'The shop pigeon got you.' : 'Tripped on a loose screw.');
      }
    }
    const want = Math.max(0, Math.min(g.L.cols * T - W, p.x - W * .4 + p.face * 40)); g.cam += (want - g.cam) * Math.min(1, dt * 6);
    if (g.bump) { g.bump.t -= dt; if (g.bump.t <= 0) g.bump = null; }
  };
  g.draw = () => {
    const cam = g.cam, t = now();
    const sky = cx.createLinearGradient(0, 34, 0, H); sky.addColorStop(0, P.bg); sky.addColorStop(1, P.card); cx.fillStyle = sky; cx.fillRect(0, 34, W, H - 34);
    cx.save(); cx.beginPath(); cx.rect(0, 34, W, H - 34); cx.clip();
    const scene = (g.level - 1) % 3;
    if (scene === 0) {
      // three depths: high windows with light coming through, far racking, near columns
        for (let i = -1; i < 6; i++) { const x = i * 220 - (cam * .1) % 220; const lw = cx.createLinearGradient(x, 60, x + 60, 300); lw.addColorStop(0, 'rgba(255,240,200,.12)'); lw.addColorStop(1, 'rgba(255,240,200,0)'); cx.fillStyle = lw; cx.beginPath(); cx.moveTo(x + 40, 60); cx.lineTo(x + 120, 60); cx.lineTo(x + 200, 420); cx.lineTo(x + 60, 420); cx.fill(); cx.fillStyle = P.ln; cx.fillRect(x + 40, 56, 80, 6); }
      for (let i = -1; i < 8; i++) { const sx = i * 160 - (cam * .3) % 160; cx.fillStyle = P.pn; cx.fillRect(sx, 150, 110, 300); cx.fillStyle = P.ln; for (let k = 0; k < 4; k++) cx.fillRect(sx, 170 + k * 70, 110, 6); cx.fillStyle = P.card; for (let k = 0; k < 4; k++) for (let b = 0; b < 3; b++) cx.fillRect(sx + 8 + b * 34, 146 + k * 70, 26, 22); }
      cx.fillStyle = P.ln; cx.globalAlpha = .6; for (let i = -1; i < 4; i++) { const x = i * 400 - (cam * .6) % 400; cx.fillRect(x, 34, 24, H - 34); cx.fillRect(x - 6, 34, 36, 12); } cx.globalAlpha = 1;
    } else if (scene === 1) {
      // the paint booth: a powder-coat line overhead with parts swinging on hooks, booth lights, and a haze of overspray
      const haze = cx.createLinearGradient(0, 34, 0, H); haze.addColorStop(0, P.card); haze.addColorStop(1, P.pn); cx.fillStyle = haze; cx.fillRect(0, 34, W, H - 34);
      cx.fillStyle = P.li; cx.globalAlpha = .08; cx.fillRect(0, 34, W, H - 34); cx.globalAlpha = 1;
      for (let i = -1; i < 7; i++) { const x = i * 180 - (cam * .12) % 180; cx.fillStyle = '#fff7e0'; cx.globalAlpha = .18; cx.fillRect(x + 20, 44, 120, 8); cx.globalAlpha = .05; cx.beginPath(); cx.moveTo(x + 20, 52); cx.lineTo(x + 140, 52); cx.lineTo(x + 170, 380); cx.lineTo(x - 10, 380); cx.fill(); cx.globalAlpha = 1; }
      const rail = 96, off = (cam * .35 + t * 30) % 90;
      cx.strokeStyle = P.ln; cx.lineWidth = 6; cx.beginPath(); cx.moveTo(0, rail); cx.lineTo(W, rail); cx.stroke();
      for (let x = -off; x < W + 90; x += 90) { const sw = Math.sin(t * 1.6 + x * .02) * .12; cx.save(); cx.translate(x, rail); cx.rotate(sw); cx.strokeStyle = P.mut; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(0, 46); cx.stroke(); cx.fillStyle = [P.li, P.sk, P.or, P.gn][Math.floor((x + off + cam * .35) / 90) & 3]; cx.globalAlpha = .55; cx.fillRect(-16, 46, 32, 40); cx.fillRect(-22, 46, 44, 8); cx.globalAlpha = 1; cx.restore(); }
      for (let k = 0; k < 18; k++) { const mx = (k * 137 + t * 12 * (1 + k % 3) - cam * .5) % (W + 60), my = 120 + (k * 71) % 380 + Math.sin(t + k) * 10; cx.fillStyle = P.li; cx.globalAlpha = .07; cx.beginPath(); cx.arc((mx + W + 60) % (W + 60) - 30, my, 18 + k % 4 * 6, 0, 7); cx.fill(); } cx.globalAlpha = 1;
      cx.fillStyle = P.ln; cx.globalAlpha = .6; for (let i = -1; i < 4; i++) { const x = i * 400 - (cam * .6) % 400; cx.fillRect(x, 34, 18, H - 34); } cx.globalAlpha = 1;
    } else {
      // the yard at night: stars, a moon, a chain-link fence, steel stacked in the yard, floodlights
      cx.fillStyle = P.bg; cx.fillRect(0, 34, W, H - 34);
      for (let k = 0; k < 70; k++) { const sx = ((k * 211) % 1600 - cam * .05) % W, sy = 40 + (k * 97) % 260; cx.fillStyle = P.ink; cx.globalAlpha = .25 + (Math.sin(t * 2 + k) + 1) * .25; cx.fillRect((sx + W) % W, sy, 2, 2); } cx.globalAlpha = 1;
      const mx = 620 - (cam * .03) % 900; cx.fillStyle = '#f4efd8'; cx.shadowColor = '#f4efd8'; cx.shadowBlur = 30; cx.beginPath(); cx.arc(mx, 110, 30, 0, 7); cx.fill(); cx.shadowBlur = 0; cx.fillStyle = P.bg; cx.beginPath(); cx.arc(mx + 12, 102, 26, 0, 7); cx.fill();
      for (let i = -1; i < 8; i++) { const x = i * 170 - (cam * .2) % 170; cx.fillStyle = P.pn; cx.fillRect(x, 300, 150, 200); cx.fillStyle = P.ln; for (let k = 0; k < 5; k++) { cx.beginPath(); cx.arc(x + 20 + k * 28, 290, 12, 0, 7); cx.fill(); } }
      cx.strokeStyle = P.ln; cx.lineWidth = 1; cx.globalAlpha = .5; const fo = (cam * .4) % 24; for (let x = -fo - 24; x < W + 240; x += 24) { cx.beginPath(); cx.moveTo(x, 260); cx.lineTo(x + 200, 460); cx.moveTo(x + 200, 260); cx.lineTo(x, 460); cx.stroke(); } cx.globalAlpha = 1;
      cx.fillStyle = P.ln; cx.fillRect(0, 256, W, 4);
      for (let i = -1; i < 4; i++) { const x = i * 360 - (cam * .6) % 360; cx.fillStyle = P.ln; cx.fillRect(x, 120, 8, H - 120); cx.fillRect(x - 14, 116, 36, 10); const beam = cx.createLinearGradient(x, 126, x, 560); beam.addColorStop(0, 'rgba(255,245,200,.22)'); beam.addColorStop(1, 'rgba(255,245,200,0)'); cx.fillStyle = beam; cx.beginPath(); cx.moveTo(x - 10, 126); cx.lineTo(x + 18, 126); cx.lineTo(x + 140, 560); cx.lineTo(x - 130, 560); cx.fill(); }
    }
    const t0 = Math.floor(cam / T), t1 = t0 + Math.ceil(W / T) + 1;
    for (let ty = 0; ty < ROWS_S; ty++) for (let tx = t0; tx <= t1; tx++) {
      const c = tile(tx, ty), X = Math.round(tx * T - cam), Y = ty * T, bump = g.bump && g.bump.tx === tx && g.bump.ty === ty ? -Math.sin(g.bump.t / .15 * Math.PI) * 8 : 0;
      if (c === '#') {
        cx.fillStyle = P.ln; cx.fillRect(X, Y, T, T);
        cx.strokeStyle = P.pn; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(X, Y + T / 2); cx.lineTo(X + T, Y + T / 2); cx.moveTo(X + (ty % 2 ? T / 2 : 0) + 1, Y); cx.lineTo(X + (ty % 2 ? T / 2 : 0) + 1, Y + T / 2); cx.moveTo(X + (ty % 2 ? 0 : T / 2) + 1, Y + T / 2); cx.lineTo(X + (ty % 2 ? 0 : T / 2) + 1, Y + T); cx.stroke();
        if (tile(tx, ty - 1) !== '#') { cx.fillStyle = P.sk; cx.fillRect(X, Y, T, 6); cx.fillStyle = 'rgba(255,255,255,.25)'; cx.fillRect(X, Y, T, 2); cx.fillStyle = 'rgba(0,0,0,.25)'; cx.fillRect(X, Y + 6, T, 4); }
      }
      else if (c === '=') { cx.fillStyle = 'rgba(0,0,0,.3)'; cx.fillRect(X + 3, Y + T, T, 6); cx.fillStyle = P.sk; cx.fillRect(X, Y, T, 7); cx.fillRect(X, Y + T - 7, T, 7); cx.fillRect(X + T / 2 - 3, Y, 6, T); cx.fillStyle = P.bg; cx.beginPath(); cx.arc(X + 8, Y + 3.5, 1.6, 0, 7); cx.arc(X + T - 8, Y + 3.5, 1.6, 0, 7); cx.fill(); }
      else if (c === '?' || c === 'x') {
        const YY = Y + bump;
        cx.fillStyle = 'rgba(0,0,0,.3)'; cx.fillRect(X + 5, YY + 6, T - 4, T - 4);
        cx.fillStyle = c === '?' ? P.or : P.ln; cx.fillRect(X + 2, YY + 2, T - 4, T - 4);
        if (c === '?') { cx.fillStyle = 'rgba(255,255,255,.25)'; cx.fillRect(X + 2, YY + 2, T - 4, 5); cx.strokeStyle = 'rgba(0,0,0,.3)'; cx.lineWidth = 2; cx.strokeRect(X + 5, YY + 5, T - 10, T - 10); const pulse = .75 + Math.sin(t * 5 + tx) * .25; cx.globalAlpha = pulse; text('PO', X + T / 2, YY + T / 2 + 1, 15, P.bg, 'center', 900); cx.globalAlpha = 1; }
      }
      else if (c === 'o') { const sx = Math.abs(Math.cos(t * 3 + tx * .7)); cx.save(); cx.translate(X + 20, Y + 20 + Math.sin(t * 4 + tx) * 2); cx.scale(Math.max(.15, sx), 1); cx.fillStyle = P.or; cx.strokeStyle = '#ffd27a'; cx.lineWidth = 2; cx.beginPath(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; cx.lineTo(Math.cos(a) * 9, Math.sin(a) * 9); } cx.closePath(); cx.fill(); cx.stroke(); cx.fillStyle = P.bg; cx.beginPath(); cx.arc(0, 0, 3.5, 0, 7); cx.fill(); cx.restore(); }
      else if (c === '^') { for (let k = 0; k < 3; k++) { const sg = cx.createLinearGradient(X + k * 13, Y + 14, X + k * 13 + 13, Y + T); sg.addColorStop(0, P.ink); sg.addColorStop(1, P.mut); cx.fillStyle = sg; cx.beginPath(); cx.moveTo(X + k * 13 + 1, Y + T); cx.lineTo(X + k * 13 + 7, Y + 14); cx.lineTo(X + k * 13 + 13, Y + T); cx.fill(); } }
      else if (c === 'C') { const up = g.check; cx.fillStyle = P.mut; cx.fillRect(X + 18, Y - 30, 4, 70); cx.fillStyle = up ? P.gn : P.ln; const wv = Math.sin(t * 6) * 3; cx.beginPath(); cx.moveTo(X + 22, Y - 30); cx.lineTo(X + 46, Y - 22 + wv); cx.lineTo(X + 22, Y - 12); cx.fill(); if (!up) { cx.globalAlpha = .5 + Math.sin(t * 4) * .3; text('CHECKPOINT', X + 20, Y - 42, 11, P.mut, 'center', 800); cx.globalAlpha = 1; } }
      else if (c === 'F') { cx.fillStyle = 'rgba(0,0,0,.3)'; cx.fillRect(X + 10, Y - 36, 28, 80); cx.fillStyle = P.li; cx.fillRect(X + 6, Y - 40, 28, 80); cx.fillStyle = P.bg; cx.beginPath(); cx.arc(X + 20, Y - 20, 10, 0, 7); cx.fill(); cx.strokeStyle = P.li; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(X + 20, Y - 20); cx.lineTo(X + 20 + Math.sin(t * 2) * 7, Y - 20 - Math.cos(t * 2) * 7); cx.moveTo(X + 20, Y - 20); cx.lineTo(X + 25, Y - 20); cx.stroke(); cx.globalAlpha = .6 + Math.sin(t * 4) * .4; text('PUNCH OUT', X + 20, Y - 52, 12, P.li, 'center', 800); cx.globalAlpha = 1; }
    }
    for (const o of g.pops) { const X = o.x - cam; if (o.kind === 'bolt') { cx.strokeStyle = P.or; cx.lineWidth = 3; cx.beginPath(); cx.arc(X + 12, o.y + 12, 8, 0, 7); cx.stroke(); } else if (o.kind === 'hat') { cx.fillStyle = '#ffd23f'; cx.shadowColor = '#ffd23f'; cx.shadowBlur = 10; cx.beginPath(); cx.arc(X + 12, o.y + 18, 12, Math.PI, 0); cx.fill(); cx.fillRect(X - 2, o.y + 17, 28, 4); cx.shadowBlur = 0; } else { cx.fillStyle = P.ink; cx.fillRect(X + 3, o.y + 4, 16, 20); cx.strokeStyle = P.ink; cx.lineWidth = 3; cx.beginPath(); cx.arc(X + 20, o.y + 14, 5, -1.5, 1.5); cx.stroke(); cx.strokeStyle = P.mut; cx.lineWidth = 2; for (const dx of [7, 13]) { cx.beginPath(); cx.moveTo(X + dx, o.y); cx.quadraticCurveTo(X + dx + 4, o.y - 5 + Math.sin(t * 6) * 2, X + dx, o.y - 10); cx.stroke(); } } }
    for (const m of g.mobs) {
      if (!m.alive) continue; const X = m.x - cam;
      cx.fillStyle = 'rgba(0,0,0,.3)'; cx.beginPath(); cx.ellipse(X + m.w / 2, m.y + m.h, m.w / 2, 4, 0, 0, 7); cx.fill();
      if (m.t === 'jack') {
        const d = Math.sign(m.vx) || -1, hot = m.charge > 0;
        cx.save(); cx.translate(X + m.w / 2, m.y); cx.scale(d, 1);
        cx.fillStyle = hot ? P.rd : P.or; cx.fillRect(-22, 14, 30, 14); cx.fillStyle = 'rgba(255,255,255,.2)'; cx.fillRect(-22, 14, 30, 3);
        cx.fillStyle = '#9aa0aa'; cx.fillRect(8, 22, 18, 5);                                        // the forks
        cx.strokeStyle = P.ink; cx.lineWidth = 3; cx.beginPath(); cx.moveTo(-18, 14); cx.lineTo(-26, -2); cx.lineTo(-20, -6); cx.stroke();   // the handle
        cx.fillStyle = '#1e1e1e'; cx.beginPath(); cx.arc(-14, 30, 4, 0, 7); cx.arc(20, 30, 3, 0, 7); cx.fill();
        if (hot) { cx.fillStyle = Math.floor(t * 10) % 2 ? P.rd : P.sk; cx.beginPath(); cx.arc(-8, 10, 4, 0, 7); cx.fill(); for (let k = 0; k < 3; k++) { cx.fillStyle = P.mut; cx.globalAlpha = .5; cx.fillRect(-34 - k * 10, 18 + k * 3, 6, 2); } cx.globalAlpha = 1; }
        cx.restore(); continue;
      }
      if (m.t === 'bird') {
        const d = Math.sign(m.dive ? m.dive.vx : m.vx) || -1, flap = Math.sin(t * (m.dive ? 8 : 18)) * 10;
        cx.save(); cx.translate(X + m.w / 2, m.y + m.h / 2); cx.scale(d, 1); if (m.dive) cx.rotate(.5);
        cx.fillStyle = '#8a8f9c'; cx.beginPath(); cx.ellipse(0, 0, 15, 10, 0, 0, 7); cx.fill();
        cx.fillStyle = '#6a6f7c'; cx.beginPath(); cx.moveTo(-4, -2); cx.lineTo(-14, -6 - flap); cx.lineTo(6, -2); cx.fill();
        cx.fillStyle = '#5b8f7a'; cx.beginPath(); cx.arc(11, -6, 7, 0, 7); cx.fill();
        cx.fillStyle = P.or; cx.beginPath(); cx.moveTo(17, -6); cx.lineTo(23, -4); cx.lineTo(17, -3); cx.fill();
        cx.fillStyle = P.bg; cx.fillRect(12, -9, 2.5, 2.5);
        cx.restore(); continue;
      }
      if (m.t === 'vac') {
        const wob = Math.sin(t * 10 + m.x * .05) * 1.5;
        cx.fillStyle = P.rd; cx.beginPath(); cx.roundRect(X, m.y + 6 + wob, m.w, m.h - 6 - wob, 6); cx.fill(); cx.fillStyle = 'rgba(255,255,255,.2)'; cx.fillRect(X + 3, m.y + 8 + wob, m.w - 6, 4);
        cx.fillStyle = P.bg; cx.fillRect(X + 6, m.y + 12 + wob, 8, 6); cx.fillRect(X + 20, m.y + 12 + wob, 8, 6);
        cx.fillStyle = P.ink; cx.fillRect(X + (m.vx > 0 ? 10 : 7), m.y + 14 + wob, 3, 3); cx.fillRect(X + (m.vx > 0 ? 24 : 21), m.y + 14 + wob, 3, 3);
        cx.fillStyle = '#1e1e1e'; cx.beginPath(); cx.arc(X + 6, m.y + m.h, 4, 0, 7); cx.arc(X + m.w - 6, m.y + m.h, 4, 0, 7); cx.fill();
        cx.strokeStyle = P.mut; cx.lineWidth = 4; cx.beginPath(); cx.moveTo(X + m.w / 2, m.y + 6); cx.quadraticCurveTo(X + m.w / 2 + 20 * Math.sign(m.vx), m.y - 14 + wob * 2, X + m.w / 2 + 26 * Math.sign(m.vx), m.y + 4); cx.stroke();
      }
      else { cx.save(); cx.translate(X + 13, m.y + 13); cx.rotate(m.x / 13); const sg = cx.createRadialGradient(-4, -4, 1, 0, 0, 13); sg.addColorStop(0, P.ink); sg.addColorStop(1, P.mut); cx.fillStyle = sg; cx.beginPath(); cx.arc(0, 0, 13, 0, 7); cx.fill(); cx.fillStyle = P.bg; cx.fillRect(-10, -2, 20, 4); cx.restore(); }
    }
    for (const m of g.movers) {   // crane platforms: a plate on two chains from a trolley on the rail above
      const X = m.x - cam;
      cx.strokeStyle = P.ln; cx.lineWidth = 6; cx.beginPath(); cx.moveTo(m.x0 - cam - 10, 60); cx.lineTo(m.x1 + m.w - cam + 10, 60); cx.stroke();
      cx.fillStyle = P.mut; cx.fillRect(X + m.w / 2 - 14, 54, 28, 12);
      cx.strokeStyle = P.mut; cx.lineWidth = 2; cx.setLineDash([4, 3]); cx.beginPath(); cx.moveTo(X + m.w / 2, 66); cx.lineTo(X + 10, m.y); cx.moveTo(X + m.w / 2, 66); cx.lineTo(X + m.w - 10, m.y); cx.stroke(); cx.setLineDash([]);
      cx.fillStyle = 'rgba(0,0,0,.3)'; cx.fillRect(X + 4, m.y + 6, m.w, 14);
      cx.fillStyle = P.sk; cx.fillRect(X, m.y, m.w, 14); cx.fillStyle = '#ffd23f'; for (let k = 0; k < m.w; k += 20) { cx.beginPath(); cx.moveTo(X + k, m.y + 14); cx.lineTo(X + k + 10, m.y + 14); cx.lineTo(X + k + 16, m.y + 8); cx.lineTo(X + k + 6, m.y + 8); cx.fill(); }
      cx.fillStyle = 'rgba(255,255,255,.3)'; cx.fillRect(X, m.y, m.w, 2);
    }
    drawFx(g, cam);
    const p = g.p;
    if (!(p.hurt > 0 && Math.floor(p.hurt * 12) % 2) && !(g.dead > 0 && Math.floor(g.dead * 10) % 2)) {
      const X = p.x - cam, Y = p.y, ph = p.run / 9, leg = p.ground ? Math.sin(ph) * 7 : 5, arm = p.ground ? Math.sin(ph) * 6 : -8;
      // squash on landing, stretch on take-off, a lean into the run
      const sq = g.sq > 0 ? Math.sin(g.sq / .16 * Math.PI) * .18 : g.sq < 0 ? -Math.sin(-g.sq / .16 * Math.PI) * .14 : 0;
      cx.fillStyle = 'rgba(0,0,0,.3)'; cx.beginPath(); cx.ellipse(X + 12, p.ground ? Y + 37 : Y + 37, 12, 3, 0, 0, 7); cx.fill();
      cx.save(); cx.translate(X + 12, Y + 36); cx.scale(p.face * (1 + sq), 1 - sq); cx.rotate(p.vx / 4000 * p.face); cx.translate(-12, -36);
      if (p.coffee > 0) { cx.shadowColor = P.gn; cx.shadowBlur = 16; }
      cx.fillStyle = P.ink; cx.fillRect(4 + leg * .5, 27, 6, 9); cx.fillRect(14 - leg * .5, 27, 6, 9);              // legs
      cx.fillStyle = '#2b2b2b'; cx.fillRect(3 + leg * .6, 33, 11, 4); cx.fillRect(13 - leg * .6, 33, 11, 4);       // steel toes
      cx.fillStyle = '#e9c39b'; cx.fillRect(9 - arm * .4, 15, 5, 11);                                                // back arm
      cx.fillStyle = p.coffee > 0 ? P.gn : P.or; cx.fillRect(2, 12, 20, 17);                                         // the vest
      cx.fillStyle = '#e6e6e6'; cx.fillRect(2, 19, 20, 3);                                                           // its reflective stripe
      cx.fillStyle = '#e9c39b'; cx.fillRect(12 + arm * .4, 14, 5, 11);                                               // front arm
      cx.shadowBlur = 0;
      cx.fillStyle = '#e9c39b'; cx.fillRect(5, 2, 14, 11);                                                           // face
      cx.fillStyle = P.bg; cx.fillRect(14, 5, 3, 3); cx.fillRect(13, 10, 5, 1.5);
      if (p.hat) { cx.fillStyle = '#ffd23f'; cx.beginPath(); cx.arc(12, 4, 10, Math.PI, 0); cx.fill(); cx.fillRect(0, 3, 26, 3); cx.fillStyle = 'rgba(255,255,255,.4)'; cx.fillRect(8, -4, 3, 6); }
      cx.restore();
    }
    cx.restore();
    if (g.card && !g.ready && !g.over) { cx.globalAlpha = Math.min(1, g.card.t * 2, (2.4 - g.card.t) * 4); panel(W / 2 - 230, 70, 460, 56, P.or); text(g.card.s, W / 2, 98, 20, P.or, 'center', 800); cx.globalAlpha = 1; }
    if (g.clear > 0 && g.tally) { panel(W / 2 - 200, H / 2 - 80, 400, 150, P.gn); text('CLOCKED OUT', W / 2, H / 2 - 48, 30, P.gn, 'center', 900); text('Punch out  +' + g.tally.base, W / 2, H / 2 - 8, 17, P.ink, 'center', 600); const shown = Math.round(g.tally.bonus * Math.min(1, (2.2 - g.clear) / 1.2)); text('Time left  +' + shown, W / 2, H / 2 + 20, 17, P.ink, 'center', 600); text('Next: ' + SAM_SCENES[(g.level - 1) % 3], W / 2, H / 2 + 50, 14, P.mut, 'center', 600); }
    if (g.chain > 1 && !g.p.ground) text('COMBO x' + Math.pow(2, g.chain - 1), W - 120, 52, 16, P.gn, 'center', 800);
    vignette(); hud(g); text('LEVEL ' + g.level + '  ·  BOLTS ' + g.bolts + '  ·  QUITTING TIME ' + Math.max(0, Math.ceil(g.time)), W / 2 + 150, 18, 13, g.time < 30 && Math.floor(t * 3) % 2 ? P.rd : P.mut);
    drawMsg(g);
  };
  return g;
}


// ===================================================== Dope Run (a trading game, after the 1980s classics)
// Thirty days to turn a loan into a fortune: buy low in one part of town, sell high in another. Each trip takes a day.
// The loan shark charges 10% a day; the bank pays 5%. Played with buttons, not keys.
const GOODS = [['Weed', 300, 900], ['Shrooms', 600, 1400], ['Ludes', 10, 60], ['Acid', 1000, 4400], ['Speed', 70, 250], ['Ecstasy', 600, 1600], ['Heroin', 5000, 14000], ['Cocaine', 15000, 29000]];
const PLACES = ['The Docks', 'Midtown', 'Old Town', 'Riverside', 'The Strip', 'Uptown'];   // The Docks: home, with the loan shark and the bank
function dope() {
  const g = { id: 'dope', dom: true, title: 'DOPE RUN', score: 0, controls: [[['click'], 'buy, sell and travel'], [['Esc'], 'close']] };
  const money = n => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString();
  const fresh = () => ({ day: 1, cash: 2000, debt: 5500, bank: 0, health: 100, room: 100, at: 0, have: {}, paid: {}, shoes: false, worth: [-3500], log: [{ day: 1, t: 'You owe Vinnie the loan shark $5,500. He charges 10% a day. You have 30 days.' }], over: false });
  let st = fresh(), prices = {}, offer = null, chase = null, amt = 1;
  const MID = Object.fromEntries(GOODS.map(([n, lo, hi]) => [n, (lo + hi) / 2]));
  const news = t => st.log.unshift({ day: st.day, t });   // every line carries its day, so old news never reads as today's
  const used = () => Object.values(st.have).reduce((a, b) => a + b, 0);
  const worth = () => st.cash + st.bank - st.debt + Object.entries(st.have).reduce((a, [n, q]) => a + q * (st.paid[n] || 0), 0);
  const roll = () => {
    prices = {}; const n = 5 + Math.floor(Math.random() * 3), pickd = GOODS.slice().sort(() => Math.random() - .5).slice(0, n);
    for (const [name, lo, hi] of pickd) prices[name] = Math.round(rnd(lo, hi));
    const r = Math.random(), names = Object.keys(prices);
    if (r < .12) { const k = pick(names); prices[k] = Math.round(prices[k] / 4); news(pick(['The cops just made a big ' + k + ' bust. Prices are rock bottom.', 'A shipment of ' + k + ' hit the street. Dirt cheap.'])); }
    else if (r < .24) { const k = pick(names); prices[k] = Math.round(prices[k] * 3.5); news(pick(['Everyone in ' + PLACES[st.at] + ' wants ' + k + '. Prices are crazy.', k + ' dried up. Buyers are paying anything.'])); }
    else if (r < .31) { const k = pick(GOODS)[0], q = 2 + Math.floor(Math.random() * 6); if (used() + q <= st.room) { st.have[k] = (st.have[k] || 0) + q; news('You found a lost backpack with ' + q + ' ' + k + ' in it. Finders keepers.'); } }
    else if (r < .37 && st.cash > 300) { const lost = Math.round(st.cash * rnd(.1, .3)); st.cash -= lost; news(pick(['You got mugged in an alley. Lost ' + money(lost) + '.', 'A guy sold you a "watch". Lost ' + money(lost) + '. It is not a watch.'])); }
    else if (r < .41) { offer = { kind: 'coat', price: 200 + Math.round(Math.random() * 200) }; }
    else if (r < .45 && !st.shoes) { offer = { kind: 'shoes', price: 300 + Math.round(Math.random() * 300) }; }
    else if (r < .49) { const k = pick(names), q = 5 + Math.floor(Math.random() * 16); offer = { kind: 'deal', good: k, q, price: Math.round(prices[k] * q * .5) }; }
    else if (r < .52) { const f = 50 + Math.round(Math.random() * 450); st.cash += f; news(pick(['Found ' + money(f) + ' in a coat you bought at the thrift store.', 'A tourist dropped ' + money(f) + '. You did not see who.'])); sfx('coin'); }
    else if (r < .54) news(pick(['Your mom called. She wants to know if you are eating.', 'A guy on the corner says the world ends Tuesday. Prices unaffected.', 'Somebody is playing the saxophone badly. Bad for business.']));
    else if (r < .54 + Math.min(.2, used() / 1000) && used() > 0) { chase = { cops: 1 + Math.floor(Math.random() * Math.min(4, st.day / 5 + 1)) }; sfx('siren'); news('Officer Hardass' + (chase.cops > 1 ? ' and ' + (chase.cops - 1) + ' of his deputies are' : ' is') + ' chasing you!'); }
  };
  roll();
  const finish = why => {
    st.over = true; const worth = st.cash + st.bank - st.debt; g.score = Math.round(worth);
    news((why ? why + ' ' : '') + 'Final worth: ' + money(worth) + '. ' + (worth > 1e6 ? 'Kingpin. Retire to a beach.' : worth > 100000 ? 'Not bad at all. Vinnie is impressed.' : worth > 0 ? 'You got out with your shirt. Barely.' : 'Vinnie wants a word. In person.'));
    end(g, 'GAME OVER');
  };
  const travel = to => {
    if (st.over || chase || to === st.at) return;
    st.at = to; st.day++; st.debt = Math.round(st.debt * 1.1); st.bank = Math.round(st.bank * 1.05); offer = null; sfx('tick');
    st.worth.push(worth());
    if (st.day === 30) news('Last day. Sell everything: the stash is worth nothing after today.');
    if (st.day > 30) return finish('Day 30.');
    roll(); if (st.debt > 50000 && Math.random() < .25) { st.health -= 20; news("Vinnie's guys found you. They want their money. You're bruised."); if (st.health <= 0) return finish('Vinnie collected.'); }
  };
  const trade = (name, q) => {
    const p = prices[name]; if (!p || st.over || chase) return;
    if (q > 0) { q = Math.min(q, Math.floor(st.cash / p), st.room - used()); if (q <= 0) return; const had = st.have[name] || 0; st.cash -= q * p; st.have[name] = had + q; st.paid[name] = Math.round(((st.paid[name] || p) * had + p * q) / (had + q)); sfx('blip'); }   // paid: the average price
    else { q = Math.min(-q, st.have[name] || 0); if (q <= 0) return; st.cash += q * p; const gain = (p - (st.paid[name] || p)) * q; st.have[name] -= q; if (!st.have[name]) { delete st.have[name]; delete st.paid[name]; } sfx('cash'); if (Math.abs(gain) > 0) news(gain > 0 ? 'Sold ' + q + ' ' + name + ' for a ' + money(gain) + ' profit.' : 'Sold ' + q + ' ' + name + ' at a ' + money(-gain) + ' loss. Ouch.'); }
  };
  const run = how => {
    if (!chase) return;
    if (how === 'bribe') { const cost = 500 * chase.cops; if (st.cash < cost) { news('Not enough cash to bribe them. Run!'); return; } st.cash -= cost; news('Officer Hardass pockets ' + money(cost) + ' and forgets your face.'); chase = null; return; }
    if (how === 'dump') { st.have = {}; news('You dumped everything in a dumpster. Officer Hardass loses interest.'); chase = null; return; }
    if (Math.random() < (st.shoes ? .75 : .55)) { news(pick(['You lost them in the parking garage.', 'You hid in a dumpster. Gross, but it worked.', 'You outran them. Cardio pays.'])); chase = null; }
    else { st.health -= 15; chase.cops = Math.max(0, chase.cops - 1); news(pick(['They caught up. A bruise or two. Still running.', 'Tripped over a curb. Ouch.'])); if (st.health <= 0) return finish('Officer Hardass got you.'); if (!chase.cops) { news('The last one gave up. Doughnut break.'); chase = null; } }
  };
  g.render = el => {
    const here = PLACES[st.at], home = st.at === 0, sp = st.room - used();
    const bar = (v, max, c) => '<i class="drbar"><i style="width:' + Math.max(0, Math.min(100, v / max * 100)) + '%;background:var(' + c + ')"></i></i>';
    const wv = st.worth.slice(-30), lo = Math.min(0, ...wv), hi = Math.max(1, ...wv), yv = v => (54 - (v - lo) / (hi - lo) * 48).toFixed(1), pts = wv.map((v, i) => (wv.length < 2 ? 0 : i / (wv.length - 1) * 200).toFixed(1) + ',' + yv(v)).join(' ');
    const spark = '<svg class="drspark" viewBox="-4 0 208 60" aria-hidden="true"><line x1="0" x2="200" y1="' + yv(0) + '" y2="' + yv(0) + '" /><polyline points="' + pts + '" /></svg>';
    let h = '<div class="dr"><div class="drsky drp' + st.at + (chase ? ' chase' : '') + '" aria-hidden="true">' + spark + '<b>' + here + '</b><em>' + (chase ? 'SIRENS' : home ? 'Vinnie and the bank are here' : 'Day ' + Math.min(st.day, 30) + ' of 30') + '</em></div><div class="drstats"><span>Day <b>' + Math.min(st.day, 30) + '</b>/30</span><span>Cash <b>' + money(st.cash) + '</b></span><span>Debt <b class="' + (st.debt ? 'bad' : '') + '">' + money(st.debt) + '</b></span><span title="Cash, bank and your stash at what you paid, less the debt">Worth <b class="' + (worth() < 0 ? 'bad' : 'good') + '">' + money(worth()) + '</b></span><span>Bank <b>' + money(st.bank) + '</b></span><span>Health <b>' + st.health + '</b>' + bar(st.health, 100, st.health > 40 ? '--gn' : '--rd') + '</span><span>Coat <b>' + used() + '/' + st.room + '</b>' + bar(used(), st.room, '--sk') + '</span><span class="drat">In <b>' + here + '</b></span></div>';
    if (chase) h += '<div class="drev bad"><b>Officer Hardass' + (chase.cops > 1 ? ' + ' + (chase.cops - 1) : '') + ' on your tail.</b><div><button class="btn or" data-d="run">Run</button><button class="btn gh" data-d="bribe">Bribe (' + money(500 * chase.cops) + ')</button><button class="btn gh" data-d="dump">Dump the stash</button></div></div>';
    else if (offer && !st.over) h += '<div class="drev"><b>' + (offer.kind === 'coat' ? 'A guy offers a bigger trench coat: 20 more pockets for ' + money(offer.price) + '.' : offer.kind === 'shoes' ? 'Fresh running shoes, ' + money(offer.price) + '. Easier to outrun the cops.' : 'A guy whispers: ' + offer.q + ' ' + offer.good + ' for ' + money(offer.price) + ', half the street price.') + '</b><div><button class="btn or" data-d="coat">Buy it</button><button class="btn gh" data-d="nocoat">No thanks</button></div></div>';
    h += '<div class="dramt"><label>Amount <input id="drAmt" type="number" min="1" step="1" value="' + amt + '"></label><span class="dim">Buy and Sell use this amount. Max and All do the most.</span></div>';
    h += '<table class="drm"><thead><tr><th>Market in ' + here + '</th><th>Price</th><th>You have</th><th></th></tr></thead><tbody>' +
      GOODS.map(([n]) => { const p = prices[n], have = st.have[n] || 0; if (!p && !have) return ''; const canBuy = p ? Math.min(Math.floor(st.cash / p), sp) : 0;
        const tr = p ? p / MID[n] : 1, trend = !p ? '' : tr > 1.6 ? '<span class="hi">▲▲ crazy high: sell</span>' : tr > 1.15 ? '<span class="hi">▲ high</span>' : tr < .5 ? '<span class="lo">▼▼ dirt cheap: buy</span>' : tr < .85 ? '<span class="lo">▼ cheap</span>' : '';
        const pl = p && have && st.paid[n] ? p - st.paid[n] : 0;
        return '<tr><td>' + n + '</td><td>' + (p ? money(p) + ' ' + trend : '<span class="dim">nobody buying</span>') + '</td><td>' + (have ? have + (st.paid[n] ? ' <span class="dim">(paid ' + money(st.paid[n]) + ')</span>' : '') + (pl ? ' <span class="' + (pl > 0 ? 'up' : 'dn') + '">' + (pl > 0 ? '+' : '-') + money(Math.abs(pl)) + ' each</span>' : '') : '') + '</td><td><div class="drb">' +
          (p ? '<button class="btn gh" data-buy="' + n + '" data-q="amt"' + (canBuy ? '' : ' disabled') + '>Buy</button><button class="btn gh" data-buy="' + n + '" data-q="' + canBuy + '"' + (canBuy ? '' : ' disabled') + '>Max (' + canBuy + ')</button>' +
            '<button class="btn gh" data-sell="' + n + '" data-q="amt"' + (have ? '' : ' disabled') + '>Sell</button><button class="btn gh" data-sell="' + n + '" data-q="' + have + '"' + (have ? '' : ' disabled') + '>All</button>' : '') + '</div></td></tr>'; }).join('') + '</tbody></table>';
    if (home && !st.over) h += '<div class="drhome"><b>The Docks: Vinnie and the bank</b><div><button class="btn gh" data-d="pay"' + (st.debt && st.cash ? '' : ' disabled') + '>Pay Vinnie ' + money(Math.min(st.debt, st.cash)) + '</button><button class="btn gh" data-d="dep"' + (st.cash ? '' : ' disabled') + '>Bank all cash</button><button class="btn gh" data-d="wd"' + (st.bank ? '' : ' disabled') + '>Withdraw all</button><button class="btn gh" data-d="borrow"' + (st.debt < 60000 ? '' : ' disabled') + '>Borrow $5,000 from Vinnie</button></div></div>';
    h += '<div class="drtravel"><b>' + (st.over ? 'Game over' : 'Travel (one day)') + '</b><div>' + (st.over ? '<button class="btn or" data-d="again">Play again</button>' : PLACES.map((p, i) => '<button class="btn ' + (i === st.at ? 'gh" disabled' : 'gh"') + ' data-go="' + i + '">' + p + '</button>').join('')) + '</div></div>';
    h += '<div class="drlog" role="log">' + st.log.slice(0, 6).map(l => '<p' + (l.day === Math.min(st.day, 30) ? ' class="now"' : '') + '><span>Day ' + l.day + '</span>' + l.t + '</p>').join('') + '</div></div>';
    el.innerHTML = h; g.score = Math.round(st.cash + st.bank - st.debt);
    const ai = el.querySelector('#drAmt'); if (ai) ai.oninput = () => { amt = Math.max(1, Math.floor(Number(ai.value) || 1)); };
  };
  g.click = (b, el) => {
    const q = b.dataset.q === 'amt' ? amt : Number(b.dataset.q);
    if (b.dataset.buy) trade(b.dataset.buy, q);
    else if (b.dataset.sell) trade(b.dataset.sell, -q);
    else if (b.dataset.go) travel(Number(b.dataset.go));
    else { const d = b.dataset.d;
      if (d === 'run' || d === 'bribe' || d === 'dump') run(d);
      else if (d === 'coat') { if (st.cash < offer.price) news("You can't afford it."); else if (offer.kind === 'deal' && used() + offer.q > st.room) news('No room in your coat for that.');
        else { st.cash -= offer.price; sfx('cash');
          if (offer.kind === 'coat') { st.room += 20; news('New coat. More pockets. Very stylish.'); }
          else if (offer.kind === 'shoes') { st.shoes = true; news('New running shoes. Officer Hardass is going to hate these.'); }
          else { const had = st.have[offer.good] || 0; st.have[offer.good] = had + offer.q; st.paid[offer.good] = Math.round(((st.paid[offer.good] || offer.price / offer.q) * had + offer.price) / (had + offer.q)); news('Deal done: ' + offer.q + ' ' + offer.good + '.'); } }
        offer = null; }
      else if (d === 'borrow') { st.debt += 5000; st.cash += 5000; sfx('cash'); news('Vinnie lends you $5,000. He smiles. That is worse.'); }
      else if (d === 'nocoat') offer = null;
      else if (d === 'pay') { const p = Math.min(st.debt, st.cash); st.debt -= p; st.cash -= p; news(st.debt ? 'Vinnie takes ' + money(p) + '. He wants the rest.' : 'Debt paid. Vinnie almost smiles.'); }
      else if (d === 'dep') { st.bank += st.cash; st.cash = 0; } else if (d === 'wd') { st.cash += st.bank; st.bank = 0; }
      else if (d === 'again') { st = fresh(); offer = null; chase = null; g.over = false; g.newBest = false; roll(); }
      if (d === 'pay' || d === 'dep' || d === 'wd') sfx('cash');
    }
    g.render(el);
  };
  g.update = () => {}; g.draw = () => {}; g.key = () => {};
  g._st = () => st; g._prices = () => prices;
  return g;
}


// ===================================================== First Week at Gerarden (a top-down RPG)
// The new hire's first week, Monday to Friday, in the real shop: the main shop (laser line, fab floor, finishing booth,
// office and hardware wall), the yard, and the expansion with the saw. One tile is about 2 1/2 feet.
const RT = 32, RMW = 72, RMH = 36, RZ = 1.3, VW = 800 / RZ, VH = 600 / RZ;   // the camera is zoomed in a little so people read well
function rpgWorld() {
  const fl = Array.from({ length: RMH }, () => Array(RMW).fill('s')), occ = Array.from({ length: RMH }, () => Array(RMW).fill(null)), objs = [];
  const area = (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) fl[y][x] = c; };
  const hwall = (x0, x1, y) => { for (let x = x0; x <= x1; x++) fl[y][x] = '#'; }, vwall = (x, y0, y1) => { for (let y = y0; y <= y1; y++) fl[y][x] = '#'; };
  const box = (x0, y0, x1, y1) => { hwall(x0, x1, y0); hwall(x0, x1, y1); vwall(x0, y0, y1); vwall(x1, y0, y1); };
  const put = (type, x0, y0, x1 = x0, y1 = y0, extra = {}) => { const o = { type, x0, y0, x1, y1, ...extra }; objs.push(o); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) occ[y][x] = o; return o; };
  // the main shop, about 100 x 80 ft
  area(1, 1, 39, 33, '.'); box(0, 0, 40, 34);
  area(1, 1, 10, 8, ','); hwall(0, 11, 9); vwall(11, 0, 9); fl[9][5] = 'd'; fl[9][6] = 'd';                 // the office
  area(1, 23, 12, 33, 'b'); hwall(0, 13, 22); vwall(13, 22, 34); fl[27][13] = 'd'; fl[28][13] = 'd';          // the finishing booth
  for (let y = 25; y <= 29; y++) fl[y][40] = 'o'; fl[11][40] = 'd'; fl[12][40] = 'd';                         // overhead door and man door to the yard
  // the expansion, about 60 x 50 ft, across the yard
  area(49, 7, 69, 27, '.'); box(48, 6, 70, 28);
  for (let y = 16; y <= 19; y++) fl[y][48] = 'o'; fl[9][48] = 'd'; fl[10][48] = 'd';
  // the edge of the world: a fence
  for (let x = 41; x < RMW; x++) { put('fence', x, 0); put('fence', x, RMH - 1); } for (let y = 1; y < RMH - 1; y++) put('fence', RMW - 1, y); for (let x = 0; x <= 40; x++) put('fence', x, RMH - 1);
  // office
  put('desk', 2, 2, 4, 3, { label: 'CODEY' }); put('desk', 7, 2, 9, 3, { label: 'DAVE' }); put('coffee', 1, 7); put('vend', 1, 5); put('plant', 10, 1); put('printer', 1, 1);
  put('clock', 8, 9);                                                                     // the time clock, on the office wall
  // hardware wall and the PPE cabinet
  put('bins', 12, 1, 17, 1); put('ppe', 18, 1, 18, 2);
  // the laser line along the top wall: sheet rack, Daisy and her shuttle table, the chiller, the Torit, the slip roll
  put('rack', 20, 1, 22, 5); put('laser', 24, 1, 31, 4); put('shuttle', 24, 5, 31, 5); put('chiller', 33, 1, 34, 2); put('torit', 36, 1, 38, 3);
  put('panel', 39, 6, 39, 8); put('roll', 36, 8, 37, 8);
  // the fab floor: fixture tables, weld carts, tool chests, a forklift and a frame in progress
  for (const [x, y] of [[15, 12], [21, 12], [27, 12], [15, 17], [21, 17], [27, 17]]) put('fixture', x, y, x + 2, y + 1);
  put('weldcart', 33, 12); put('weldcart', 33, 17); put('chest', 37, 12, 38, 12); put('chest', 37, 15, 38, 15); put('forklift', 35, 22, 36, 23); put('frame', 20, 23, 22, 24);
  // the booth with a piece being coated, the mezzanine stairs, lumber, the pallet wrapper
  put('coat', 5, 26, 8, 28); put('booth', 2, 23, 3, 23); put('stairs', 14, 23, 15, 26); put('lumber', 16, 30, 20, 32); put('wrapper', 33, 29, 34, 30); put('pallets', 37, 31, 38, 32);
  // the yard: the box truck by the overhead door, snow piles
  put('truck', 42, 21, 46, 31); put('snowpile', 44, 2, 46, 3); put('snowpile', 57, 31, 59, 32); put('snowpile', 64, 2, 66, 3);
  // the expansion: tube racks, the saw on its roller table with the CNC stop, a weld table and welder, carts
  put('tuberack', 50, 7, 68, 8); put('rollers', 50, 13, 59, 13); put('saw', 60, 12, 61, 14); put('gage', 62, 13); put('weldtable', 55, 21, 57, 22); put('welder', 59, 21); put('cart', 66, 21, 67, 22); put('cart', 66, 24, 67, 25);
  return { fl, occ, objs };
}
const RPG_GOLD = [[39, 2], [1, 33], [16, 33], [69, 3], [60, 33], [69, 27]];   // six Golden Gussets, hidden around the shop and the yard
const RPG_VEND = [{ id: 'bar', name: 'Energy bar', desc: '+2 max energy', cost: 12, max: 3 }, { id: 'gloves', name: 'Work gloves', desc: '+1 damage with any tool', cost: 20, max: 1 }, { id: 'boots', name: 'Good boots', desc: 'Walk 20% faster', cost: 15, max: 1 }, { id: 'leave', name: 'Walk away', desc: '', cost: 0 }];
const LIGHTS = []; for (let x = 4; x < 40; x += 7) for (let y = 4; y < 34; y += 7) LIGHTS.push([x, y]); for (let x = 52; x < 70; x += 7) for (let y = 10; y < 28; y += 7) LIGHTS.push([x, y]);
const RPG_CREW = {
  Codey: { full: 'Codey', role: 'President', shirt: '#2f5d8a', hair: '#3b2a1c' },
  Dave: { full: 'Dave', role: 'COO', shirt: '#3d4450', hair: '#5a3c22', glasses: true },
  Kyle: { full: 'Kyle', role: 'Operations Manager', shirt: '#55606e', cap: '#1f2a36' },
  Tone: { full: 'Antonio "Tone"', role: 'Shop Foreman', shirt: '#2e7d4f', cap: '#e8e8e8' },
  Brandon: { full: 'Brandon', role: 'Lead Fabricator', shirt: '#8a3b2e', cap: '#222' },
  Dennis: { full: 'Dennis', role: 'Saw and Laser', shirt: '#6b5a2e', cap: '#3a5a3a' },
  Sticks: { full: 'Zach "Sticks"', role: 'Welder', shirt: '#2b2b33', cap: '#a33' },
  Josh: { full: 'Josh', role: 'Laser and Deliveries', shirt: '#2a6f8f', cap: '#333' },
  Mason: { full: 'Mason', role: 'Finishing and Shipping', shirt: '#7a4f9a', cap: '#555' },
  Francis: { full: 'Francis', role: 'Fabricator', shirt: '#9a6a2a', cap: '#2a3f6b' },
  Franky: { full: 'Franky', role: 'Fabricator', shirt: '#3e6b3a', cap: '#6b2a2a' },
};
// where everyone stands, in tiles; a day can move people
const RPG_AT = { Codey: [3, 5], Dave: [8, 5], Kyle: [9.5, 7], Tone: [24, 15.5], Brandon: [18.5, 15.5], Dennis: [58, 15], Sticks: [30.5, 15.5], Josh: [28.5, 7], Mason: [10, 25], Francis: [17.5, 20.5], Franky: [54, 18] };
const RPG_CHAT = {
  Codey: ['Every job leaves here right, or it does not leave.', 'If a customer calls, be nice. If it is about a ship date, get Kyle.'],
  Dave: ['I build the software around here. If it beeps, it is probably mine.', 'There is an app for that. I made it last night.'],
  Kyle: ['Daisy runs three shifts. Daisy does not take breaks. Daisy is my hero.', 'If you need steel, tell me before you need it.'],
  Tone: ['Clean shop, safe shop.', 'Good morning! Coffee is in the office. You are welcome.'],
  Brandon: ['Fit it, tack it, check it, then weld it.', 'Square is not a feeling. Measure the diagonals.'],
  Dennis: ['The cut list says what it says.', 'RazorGage sets the stop. You still check it with a tape.'],
  Sticks: ['Glasses down, hood down, then strike the arc.', 'A good bead looks like a stack of dimes.'],
  Josh: ['The truck is warmed up. Mostly.', 'Second shift is the best shift. Quiet. Just me and Daisy.'],
  Mason: ['Nothing leaves the booth with a run in it.', 'Wrap it tight. Pallets do not forgive.'],
  Francis: ['Deburr every edge. Somebody has to touch it later.', 'Mornings here, then I am off.'],
  Franky: ['Grab a coffee. It is a long day.', 'Tube is on the rack in the expansion. Watch the ice on the way over.'],
};
const RPG_DAYS = [
  { name: 'Monday', title: 'The Broom', start: [6, 7.5], steps: [
    { goal: 'Say hi to Codey in the office', talk: 'Codey', say: [['Codey', 'Welcome to Gerarden Fabrication! Glad you are here.'], ['Codey', 'We build furniture, fixture tables, railings. If it is steel, we have probably welded it.'], ['Codey', 'Kyle will get you set up. He is right there.']] },
    { goal: 'Talk to Kyle', talk: 'Kyle', say: [['Kyle', 'Kyle. Operations. Welcome aboard.'], ['Kyle', 'First, PPE. Yellow cabinet out by the hardware wall. Glasses, gloves, ear plugs.'], ['Kyle', 'Then find Tone on the floor. He is the foreman. You will hear him before you see him.']] },
    { goal: 'Get your PPE from the yellow cabinet', use: 'ppe', say: [['You', 'Safety glasses, gloves, ear plugs. Steel toes: already on. Right? Right.']], give: 'PPE' },
    { goal: 'Find Tone, the shop foreman', talk: 'Tone', say: [['Tone', 'You must be the new hire! I am Antonio. Everybody calls me Tone.'], ['Tone', 'Every great fabricator starts with a broom.'], ['Tone', 'The fab floor is crawling with dust bunnies. Go get them. Space to sweep.']], give: 'Broom', spawn: { kind: 'dust', n: 7, area: [14, 10, 38, 27] } },
    { goal: 'Sweep the dust bunnies off the fab floor', clear: true },
    { goal: 'Tell Tone the floor is clean', talk: 'Tone', say: [['Tone', 'Look at that floor! You could eat off it.'], ['Tone', 'Do not eat off it.'], ['Tone', 'Good first day. Go punch out at the clock by the office.']] },
    { goal: 'Punch out at the time clock', use: 'clock', end: true },
  ] },
  { name: 'Tuesday', title: 'The Saw', start: [7, 11], steps: [
    { goal: 'Find Dennis at the saw, across the yard in the expansion', talk: 'Dennis', say: [['Dennis', 'Morning. You are with me on the saw today.'], ['Dennis', 'Rule one: measure twice, cut once.'], ['Dennis', 'Grab a stick of 2x2 off the tube rack along the back wall.']] },
    { goal: 'Grab a stick of 2x2 tube off the rack', use: 'tuberack', say: [['You', 'A 20-foot stick of 2x2. Heavier than it looks.']], carry: 'tube' },
    { goal: 'Take it to the saw', use: 'saw', say: [['Dennis', 'The RazorGage is updating. Again. So we do it old school.'], ['Dennis', 'Watch the mark on the tape and stop the blade on the line. Three cuts.']], mini: 'saw' },
    { goal: 'Talk to Dennis', talk: 'Dennis', say: [['Dennis', 'Nice cuts.'], ['Dennis', 'Wait. Who knocked over the bolt bin?'], ['Dennis', 'Loose bolts everywhere. Round them up before somebody steps on one.']], spawn: { kind: 'bolt', n: 7, area: [49, 15, 69, 27] } },
    { goal: 'Round up the loose bolts in the expansion', clear: true },
    { goal: 'Talk to Dennis', talk: 'Dennis', say: [['Dennis', 'That is the last of them.'], ['Dennis', 'Here. Your own tape measure. Do not lend it to anybody. You will never see it again.']], give: 'Tape measure' },
    { goal: 'Punch out at the time clock in the main shop', use: 'clock', end: true },
  ] },
  { name: 'Wednesday', title: 'Miss Daisy', start: [7, 11], at: { Kyle: [32.5, 7] }, steps: [
    { goal: 'Find Kyle at the laser', talk: 'Kyle', say: [['Kyle', 'Today you meet Daisy.'], ['Kyle', 'She is a 4 kilowatt Mitsubishi. She cuts all day and all night. Be nice to her.'], ['Kyle', 'She needs a sheet of 11 gauge. Blue rack, left of her.']] },
    { goal: 'Pull a sheet from the blue sheet rack', use: 'rack', say: [['You', 'You slide a sheet of 11 gauge off the rack. It is big. Walk carefully.']], carry: 'sheet' },
    { goal: "Load it on Daisy's shuttle table", use: 'shuttle', say: [['Kyle', 'Sheet is on. Now run the program.'], ['Kyle', 'Daisy shows the buttons. You press them back, in order. She is very particular.']], mini: 'laser' },
    { goal: 'Talk to Kyle', talk: 'Kyle', say: [['Kyle', 'Beautiful parts.'], ['Kyle', 'Uh oh. The slats need cleaning, and the shop vacs heard about it. They are not happy.'], ['Kyle', 'Take this grinder. Do not tell Tone I handed you a grinder on day three.']], give: 'Grinder', spawn: { kind: 'vac', n: 3, area: [19, 6, 38, 11], plus: { kind: 'dust', n: 3 } } },
    { goal: 'Deal with the shop vacs by the laser', clear: true },
    { goal: 'Talk to Kyle', talk: 'Kyle', say: [['Kyle', 'Vacs are back in the corner. Good work.'], ['Josh', 'Second shift is here. I have got Daisy from here.'], ['Kyle', 'Go home. Punch out first.']] },
    { goal: 'Punch out at the time clock', use: 'clock', end: true },
  ] },
  { name: 'Thursday', title: 'Weld', start: [7, 11], steps: [
    { goal: 'Find Brandon at the fixture tables', talk: 'Brandon', say: [['Brandon', 'Brandon. I train the new folks. Today you weld.'], ['Brandon', 'Hold Space to run the bead. Up and Down keep the torch on the seam.'], ['Brandon', 'Steady hand, steady travel. Let us see it.']], mini: 'weld' },
    { goal: 'Talk to Sticks', talk: 'Sticks', say: [['Sticks', 'Zach. Everybody calls me Sticks.'], ['Sticks', 'Not bad for a first bead. But look at all that spatter.'], ['Sticks', 'It is alive. It is always alive on Thursdays. Grind it out.']], spawn: { kind: 'spat', n: 9, area: [14, 10, 38, 22] } },
    { goal: 'Grind out the spatter on the fab floor', clear: true },
    { goal: 'Talk to Brandon', talk: 'Brandon', say: [['Brandon', 'Clean welds, clean tables. You are getting it.'], ['Brandon', 'Tomorrow is ship day. Get some sleep.']] },
    { goal: 'Punch out at the time clock', use: 'clock', end: true },
  ] },
  { name: 'Friday', title: 'Ship It', start: [7, 11], at: { Mason: [9, 21], Josh: [41.5, 22] }, steps: [
    { goal: 'Codey wants you in the office', talk: 'Codey', say: [['Codey', 'Big day. The big furniture job ships at four.'], ['Codey', 'Mason has the pieces out of the booth. Help him get it out the door.']] },
    { goal: 'Find Mason outside the finishing booth', talk: 'Mason', say: [['Mason', 'Coat is dry. Pieces look great.'], ['Mason', 'One problem. The rework pile came alive. It is between us and the wrapper.'], ['Mason', 'You go first.']], spawn: { kind: 'boss', n: 1, area: [24, 24, 30, 28] } },
    { goal: 'Beat the Rework Pile', clear: true, say: [['Mason', 'You beat the rework pile! I have never seen that.']] },
    { goal: 'Wrap the pallet at the pallet wrapper', use: 'wrapper', say: [['You', 'Around and around. Fourteen times. Mason gives it a thumbs up.']] },
    { goal: 'Find Josh at the truck in the yard', talk: 'Josh', say: [['Josh', 'Pallet is on and strapped down.'], ['Josh', 'I will drive it over. On time, too. Somebody write that down.']], truck: true },
    { goal: 'Go see Codey and Dave in the office', talk: 'Codey', say: [['Codey', 'Shipped on time in your first week.'], ['Dave', 'I am putting that in the app.'], ['Codey', 'Welcome to the crew.']], finish: true },
  ] },
];
const RPG_FOE = {
  dust: { hp: 2, spd: 45, dmg: 1, xp: 3, r: 11 }, bolt: { hp: 1, spd: 115, dmg: 1, xp: 4, r: 9 }, vac: { hp: 5, spd: 55, dmg: 2, xp: 10, r: 14 },
  spat: { hp: 2, spd: 80, dmg: 1, xp: 5, r: 9 }, boss: { hp: 36, spd: 42, dmg: 2, xp: 80, r: 30 },
};
// shared by the RPG and GFD: a rounded-rectangle path and a top-down person
function rr(x, y, w, h, r) { cx.beginPath(); cx.roundRect(x, y, w, h, r); }
function person(x, y, o, t) {
  const walk = o.moving ? Math.sin(t * 14) : 0, dir = o.dir || 'down', side = dir === 'left' ? -1 : dir === 'right' ? 1 : 0, back = dir === 'up';
  cx.fillStyle = 'rgba(0,0,0,.3)'; cx.beginPath(); cx.ellipse(x, y, 12, 4.5, 0, 0, 7); cx.fill();
  cx.fillStyle = '#2b2f3a'; cx.fillRect(x - 7 + walk * 2 * (side ? 1 : 0), y - 13 + (side ? 0 : Math.max(0, walk) * 2), 6, 12 - (side ? 0 : Math.max(0, walk) * 2)); cx.fillRect(x + 1 - walk * 2 * (side ? 1 : 0), y - 13 + (side ? 0 : Math.max(0, -walk) * 2), 6, 12 - (side ? 0 : Math.max(0, -walk) * 2));
  cx.fillStyle = '#1c1c1c'; cx.fillRect(x - 8, y - 3, 7, 3); cx.fillRect(x + 1, y - 3, 7, 3);   // boots
  cx.fillStyle = o.shirt; rr(x - 10, y - 29, 20, 18, 5); cx.fill();
  if (o.vest) { cx.fillStyle = '#ff8a1e'; rr(x - 10, y - 29, 20, 18, 5); cx.fill(); cx.fillStyle = '#e8eef2'; cx.fillRect(x - 10, y - 21, 20, 3); }
  const skin = '#d9a57a';
  cx.fillStyle = skin; cx.fillRect(x - 13, y - 27 + walk * 2, 4, 11); cx.fillRect(x + 9, y - 27 - walk * 2, 4, 11);   // arms
  if (o.carry === 'sheet') { cx.fillStyle = '#9aa3b0'; cx.fillRect(x - 22, y - 40, 44, 26); cx.strokeStyle = '#6b7280'; cx.lineWidth = 2; cx.strokeRect(x - 22, y - 40, 44, 26); }
  if (o.carry === 'tube') { cx.fillStyle = '#8b95a3'; cx.fillRect(x - 36, y - 26, 72, 7); cx.fillStyle = '#5d6673'; cx.fillRect(x - 36, y - 24, 72, 2); }
  cx.fillStyle = skin; cx.beginPath(); cx.arc(x, y - 37, 9, 0, 7); cx.fill();
  if (o.cap) { cx.fillStyle = o.cap; cx.beginPath(); cx.arc(x, y - 39, 9.5, Math.PI, 0); cx.fill(); cx.fillRect(x - 9.5, y - 40, 19, 3); if (!back) { cx.fillRect(side ? x + side * 4 : x - 7, y - 39, side ? side * 9 : 14, 3); } }
  else if (o.hair) { cx.fillStyle = o.hair; cx.beginPath(); cx.arc(x, y - 39, 9.5, Math.PI * 1.05, -Math.PI * .05); cx.fill(); if (back) { cx.beginPath(); cx.arc(x, y - 37, 9, 0, 7); cx.fill(); } }
  if (!back) {
    cx.fillStyle = '#222'; if (side) cx.fillRect(x + side * 5 - 1, y - 38, 2.5, 2.5); else { cx.fillRect(x - 4, y - 38, 2.5, 2.5); cx.fillRect(x + 2, y - 38, 2.5, 2.5); }
    if (o.glasses) { cx.strokeStyle = o.ppe ? '#9fe7ff' : '#333'; cx.lineWidth = 1.5; if (side) cx.strokeRect(x + side * 3 - 2, y - 40, 6, 4); else { cx.strokeRect(x - 6, y - 40, 5, 4); cx.strokeRect(x + 1, y - 40, 5, 4); } }
  }
}
function rpg() {
  const g = { id: 'rpg', title: 'FIRST WEEK AT GERARDEN', howto: 'You are the new hire. Make it to Friday.', score: 0, ready: true,
    controls: [[['↑', '↓', '←', '→'], 'walk'], [['Space'], 'talk, use, swing'], [['N'], 'new week (title screen)'], [['P'], 'pause'], [['Esc'], 'close']] };
  const W0 = rpgWorld(), FL = W0.fl, OCC = W0.occ, OBJS = W0.objs;
  // Three save slots. The game saves itself after every task, at each new morning and every few seconds while you play.
  const skey = i => 'fleet-rpg-' + (i + 1), loadSlot = i => { try { return JSON.parse(localStorage.getItem(skey(i)) || 'null'); } catch { return null; } }, saveSlot = (i, v) => { try { v ? localStorage.setItem(skey(i), JSON.stringify(v)) : localStorage.removeItem(skey(i)); } catch {} };
  try { const old = localStorage.getItem('fleet-rpg'); if (old && !localStorage.getItem(skey(0))) localStorage.setItem(skey(0), old); localStorage.removeItem('fleet-rpg'); } catch {}
  const need = l => 10 * l * (l + 1), maxE = () => 6 + 2 * g.lvl + 2 * (g.up ? g.up.bar : 0);
  const fresh = () => { g.day = 0; g.lvl = 1; g.xp = 0; g.bolts = 0; g.items = []; g.stats2 = { cuts: 0, bestCut: 99, weld: 0, foes: 0 }; g.up = { bar: 0, gloves: 0, boots: 0 }; g.gold = []; g.played = 0; };
  fresh();
  g.slot = 0; { let best = -1; for (let i = 0; i < 3; i++) { const v = loadSlot(i); if (v && v.savedAt > best) { best = v.savedAt; g.slot = i; } } }
  // ---- the world ----
  const tileAt = (px, py) => { const tx = Math.floor(px / RT), ty = Math.floor(py / RT); if (tx < 0 || ty < 0 || tx >= RMW || ty >= RMH) return { solid: true }; const o = OCC[ty][tx]; return { f: FL[ty][tx], o, tx, ty, solid: FL[ty][tx] === '#' || !!o }; };
  const blocked = (x, y, hw = 9, hh = 6) => [[x - hw, y - hh], [x + hw, y - hh], [x - hw, y], [x + hw, y]].some(([a, b]) => tileAt(a, b).solid);
  const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const centre = o => ({ x: (o.x0 + o.x1 + 1) / 2 * RT, y: (o.y0 + o.y1 + 1) / 2 * RT });
  // ---- people ----
  const setupDay = () => {
    const D = RPG_DAYS[g.day]; g.step = 0; g.foes = []; g.shots = []; g.drops = []; g.carry = null; g.truckGone = 0; g.dlg = null; g.mini = null; g.menu = null; g.wrapT = 0; g.prints = []; g.fade = 1;
    g.npcs = Object.keys(RPG_CREW).map(n => { const at = (D.at && D.at[n]) || RPG_AT[n], x = at[0] * RT, y = at[1] * RT + 12; return { n, ...RPG_CREW[n], x, y, home: { x, y }, wander: ['Tone', 'Francis', 'Franky', 'Sticks'].includes(n), dir: 'down', bob: Math.random() * 6, wt: Math.random() * 3 }; });
    g.p = { x: D.start[0] * RT, y: D.start[1] * RT, dir: 'down', moving: false, run: 0, inv: 0, swing: 0, hitIds: new Set() };
    g.energy = maxE(); g.card = { t: 3, s: D.name.toUpperCase() + ': ' + D.title.toUpperCase() };
    g.cam = { x: Math.max(0, Math.min(RMW * RT - VW, g.p.x - VW / 2)), y: Math.max(-64 / RZ, g.p.y - VH / 2) };
  };
  const snapshot = () => ({ v: 2, day: g.day, step: g.step, lvl: g.lvl, xp: g.xp, bolts: g.bolts, items: g.items.slice(), stats2: { ...g.stats2 }, up: { ...g.up }, gold: g.gold.slice(), played: Math.round(g.played),
    carry: g.carry, px: Math.round(g.p.x), py: Math.round(g.p.y), dir: g.p.dir, energy: g.energy, truck: g.truckGone > 0, foes: g.foes.map(f => ({ kind: f.kind, x: Math.round(f.x), y: Math.round(f.y), hp: f.hp })), savedAt: Date.now() });
  const keep = () => { if (g.ready || g.over) return; saveSlot(g.slot, snapshot()); g.savedT = 1.6; g.saveClock = 0; };
  const restore = sv => {
    fresh(); for (const k of ['day', 'lvl', 'xp', 'bolts', 'items', 'stats2', 'up', 'gold', 'played']) if (sv[k] != null) g[k] = sv[k];
    g.up = { bar: 0, gloves: 0, boots: 0, ...(sv.up || {}) }; g.gold = sv.gold || [];
    setupDay(); g.step = sv.step || 0; g.carry = sv.carry || null; g.card = { t: 2.4, s: 'WELCOME BACK: ' + RPG_DAYS[g.day].name.toUpperCase() };
    if (sv.px) { g.p.x = sv.px; g.p.y = sv.py; g.p.dir = sv.dir || 'down'; g.cam = { x: Math.max(0, Math.min(RMW * RT - VW, g.p.x - VW / 2)), y: Math.max(-64 / RZ, g.p.y - VH / 2) }; }
    if (sv.energy) g.energy = Math.min(maxE(), sv.energy); if (sv.truck) g.truckGone = 60;
    for (const f of sv.foes || []) { const F = RPG_FOE[f.kind]; if (F) g.foes.push({ id: ++fid, kind: f.kind, x: f.x, y: f.y, hp: f.hp, max: F.hp, vx: 0, vy: 0, t: 0, cool: 1, hurt: 0, dir: 0 }); }
  };
  const slotInfo = i => { const v = loadSlot(i); if (!v) return { empty: true, line: 'Empty: start a new week' }; if (v.done) return { done: true, line: 'Week complete! Score ' + v.score + '. Space plays it again.' };
    const D = RPG_DAYS[v.day] || RPG_DAYS[0], mins = Math.max(1, Math.round((v.played || 0) / 60)), ago = Math.round((Date.now() - (v.savedAt || 0)) / 60000);
    return { line: D.name + ': ' + D.title + '  ·  Level ' + v.lvl + '  ·  ' + v.bolts + ' bolts', sub: (v.gold || []).length + '/6 Golden Gussets  ·  ' + mins + ' min played  ·  saved ' + (ago < 1 ? 'just now' : ago < 60 ? ago + ' min ago' : ago < 1440 ? Math.round(ago / 60) + ' h ago' : Math.round(ago / 1440) + ' d ago') }; };
  setupDay();
  g.onStart = () => { const v = loadSlot(g.slot); if (v && !v.done && v.day != null) restore(v); else { fresh(); setupDay(); } sfx('power'); keep(); };
  g.stats = () => ['Level ' + g.lvl + '  ·  ' + g.xp + ' XP  ·  ' + g.bolts + ' bolts', 'Best saw cut: ' + (g.stats2.bestCut < 99 ? 'within ' + frac(g.stats2.bestCut) : 'none') + '  ·  Weld ' + Math.round(g.stats2.weld * 100) + '%', 'Starring the Gerarden crew'];
  const frac = v => { const s16 = Math.round(v * 16); const w = Math.floor(s16 / 16), r = s16 % 16; if (!r) return w + '"'; let n = r, d = 16; while (n % 2 === 0) { n /= 2; d /= 2; } return (w ? w + ' ' : '') + n + '/' + d + '"'; };
  const rescore = () => { g.score = g.xp + g.bolts * 5 + g.day * 250; };
  const gainXp = (n, x, y) => {
    g.xp += n; if (x != null) float(g, x, y, '+' + n + ' XP', P.sk, 14);
    while (g.xp >= need(g.lvl)) { g.lvl++; g.energy = maxE(); sfx('win'); float(g, g.p.x, g.p.y - 60, 'LEVEL ' + g.lvl + '!', P.gn, 24); say(g, 'Level ' + g.lvl + '. Max energy up.', 1.6); }
    rescore();
  };
  const step = () => RPG_DAYS[g.day].steps[g.step];
  const npc = n => g.npcs.find(x => x.n === n);
  const target = () => {
    const s = step(); if (!s) return null;
    if (s.talk) { const n = npc(s.talk); return n && { x: n.x, y: n.y - 20 }; }
    if (s.use) { const o = OBJS.find(o => o.type === s.use); return o && centre(o); }
    if (s.clear) { let best = null, bd = 1e9; for (const f of g.foes) { const d = near(f, g.p); if (d < bd) { bd = d; best = f; } } return best && { x: best.x, y: best.y - 10 }; }
    return null;
  };
  const talk = (lines, after) => { g.dlg = { lines, i: 0, chars: 0, after }; sfx('blip'); };
  const advance = () => {
    const s = step(); g.step++; setTimeout(keep, 0);
    if (s && s.end) { g.dayEnd = { t: 0 }; sfx('win'); return; }
    if (s && s.finish) { rescore(); g.score += 2000 + g.gold.length * 100; saveSlot(g.slot, { done: true, score: g.score, lvl: g.lvl, savedAt: Date.now() }); g.credits = { t: 0 }; sfx('win'); return; }
    const n = step(); if (n) float(g, g.p.x, g.p.y - 50, 'NEW TASK', P.or, 16);
  };
  const complete = s => {
    if (s.give && !g.items.includes(s.give)) { g.items.push(s.give); sfx('power'); float(g, g.p.x, g.p.y - 56, 'GOT: ' + s.give.toUpperCase(), P.gn, 18); }
    if (s.carry) g.carry = s.carry;
    if (s.spawn) spawn(s.spawn);
    if (s.truck) { g.truckGone = .01; sfx('jump'); }
    if (s.use === 'wrapper') { g.wrapT = 2.6; sfx('siren'); }
    gainXp(8);
    if (s.mini) { startMini(s.mini); return; }
    advance();
  };
  // ---- foes ----
  let fid = 0;
  const spawnOne = (kind, a) => {
    for (let tries = 0; tries < 200; tries++) {
      const x = (a[0] + Math.random() * (a[2] - a[0] + 1)) * RT, y = (a[1] + Math.random() * (a[3] - a[1] + 1)) * RT;
      if (blocked(x, y, 12, 10) || near({ x, y }, g.p) < 160 || g.npcs.some(n => near(n, { x, y }) < 40)) continue;
      const F = RPG_FOE[kind]; g.foes.push({ id: ++fid, kind, x, y, hp: F.hp, max: F.hp, vx: 0, vy: 0, t: Math.random() * 2, cool: 1, hurt: 0, dir: Math.random() * 6.28 }); return true;
    }
    return false;
  };
  const spawn = sp => { for (let i = 0; i < sp.n; i++) spawnOne(sp.kind, sp.area); if (sp.plus) for (let i = 0; i < sp.plus.n; i++) spawnOne(sp.plus.kind, sp.area); };
  // The player slides: blocked by a corner, it looks a few pixels either side and eases into the opening.
  const slide = (o, dx, dy) => {
    let moved = false;
    if (dx) { if (!blocked(o.x + dx, o.y)) { o.x += dx; moved = true; } else if (!dy) { const step2 = Math.abs(dx) + 1.2; outer: for (const off of [3, 6, 9, 12, 15, 18]) for (const sg of [1, -1]) if (!blocked(o.x + dx, o.y + sg * off) && !blocked(o.x, o.y + sg * Math.min(off, step2))) { o.y += sg * Math.min(off, step2); moved = true; break outer; } } }
    if (dy) { if (!blocked(o.x, o.y + dy)) { o.y += dy; moved = true; } else if (!dx) { const step2 = Math.abs(dy) + 1.2; outer2: for (const off of [3, 6, 9, 12, 15, 18]) for (const sg of [1, -1]) if (!blocked(o.x + sg * off, o.y + dy) && !blocked(o.x + sg * Math.min(off, step2), o.y)) { o.x += sg * Math.min(off, step2); moved = true; break outer2; } } }
    return moved;
  };
  const moveBody = (o, dx, dy, hw = 9, hh = 6) => { if (!blocked(o.x + dx, o.y, hw, hh)) o.x += dx; else return 'x'; if (!blocked(o.x, o.y + dy, hw, hh)) o.y += dy; else return 'y'; return null; };
  const hurtPlayer = (dmg, from) => {
    const p = g.p; if (p.inv > 0 || g.dlg || g.mini) return;
    g.energy -= dmg; p.inv = 1; g.shake = 7; sfx('hit'); freeze(g, .06);
    const a = Math.atan2(p.y - from.y, p.x - from.x); moveBody(p, Math.cos(a) * 26, Math.sin(a) * 26);
    float(g, p.x, p.y - 50, '-' + dmg, P.rd, 18);
    if (g.energy <= 0) { g.faint = 2.2; sfx('lose'); say(g, pick(['Wiped out. Tone sends you for a coffee.', 'You need a break. Coffee first.']), 2.2); }
  };
  const tool = () => g.items.includes('Grinder') ? 2 : g.items.includes('Broom') ? 1 : 0;
  const swing = () => {
    const p = g.p; if (p.swing > 0) return;
    if (!tool()) { say(g, 'No tool yet. Tone has a broom for you.', 1.4); return; }
    p.swing = .24; p.hitIds = new Set(); sfx(tool() > 1 ? 'laser' : 'flap');
  };
  // ---- interacting ----
  const DIRV = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const probe = () => {
    const p = g.p, [dx, dy] = DIRV[p.dir], fx = p.x + dx * 26, fy = p.y - 10 + dy * 26;
    const who = g.npcs.filter(n => !n.hidden && Math.hypot(n.x - fx, n.y - 14 - fy) < 34).sort((a, b) => Math.hypot(a.x - fx, a.y - fy) - Math.hypot(b.x - fx, b.y - fy))[0];
    if (who) return { who };
    const sx = dy ? 1 : 0, sy = dx ? 1 : 0, tiles = [tileAt(fx, fy), tileAt(p.x + dx * 40, p.y - 6 + dy * 40), tileAt(fx + sx * 16, fy + sy * 16), tileAt(fx - sx * 16, fy - sy * 16)];
    const o = (tiles.find(t => t.o && t.o.type !== 'fence') || {}).o; return o ? { o } : null;
  };
  const NAMES = { ppe: 'the PPE cabinet', clock: 'the time clock', tuberack: 'the tube rack', saw: 'the saw', rack: 'the sheet rack', shuttle: "Daisy's shuttle table", wrapper: 'the pallet wrapper', coffee: 'the coffee machine', vend: 'the vending machine' };
  const hint = () => { const r = probe(); if (!r) return ''; if (r.who) return 'Talk to ' + r.who.n; const s = step(); if (s && s.use === r.o.type) return 'Use ' + (NAMES[r.o.type] || 'it'); if (r.o.type === 'coffee') return 'Drink a coffee'; if (r.o.type === 'vend') return 'Vending machine'; const NM = { laser: 'Miss Daisy', chiller: 'the chiller', torit: 'the Torit', bins: 'the hardware bins', rack: 'the sheet rack', fixture: 'the fixture table', wrapper: 'the pallet wrapper', forklift: 'the forklift', truck: 'the truck', saw: 'the saw', gage: 'the RazorGage', tuberack: 'the tube rack', lumber: 'the lumber', stairs: 'the mezzanine stairs', coat: 'the booth', clock: 'the time clock', ppe: 'the PPE cabinet', roll: 'the slip roll', panel: 'the panels', weldtable: 'the weld table', welder: 'the welder', snowpile: 'the snow', desk: 'the desk', plant: 'the plant', printer: 'the printer', chest: 'the tool chest', weldcart: 'the welder', frame: 'the frame', pallets: 'the pallets', cart: 'the cart', rollers: 'the rollers', booth: 'the lights', shuttle: 'the shuttle table' }; return 'Look at ' + (NM[r.o.type] || 'it'); };
  const interact = () => {
    const p = g.p, [dx, dy] = DIRV[p.dir], fx = p.x + dx * 26, fy = p.y - 10 + dy * 26;
    const who = (probe() || {}).who;
    const s = step();
    if (who) {
      who.dir = Math.abs(p.x - who.x) > Math.abs(p.y - who.y) ? (p.x < who.x ? 'left' : 'right') : (p.y < who.y ? 'up' : 'down');
      if (s && s.talk === who.n && !(s.clear)) { talk(s.say, () => complete(s)); return true; }
      if (s && s.clear && g.foes.length && who.n === (RPG_DAYS[g.day].steps[g.step - 1] || {}).talk) { talk([[who.n, pick(['Still some left. Follow the arrow.', 'Not done yet! Keep going.'])]]); return true; }
      talk([[who.n, pick(RPG_CHAT[who.n])]]); return true;
    }
    const o = (probe() || {}).o;
    if (o) {
      if (s && s.use === o.type) { if (s.say) talk(s.say, () => complete(s)); else complete(s); return true; }
      if (o.type === 'coffee') { g.energy = maxE(); sfx('power'); float(g, p.x, p.y - 50, 'COFFEE: ENERGY FULL', P.gn, 16); return true; }
      if (o.type === 'vend') { g.menu = { i: 0 }; sfx('blip'); return true; }
      const LOOK = { laser: 'Miss Daisy. Mitsubishi, 4 kilowatt CO2. She hums when she is happy.', chiller: "Daisy's water chiller. Keeps her cool.", torit: 'The Torit air filter. It eats the smoke so you do not have to.', bins: 'Hundreds of little bins of bolts, nuts and washers. Every one labelled. Mostly.', rack: 'The blue sheet rack. Sheet and plate, sorted by gauge.', fixture: 'A fixture table. Gerarden builds these too.', wrapper: 'The pallet wrapper. Around and around it goes.', forklift: 'Forklift. Not certified yet? Then do not touch it.', truck: 'The box truck. Josh drives it.', saw: 'The cold saw, with the RazorGage stop on the roller table.', gage: 'The RazorGage tablet. Cut list in, stop moves to length.', tuberack: 'Cantilever racks full of tube. Square, rectangle, 20 and 24 foot sticks.', lumber: 'Rough planks. Oak and walnut. Tone keeps count.', stairs: 'Stairs to the mezzanine: pallets and lumber up top.', coat: 'A frame in the booth, freshly coated. Do not touch it.', clock: 'The time clock. Not yet.', ppe: 'The PPE cabinet.', roll: 'The slip roll, for rolling sheet into curves.', panel: 'Electrical panels. Hands off.', weldtable: 'A steel welding table.', welder: 'A welder on a cart.', snowpile: 'Snow. It is Wisconsin.', desk: 'A desk.', fence: 'The fence. The shop is the other way.', plant: 'A plant. Somebody waters it. Nobody knows who.', printer: 'The printer. It is out of toner. It is always out of toner.', chest: 'A red tool chest. Do not borrow without asking.', weldcart: 'A welder on a cart.', frame: 'A frame in progress. Furniture, by the look of it.', pallets: 'Empty pallets, waiting.', cart: 'A rolling cart of parts.', rollers: 'The roller infeed table.', booth: 'Booth lights. Bright.', coat: 'A frame in the booth, freshly coated. Do not touch it.' };
      if (LOOK[o.type]) { talk([['You', LOOK[o.type]]]); return true; }
    }
    return false;
  };
  // ---- minigames: the saw, Daisy's button pattern, the weld ----
  const startMini = type => {
    if (type === 'saw') g.mini = { type, cuts: [23.5, 17.25, 30.75], i: 0, pos: 0, dir: 1, good: 0, res: [], wait: 0 };
    if (type === 'laser') g.mini = { type, round: 0, seq: [], show: 0, idx: 0, phase: 'show', t: 0, lit: -1 };
    if (type === 'weld') g.mini = { type, seam: 0, tx: 140, ty: 0, pts: [], good: 0, total: 0, wait: 0, scores: [], sparks: [] };
    if (type === 'laser') newRound(); if (type === 'weld') g.mini.ty = seamY(140, 0);
  };
  const ARROWS = ['up', 'right', 'down', 'left'];
  const newRound = () => { const m = g.mini; m.seq = Array.from({ length: 3 + m.round }, () => pick(ARROWS)); m.phase = 'show'; m.t = 0; m.idx = 0; };
  const seamY = (x, k) => 330 + Math.sin(x * .013 + k * 2) * 46 + Math.sin(x * .037 + k) * 14;
  const miniKey = k => {
    const m = g.mini;
    if (m.type === 'saw' && k === 'action' && !m.wait) {
      const want = m.cuts[m.i], err = Math.abs(m.pos - want); m.res.push(err); g.stats2.cuts++; g.stats2.bestCut = Math.min(g.stats2.bestCut, err);
      if (err <= .25) { m.good++; sfx('cash'); gainXp(err <= .0625 ? 10 : 6); m.msg = err <= .0625 ? 'Dead on!' : 'Good cut: off by ' + frac(err); } else { sfx('hit'); m.msg = 'Off by ' + frac(err) + '. Dennis winces.'; }
      m.wait = 1.1;
    }
    if (m.type === 'laser' && m.phase === 'input' && ARROWS.includes(k)) {
      m.lit = ARROWS.indexOf(k); m.t = 0;
      if (k === m.seq[m.idx]) { m.idx++; sfx('blip'); if (m.idx >= m.seq.length) { sfx('power'); m.round++; gainXp(6); if (m.round >= 3) { m.phase = 'done'; m.t = 0; } else { m.phase = 'pause'; m.t = 0; } } }
      else { sfx('lose'); m.msg = 'Daisy beeps at you. From the top.'; m.phase = 'show'; m.t = -.6; m.idx = 0; }
    }
  };
  const stepMini = dt => {
    const m = g.mini;
    if (m.type === 'saw') {
      if (m.wait > 0) { m.wait -= dt; if (m.wait <= 0) { m.wait = 0; m.i++; m.pos = 0; m.dir = 1; m.msg = '';
        if (m.i >= 3) { if (m.good >= 2) { g.mini = null; g.carry = null; say(g, 'Three cuts. ' + m.good + ' on the mark.', 1.6); advance(); } else { m.i = 0; m.good = 0; m.res = []; m.msg = "Dennis: Steel's not free. Again."; } } } return; }
      m.pos += m.dir * (9 + m.i * 3) * dt; if (m.pos > 36) { m.pos = 36; m.dir = -1; } if (m.pos < 0) { m.pos = 0; m.dir = 1; }
    }
    if (m.type === 'laser') {
      m.t += dt;
      if (m.phase === 'show') { const k = Math.floor(m.t / .55); m.lit = m.t >= 0 && k < m.seq.length && (m.t % .55) < .42 ? ARROWS.indexOf(m.seq[k]) : -1; if (m.t >= 0 && (m.t % .55) < dt && k < m.seq.length) sfx('tick'); if (k >= m.seq.length) { m.phase = 'input'; m.lit = -1; m.msg = 'Your turn.'; } }
      else if (m.phase === 'input') { if (m.t > .2) m.lit = -1; }
      else if (m.phase === 'pause') { if (m.t > .8) { newRound(); m.msg = 'Next part.'; } }
      else if (m.phase === 'done') { if (m.t > 1) { g.mini = null; say(g, 'Daisy cut it clean. She likes you.', 1.6); g.carry = null; advance(); } }
    }
    if (m.type === 'weld') {
      if (m.wait > 0) { m.wait -= dt; if (m.wait <= 0) { m.wait = 0; const acc = m.good / Math.max(1, m.total); m.scores.push(acc);
        if (acc >= .7) { m.seam++; gainXp(Math.round(acc * 20)); if (m.seam >= 2) { g.stats2.weld = Math.max(g.stats2.weld, m.scores.reduce((a, b) => a + b, 0) / m.scores.length); g.mini = null; say(g, 'Two good beads. Brandon nods. That is high praise.', 1.8); advance(); return; } }
        else m.msg = 'Brandon: Too wandery. Grind it out and run it again.';
        m.tx = 140; m.ty = seamY(140, m.seam); m.pts = []; m.good = 0; m.total = 0; } return; }
      for (const q of m.sparks) { q.t -= dt; q.vy += 700 * dt; q.x += q.vx * dt; q.y += q.vy * dt; } m.sparks = m.sparks.filter(q => q.t > 0);
      if (keys.up) m.ty -= 150 * dt; if (keys.down) m.ty += 150 * dt;
      if (keys.action) { m.tx += 85 * dt; const on = Math.abs(m.ty - seamY(m.tx, m.seam)) < 10; m.total++; if (on) m.good++; m.pts.push([m.tx, m.ty, on]);
        if (Math.random() < .6) m.sparks.push({ x: m.tx, y: m.ty, vx: rnd(-160, 160), vy: rnd(-220, -40), t: .4 });
        if (Math.random() < dt * 10) sfx('tick');
        if (m.tx >= 660) { m.wait = 1; const acc = m.good / Math.max(1, m.total); m.msg = acc >= .7 ? 'Good bead: ' + Math.round(acc * 100) + '% on the seam' : 'Only ' + Math.round(acc * 100) + '% on the seam'; sfx(acc >= .7 ? 'cash' : 'hit'); } }
    }
  };
  // ---- input ----
  g.key = (k, down) => {
    if (down === false) return;
    if (g.ready) {
      if (k === 'up' || k === 'down') { g.slot = (g.slot + (k === 'up' ? 2 : 1)) % 3; g.confirm = null; sfx('tick'); }
      if (k === 'new') { if (g.confirm === g.slot) { saveSlot(g.slot, null); g.confirm = null; sfx('lose'); } else { g.confirm = g.slot; sfx('blip'); } }
      return;
    }
    if (g.over) return;
    if (g.menu) { const m = g.menu; if (k === 'up' || k === 'down') { m.i = (m.i + (k === 'up' ? RPG_VEND.length - 1 : 1)) % RPG_VEND.length; sfx('tick'); }
      if (k === 'action') { const it = RPG_VEND[m.i]; if (it.id === 'leave') { g.menu = null; return; } const have = g.up[it.id] || 0;
        if (have >= it.max) { m.msg = 'You already have that.'; sfx('lose'); } else if (g.bolts < it.cost) { m.msg = 'Not enough bolts. Pests drop them.'; sfx('lose'); } else { g.bolts -= it.cost; g.up[it.id] = have + 1; if (it.id === 'bar') g.energy = maxE(); m.msg = 'Got: ' + it.name + '!'; sfx('cash'); rescore(); keep(); } }
      return; }
    if (g.credits) { if (k === 'action' && g.credits.t > 1.5) finishWeek(); return; }
    if (g.dayEnd) { if (k === 'action' && g.dayEnd.t > .8) { g.dayEnd = null; g.day++; setupDay(); keep(); sfx('power'); } return; }
    if (g.mini) { miniKey(k); return; }
    if (g.dlg) { if (k === 'action') { const d = g.dlg, line = d.lines[d.i][1]; if (d.chars < line.length) d.chars = line.length; else if (++d.i >= d.lines.length) { g.dlg = null; if (d.after) d.after(); } else { d.chars = 0; sfx('blip'); } } return; }
    if (k === 'action' && !g.faint) { const fight = tool() && g.foes.some(f => near(f, g.p) < 110); if (fight || !interact()) swing(); }
  };
  const finishWeek = () => { g.credits = null; end(g, 'WELCOME TO THE CREW'); for (let k = 0; k < 6; k++) burst(g, g.p.x + rnd(-120, 120), g.p.y - rnd(0, 120), pick([P.or, P.gn, P.sk, P.li]), 16, 260, 1.4, 4, 300); };
  // ---- the frame ----
  g.update = dt => {
    if (g.ready || g.over) return;
    if (g.card) { g.card.t -= dt; if (g.card.t <= 0) g.card = null; }
    if (g.credits) { g.credits.t += dt; if (g.credits.t > 22) finishWeek(); return; }
    if (g.dayEnd) { g.dayEnd.t += dt; return; }
    g.played += dt; g.savedT = Math.max(0, (g.savedT || 0) - dt); g.fade = Math.max(0, (g.fade || 0) - dt * 1.5); g.wrapT = Math.max(0, g.wrapT - dt);
    if ((g.saveClock = (g.saveClock || 0) + dt) > 8 && !g.dlg && !g.mini && !g.menu) keep();
    if (g.faint > 0) { g.faint -= dt; if (g.faint <= 0) { g.p.x = 2.6 * RT; g.p.y = 7.6 * RT; g.p.dir = 'left'; g.energy = maxE(); const lost = Math.min(5, g.bolts); g.bolts -= lost; g.shots = []; g.cam = { x: 0, y: Math.max(-64 / RZ, g.p.y - VH / 2) }; say(g, 'Coffee. Better.' + (lost ? ' You dropped ' + lost + ' bolts somewhere.' : ''), 2); keep(); } return; }
    const pl = g.p;
    for (const n of g.npcs) { n.bob += dt; if (n.n === 'Josh' && g.truckGone > 0) n.hidden = true;
      const dpl = near(n, pl), s0 = step(), busy = s0 && s0.talk === n.n;
      if (n.wander && !busy && dpl > 70) { n.wt -= dt; if (n.wt <= 0) { n.wt = rnd(2, 5); n.goal = Math.random() < .5 ? { x: n.home.x, y: n.home.y } : { x: n.home.x + rnd(-48, 48), y: n.home.y + rnd(-40, 40) }; }
        if (n.goal) { const ddx = n.goal.x - n.x, ddy = n.goal.y - n.y, dd = Math.hypot(ddx, ddy); if (dd < 3) { n.goal = null; n.moving = false; } else { const sp2 = 38 * dt, nx2 = n.x + ddx / dd * sp2, ny2 = n.y + ddy / dd * sp2; if (!blocked(nx2, ny2) && near({ x: nx2, y: ny2 }, pl) > 26) { n.x = nx2; n.y = ny2; n.moving = true; n.dir = Math.abs(ddx) > Math.abs(ddy) ? (ddx > 0 ? 'right' : 'left') : (ddy > 0 ? 'down' : 'up'); } else { n.goal = null; n.moving = false; } } } }
      else n.moving = false;
      if (!n.moving && dpl < 90) n.dir = Math.abs(pl.x - n.x) > Math.abs(pl.y - n.y) ? (pl.x < n.x ? 'left' : 'right') : (pl.y < n.y ? 'up' : 'down'); }
    for (let i = 0; i < RPG_GOLD.length; i++) if (!g.gold.includes(i) && Math.hypot(pl.x - (RPG_GOLD[i][0] + .5) * RT, pl.y - (RPG_GOLD[i][1] + .6) * RT) < 26) { g.gold.push(i); g.bolts += 5; sfx('win'); gainXp(15); float(g, pl.x, pl.y - 60, 'GOLDEN GUSSET ' + g.gold.length + '/6', '#ffd23f', 20); burst(g, pl.x, pl.y - 20, '#ffd23f', 30, 260, 1, 4, 200); if (g.gold.length === 6) { gainXp(50); say(g, 'All six Golden Gussets! You know this shop.', 2.4); } keep(); }
    for (const fp of g.prints) fp.t -= dt; if (g.prints.length && g.prints[0].t <= 0) g.prints.shift();
    if (g.truckGone > 0) g.truckGone += dt;
    if (g.mini) { stepMini(dt); return; }
    if (g.dlg) { const d = g.dlg; d.chars = Math.min(d.lines[d.i][1].length, d.chars + dt * 60); return; }
    if (g.menu) return;
    const p = g.p; let mx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0), my = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);
    p.moving = !!(mx || my); p.inv = Math.max(0, p.inv - dt);
    if (p.moving) { const l = Math.hypot(mx, my), sp = (g.carry ? 110 : 160) * (g.up.boots ? 1.2 : 1); mx /= l; my /= l; p.dir = Math.abs(mx) > Math.abs(my) ? (mx > 0 ? 'right' : 'left') : (my > 0 ? 'down' : 'up');
      const ox = p.x, oy = p.y; slide(p, mx * sp * dt, my * sp * dt);
      for (const n of g.npcs) { if (n.hidden) continue; const dd = near(n, p); if (dd < 22) { const a = dd ? Math.atan2(p.y - n.y, p.x - n.x) : 0, tx2 = n.x + Math.cos(a) * 22, ty2 = n.y + Math.sin(a) * 22; if (!blocked(tx2, ty2)) { p.x = tx2; p.y = ty2; } else { p.x = ox; p.y = oy; } } }
      p.run += Math.hypot(p.x - ox, p.y - oy);
      if (FL[Math.floor(p.y / RT)] && FL[Math.floor(p.y / RT)][Math.floor(p.x / RT)] === 's' && (p.lastPrint == null || p.run - p.lastPrint > 16)) { p.lastPrint = p.run; p.side = !p.side; g.prints.push({ x: p.x + (p.side ? 4 : -4) * (p.dir === 'up' || p.dir === 'down' ? 1 : 0), y: p.y - 2 + (p.side ? 3 : -3) * (p.dir === 'left' || p.dir === 'right' ? 1 : 0), t: 10 }); if (g.prints.length > 140) g.prints.shift(); }
      if (FL[Math.floor(p.y / RT)] && FL[Math.floor(p.y / RT)][Math.floor(p.x / RT)] === 's' && Math.random() < dt * 8) fxOf(g).push({ x: p.x + rnd(-6, 6), y: p.y, vx: rnd(-20, 20), vy: rnd(-30, -10), t: .5, life: .5, color: '#eef3ff', size: rnd(2, 4), grav: 60 }); }
    // the swing
    if (p.swing > 0) { p.swing -= dt; const [dx, dy] = DIRV[p.dir], hx = p.x + dx * 26, hy = p.y - 12 + dy * 26;
      if (tool() > 1 && Math.random() < .7) fxOf(g).push({ x: hx, y: hy, vx: rnd(-200, 200), vy: rnd(-200, 100), t: .3, life: .3, color: '#ffd23f', size: 2, grav: 500 });
      for (const f of g.foes) if (!p.hitIds.has(f.id) && Math.hypot(f.x - hx, f.y - 8 - hy) < RPG_FOE[f.kind].r + 22) { p.hitIds.add(f.id); const dmg = tool() + (g.lvl >= 4 ? 1 : 0) + g.up.gloves; f.hp -= dmg; f.hurt = .15; const a = Math.atan2(f.y - p.y, f.x - p.x); f.vx = Math.cos(a) * (f.kind === 'boss' ? 60 : 260); f.vy = Math.sin(a) * (f.kind === 'boss' ? 60 : 260); sfx('thud'); burst(g, f.x, f.y - 10, P.ink, 6, 160, .3, 3); float(g, f.x, f.y - 30, '-' + dmg, P.or, 15); if (f.kind === 'boss') { g.shake = 4; freeze(g, .04); } } }
    // foes
    for (const f of g.foes) {
      const F = RPG_FOE[f.kind], d = near(f, p), a = Math.atan2(p.y - f.y, p.x - f.x); f.t += dt; f.hurt = Math.max(0, f.hurt - dt); f.cool -= dt;
      let vx = f.vx, vy = f.vy; f.vx *= Math.pow(.02, dt); f.vy *= Math.pow(.02, dt);
      if (f.kind === 'vac') {
        if (f.dash > 0) { f.dash -= dt; vx += Math.cos(f.da) * 280; vy += Math.sin(f.da) * 280; }
        else if (f.wind > 0) { f.wind -= dt; if (f.wind <= 0) { f.dash = .6; f.da = a; sfx('siren'); } }
        else if (d < 230 && f.cool <= 0) { f.wind = .5; f.cool = 2.4; }
        else { vx += Math.cos(a) * F.spd * (d < 300 ? 1 : 0); vy += Math.sin(a) * F.spd * (d < 300 ? 1 : 0); }
      } else if (f.kind === 'boss') {
        vx += Math.cos(a) * F.spd; vy += Math.sin(a) * F.spd;
        if (f.cool <= 0) { f.cool = f.hp < f.max / 2 ? 1.6 : 2.3; for (const da of [-.35, 0, .35]) g.shots.push({ x: f.x, y: f.y - 24, vx: Math.cos(a + da) * 230, vy: Math.sin(a + da) * 230, t: 3, spin: rnd(0, 6) }); sfx('bumper'); }
        if (f.hp < f.max / 2 && (f.summon = (f.summon || 3) - dt) <= 0 && g.foes.filter(x => x.kind === 'bolt').length < 4) { f.summon = 4; g.foes.push({ id: ++fid, kind: 'bolt', x: f.x + rnd(-30, 30), y: f.y + rnd(10, 30), hp: 1, max: 1, vx: rnd(-200, 200), vy: rnd(-200, 200), t: 0, cool: 1, hurt: 0, dir: 0 }); }
      } else {
        const chase = d < (f.kind === 'dust' ? 160 : 230);
        if (chase) { const zig = f.kind === 'bolt' ? Math.sin(f.t * 9) * .9 : 0; vx += Math.cos(a + zig) * F.spd; vy += Math.sin(a + zig) * F.spd; }
        else { if (f.t > 1.5) { f.t = 0; f.dir = Math.random() * 6.28; } vx += Math.cos(f.dir) * F.spd * .5; vy += Math.sin(f.dir) * F.spd * .5; }
        if (f.kind === 'spat') { const hop = (Math.sin(f.t * 8) + 1) / 2; vx *= hop * 1.6; vy *= hop * 1.6; }
      }
      const hit = moveBody(f, vx * dt, vy * dt, Math.min(F.r, 14), Math.min(F.r * .6, 10)); if (hit && !(f.dash > 0)) f.dir += 2;
      if (d < F.r + 12) hurtPlayer(F.dmg, f);
    }
    const dead = g.foes.filter(f => f.hp <= 0);
    for (const f of dead) { const F = RPG_FOE[f.kind]; g.stats2.foes++; gainXp(F.xp, f.x, f.y - 40); burst(g, f.x, f.y - 10, f.kind === 'vac' ? P.rd : f.kind === 'spat' ? P.or : f.kind === 'boss' ? P.li : P.mut, f.kind === 'boss' ? 60 : 14, f.kind === 'boss' ? 420 : 220, .8, 5, 300); sfx(f.kind === 'boss' ? 'win' : 'coin');
      if (f.kind === 'boss') { g.shake = 16; freeze(g, .25); g.foes = g.foes.filter(x => x.kind !== 'bolt' || x.hp <= 0); g.shots = []; }
      if (Math.random() < .5 || f.kind === 'boss') g.drops.push({ x: f.x, y: f.y, kind: Math.random() < .2 ? 'coffee' : 'bolt', t: 12 }); }
    g.foes = g.foes.filter(f => f.hp > 0);
    for (const s of g.shots) { s.x += s.vx * dt; s.y += s.vy * dt; s.t -= dt; s.spin += dt * 8; if (tileAt(s.x, s.y).solid && FL[Math.floor(s.y / RT)] && FL[Math.floor(s.y / RT)][Math.floor(s.x / RT)] === '#') s.t = 0; if (Math.hypot(s.x - p.x, s.y - (p.y - 14)) < 16) { s.t = 0; hurtPlayer(1, s); } }
    g.shots = g.shots.filter(s => s.t > 0);
    for (const d of g.drops) { d.t -= dt; if (Math.hypot(d.x - p.x, d.y - p.y) < 22) { d.t = 0; if (d.kind === 'bolt') { g.bolts++; rescore(); sfx('coin'); float(g, d.x, d.y - 20, '+1 BOLT', P.or, 13); } else { g.energy = Math.min(maxE(), g.energy + 3); sfx('power'); float(g, d.x, d.y - 20, '+3 ENERGY', P.gn, 13); } } }
    g.drops = g.drops.filter(d => d.t > 0);
    const s = step(); if (s && s.clear && !g.foes.length) { if (s.say) talk(s.say, () => complete(s)); else complete(s); }
    // the camera follows, a little ahead of where you are walking
    const [lx, ly] = p.moving ? DIRV[p.dir] : [0, 0], cxT = Math.max(0, Math.min(RMW * RT - VW, p.x - VW / 2 + lx * 40)), cyT = Math.max(-64 / RZ, Math.min(RMH * RT - VH, p.y - VH / 2 + ly * 30));
    g.cam.x += (cxT - g.cam.x) * Math.min(1, dt * 5); g.cam.y += (cyT - g.cam.y) * Math.min(1, dt * 5);
  };
  // ---- drawing ----
  const hash = (x, y) => { let h = x * 374761393 + y * 668265263; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  function nameTag(x, y, s, hot) { cx.font = '700 12px ' + P.font; const w = cx.measureText(s).width + 12; cx.fillStyle = hot ? P.or : 'rgba(0,0,0,.6)'; rr(x - w / 2, y - 9, w, 18, 9); cx.fill(); text(s, x, y, 12, hot ? P.bg : '#fff', 'center', 800); }
  function foe(f, X, Y, t) {
    cx.save(); cx.translate(X, Y); if (f.hurt > 0) cx.globalAlpha = .55;
    cx.fillStyle = 'rgba(0,0,0,.3)'; cx.beginPath(); cx.ellipse(0, 0, RPG_FOE[f.kind].r, 4, 0, 0, 7); cx.fill();
    const eyes = (ey, sp, c = '#fff') => { cx.fillStyle = c; cx.beginPath(); cx.arc(-sp, ey, 3, 0, 7); cx.arc(sp, ey, 3, 0, 7); cx.fill(); cx.fillStyle = '#111'; cx.beginPath(); cx.arc(-sp + 1, ey + .5, 1.4, 0, 7); cx.arc(sp + 1, ey + .5, 1.4, 0, 7); cx.fill(); };
    if (f.kind === 'dust') { const b = Math.sin(t * 8 + f.id) * 2; cx.fillStyle = '#9ca0a8'; for (let k = 0; k < 9; k++) { const a = k / 9 * 6.28; cx.beginPath(); cx.arc(Math.cos(a) * 7, -12 + Math.sin(a) * 6 + b, 6, 0, 7); cx.fill(); } cx.fillStyle = '#b8bcc4'; cx.beginPath(); cx.arc(0, -12 + b, 8, 0, 7); cx.fill(); eyes(-13 + b, 4); }
    if (f.kind === 'bolt') { cx.rotate(Math.sin(t * 12 + f.id) * .4); cx.fillStyle = '#b8bec8'; cx.fillRect(-3, -22, 6, 14); cx.beginPath(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; cx.lineTo(Math.cos(a) * 8, -24 + Math.sin(a) * 8); } cx.fill(); cx.strokeStyle = '#7d848f'; cx.lineWidth = 1; for (let k = 0; k < 4; k++) { cx.beginPath(); cx.moveTo(-3, -18 + k * 3); cx.lineTo(3, -16 + k * 3); cx.stroke(); } eyes(-24, 3.5); }
    if (f.kind === 'vac') { const w = f.wind > 0 ? Math.sin(t * 50) * 2 : 0; cx.fillStyle = f.dash > 0 ? '#ff4b3a' : '#d33a2c'; rr(-13 + w, -30, 26, 28, 7); cx.fill(); cx.fillStyle = 'rgba(255,255,255,.2)'; cx.fillRect(-11 + w, -28, 22, 4); cx.fillStyle = '#333'; cx.fillRect(-14 + w, -32, 28, 5); eyes(-18, 5); cx.strokeStyle = '#444'; cx.lineWidth = 4; cx.beginPath(); cx.moveTo(10, -24); cx.quadraticCurveTo(26, -40 + Math.sin(t * 6) * 6, 22, -8); cx.stroke(); cx.fillStyle = '#111'; cx.beginPath(); cx.arc(-9, -1, 3, 0, 7); cx.arc(9, -1, 3, 0, 7); cx.fill(); }
    if (f.kind === 'spat') { const s2 = 1 + Math.sin(t * 8 + f.id) * .2; cx.fillStyle = '#ffb23f'; cx.shadowColor = '#ff8a1e'; cx.shadowBlur = 12; cx.beginPath(); cx.ellipse(0, -9, 9 * s2, 8 / s2, 0, 0, 7); cx.fill(); cx.shadowBlur = 0; eyes(-10, 3.5, '#fff7e0'); }
    if (f.kind === 'boss') {
      const b = Math.sin(t * 3) * 3;
      for (let k = 0; k < 14; k++) { const a = hash(f.id, k) * 6.28, r = 8 + hash(k, f.id) * 22; cx.save(); cx.translate(Math.cos(a) * r, -28 + Math.sin(a) * r * .7 + b); cx.rotate(hash(k, k) * 6); cx.fillStyle = ['#8b95a3', '#6b7280', '#a35f2a', '#9aa3b0'][k % 4]; cx.fillRect(-14, -4, 28, 8); cx.restore(); }
      cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(-10, -34 + b, 6, 0, 7); cx.arc(10, -34 + b, 6, 0, 7); cx.fill(); cx.fillStyle = '#c0261c'; cx.beginPath(); cx.arc(-9, -33 + b, 3, 0, 7); cx.arc(11, -33 + b, 3, 0, 7); cx.fill();
      cx.strokeStyle = '#111'; cx.lineWidth = 3; cx.beginPath(); cx.moveTo(-17, -44 + b); cx.lineTo(-5, -40 + b); cx.moveTo(17, -44 + b); cx.lineTo(5, -40 + b); cx.stroke();
      cx.fillStyle = P.rd; rr(-24, -66 + b, 48, 14, 4); cx.fill(); text('REWORK', 0, -59 + b, 10, '#fff', 'center', 900);
    }
    cx.restore();
    if (f.max > 1) { const w = f.kind === 'boss' ? 80 : 26; cx.fillStyle = 'rgba(0,0,0,.6)'; cx.fillRect(X - w / 2, Y - (f.kind === 'boss' ? 82 : 42), w, 4); cx.fillStyle = P.rd; cx.fillRect(X - w / 2, Y - (f.kind === 'boss' ? 82 : 42), w * f.hp / f.max, 4); }
  }
  function obj(o, X, Y, w, h, t) {
    const sh = () => { cx.fillStyle = 'rgba(0,0,0,.3)'; cx.fillRect(X + 4, Y + 6, w, h); };
    switch (o.type) {
      case 'fence': cx.fillStyle = '#3a3f4a'; cx.fillRect(X, Y + 12, w, 3); cx.fillRect(X + 14, Y + 2, 4, 28); break;
      case 'desk': sh(); cx.fillStyle = '#6b4a2e'; cx.fillRect(X, Y, w, h); cx.fillStyle = '#7d5836'; cx.fillRect(X, Y, w, 6); cx.fillStyle = '#1f2430'; cx.fillRect(X + w / 2 - 16, Y + 8, 32, 20); cx.fillStyle = P.sk; cx.globalAlpha = .5 + Math.sin(t * 2 + X) * .1; cx.fillRect(X + w / 2 - 14, Y + 10, 28, 16); cx.globalAlpha = 1; cx.fillStyle = '#333'; cx.fillRect(X + 8, Y + 36, 30, 10); break;
      case 'coffee': sh(); cx.fillStyle = '#2a2a2a'; cx.fillRect(X + 4, Y + 2, 24, 28); cx.fillStyle = '#c33'; cx.fillRect(X + 8, Y + 6, 6, 4); cx.fillStyle = '#eee'; cx.fillRect(X + 11, Y + 20, 10, 8); for (let k = 0; k < 2; k++) { cx.strokeStyle = 'rgba(255,255,255,.5)'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(X + 14 + k * 4, Y + 18); cx.quadraticCurveTo(X + 18 + k * 4 + Math.sin(t * 3 + k) * 4, Y + 10, X + 14 + k * 4, Y + 2 - Math.sin(t * 2) * 2); cx.stroke(); } break;
      case 'plant': cx.fillStyle = '#7a4a2a'; cx.fillRect(X + 10, Y + 18, 12, 12); cx.fillStyle = '#3f8f4f'; for (let k = 0; k < 6; k++) { cx.beginPath(); cx.ellipse(X + 16 + Math.cos(k) * 7, Y + 12 + Math.sin(k * 2) * 5, 6, 3, k, 0, 7); cx.fill(); } break;
      case 'printer': sh(); cx.fillStyle = '#d0d4da'; cx.fillRect(X + 2, Y + 6, 28, 20); cx.fillStyle = '#fff'; cx.fillRect(X + 8, Y + 2, 16, 6); break;
      case 'clock': cx.fillStyle = '#2b2f3a'; cx.fillRect(X + 6, Y + 4, 20, 26); cx.fillStyle = '#e8e8e8'; cx.beginPath(); cx.arc(X + 16, Y + 13, 7, 0, 7); cx.fill(); cx.strokeStyle = '#111'; cx.lineWidth = 1.5; cx.beginPath(); cx.moveTo(X + 16, Y + 13); cx.lineTo(X + 16 + Math.sin(t) * 5, Y + 13 - Math.cos(t) * 5); cx.stroke(); cx.fillStyle = P.gn; cx.fillRect(X + 10, Y + 23, 12, 4); break;
      case 'bins': cx.fillStyle = '#2f4f7a'; cx.fillRect(X, Y, w, h); for (let i = 0; i < w / 8; i++) for (let j = 0; j < 3; j++) { cx.fillStyle = ['#e0c040', '#d05a2a', '#4a9a5a', '#c8ccd2'][(i + j) % 4]; cx.fillRect(X + 2 + i * 8, Y + 3 + j * 9, 6, 6); } break;
      case 'ppe': sh(); cx.fillStyle = '#f2c230'; cx.fillRect(X + 2, Y, w - 4, h - 2); cx.fillStyle = '#1a1a1a'; cx.fillRect(X + w / 2 - 1, Y + 4, 2, h - 10); text('PPE', X + w / 2, Y + 14, 9, '#1a1a1a', 'center', 900); break;
      case 'rack': cx.fillStyle = '#1f4aa0'; cx.fillRect(X, Y, 6, h); cx.fillRect(X + w - 6, Y, 6, h); for (let j = 0; j < 5; j++) { cx.fillStyle = '#e07a1a'; cx.fillRect(X, Y + 14 + j * 32, w, 4); cx.fillStyle = '#9aa3b0'; cx.fillRect(X + 6, Y + 4 + j * 32, w - 12, 10); cx.fillStyle = '#b8c0cc'; cx.fillRect(X + 6, Y + 4 + j * 32, w - 12, 3); } break;
      case 'laser': {
        sh(); cx.fillStyle = '#d9dde3'; cx.fillRect(X, Y, w, h); cx.fillStyle = '#2f6fb4'; cx.fillRect(X, Y + h - 14, w, 14); cx.fillStyle = '#25303f'; cx.fillRect(X + 10, Y + 10, w - 20, h - 34);
        cx.fillStyle = '#ff7a1a'; cx.globalAlpha = .25; cx.fillRect(X + 12, Y + 12, w - 24, h - 38); cx.globalAlpha = 1;
        const hx = X + 30 + (Math.sin(t * .9) + 1) / 2 * (w - 60), hy = Y + 24 + (Math.sin(t * 1.7) + 1) / 2 * (h - 60);
        cx.fillStyle = '#e8e8e8'; cx.fillRect(X + 10, hy - 4, w - 20, 8); cx.fillStyle = '#2f6fb4'; cx.fillRect(hx - 8, hy - 8, 16, 16);
        cx.fillStyle = '#fff3c4'; cx.shadowColor = '#ff7a1a'; cx.shadowBlur = 18; cx.beginPath(); cx.arc(hx, hy + 6, 3, 0, 7); cx.fill(); cx.shadowBlur = 0;
        if (Math.random() < .5) fxOf(g).push({ x: hx + g.cam.x, y: hy + 6 + g.cam.y, vx: rnd(-60, 60), vy: rnd(-60, 20), t: .25, life: .25, color: '#ffb23f', size: 2, grav: 0 });
        text('MISS DAISY', X + w / 2, Y + h - 7, 11, '#fff', 'center', 900); break; }
      case 'shuttle': cx.fillStyle = '#5d6673'; cx.fillRect(X, Y + 4, w, h - 8); cx.strokeStyle = '#3d4450'; cx.lineWidth = 2; for (let k = X + 6; k < X + w; k += 10) { cx.beginPath(); cx.moveTo(k, Y + 6); cx.lineTo(k, Y + h - 6); cx.stroke(); } if (g.carry === 'sheet' || (g.mini && g.mini.type === 'laser')) { cx.fillStyle = '#9aa3b0'; cx.globalAlpha = .4; cx.fillRect(X + 4, Y + 6, w - 8, h - 12); cx.globalAlpha = 1; } break;
      case 'chiller': sh(); cx.fillStyle = '#e4e7ea'; cx.fillRect(X, Y, w, h); cx.fillStyle = '#4aa3df'; cx.fillRect(X + 6, Y + 8, 20, 10); cx.fillStyle = '#333'; for (let k = 0; k < 4; k++) cx.fillRect(X + 34, Y + 8 + k * 10, 24, 3); text('CHILLER', X + w / 2, Y + h - 10, 9, '#333', 'center', 800); break;
      case 'torit': sh(); cx.fillStyle = '#7a8088'; cx.fillRect(X, Y, w, h); cx.fillStyle = '#5d6370'; for (let k = 0; k < 3; k++) cx.fillRect(X + 6 + k * 30, Y + 6, 24, h - 30); cx.fillStyle = '#2f6fb4'; cx.fillRect(X, Y + h - 18, w, 18); text('TORIT', X + w / 2, Y + h - 9, 10, '#fff', 'center', 900); break;
      case 'panel': cx.fillStyle = '#9aa0a8'; cx.fillRect(X + 4, Y, w - 4, h); cx.fillStyle = '#ffd23f'; for (let k = 0; k < 3; k++) cx.fillRect(X + 8, Y + 10 + k * 30, 10, 6); break;
      case 'roll': sh(); cx.fillStyle = '#3d4450'; cx.fillRect(X, Y + 6, w, h - 12); cx.fillStyle = '#9aa3b0'; for (let k = 0; k < 3; k++) cx.fillRect(X + 4, Y + 10 + k * 5, w - 8, 3); break;
      case 'fixture': sh(); cx.fillStyle = '#4a4f59'; cx.fillRect(X, Y, w, h); cx.fillStyle = '#2b2f3a'; for (let i = 0; i < w / 12; i++) for (let j = 0; j < h / 12; j++) { cx.beginPath(); cx.arc(X + 7 + i * 12, Y + 7 + j * 12, 2.2, 0, 7); cx.fill(); } cx.fillStyle = 'rgba(255,255,255,.12)'; cx.fillRect(X, Y, w, 3); break;
      case 'weldcart': sh(); cx.fillStyle = '#2a5fa0'; cx.fillRect(X + 4, Y + 2, w - 8, h - 6); cx.fillStyle = '#6b7280'; cx.beginPath(); cx.arc(X + w / 2, Y + 6, 6, 0, 7); cx.fill(); break;
      case 'chest': sh(); cx.fillStyle = '#b8261c'; cx.fillRect(X, Y, w, h - 2); cx.fillStyle = '#e04a3a'; cx.fillRect(X, Y, w, 5); cx.fillStyle = '#ccc'; for (let k = 0; k < 3; k++) cx.fillRect(X + 6, Y + 10 + k * 7, w - 12, 2); break;
      case 'forklift': sh(); cx.fillStyle = '#e6b800'; cx.fillRect(X + 6, Y + 10, w - 12, h - 14); cx.fillStyle = '#ffd23f'; cx.fillRect(X + 6, Y + 10, w - 12, 6); cx.fillStyle = '#9aa0aa'; cx.fillRect(X + 14, Y - 6, 5, 22); cx.fillRect(X + w - 19, Y - 6, 5, 22); cx.fillStyle = '#1e1e1e'; cx.fillRect(X + 2, Y + 18, 5, 14); cx.fillRect(X + w - 7, Y + 18, 5, 14); cx.fillRect(X + 2, Y + h - 14, 5, 12); cx.fillRect(X + w - 7, Y + h - 14, 5, 12); break;
      case 'frame': sh(); cx.strokeStyle = '#4a4f59'; cx.lineWidth = 5; cx.strokeRect(X + 4, Y + 4, w - 8, h - 8); cx.beginPath(); cx.moveTo(X + w / 3, Y + 4); cx.lineTo(X + w / 3, Y + h - 4); cx.moveTo(X + 2 * w / 3, Y + 4); cx.lineTo(X + 2 * w / 3, Y + h - 4); cx.stroke(); break;
      case 'coat': cx.fillStyle = 'rgba(0,0,0,.2)'; cx.fillRect(X + 4, Y + 6, w, h); cx.fillStyle = '#5a4030'; cx.fillRect(X + 6, Y + 8, w - 12, h - 16); cx.strokeStyle = '#1a1a1a'; cx.lineWidth = 5; cx.strokeRect(X + 6, Y + 8, w - 12, h - 16); cx.fillStyle = 'rgba(255,255,255,.25)'; cx.fillRect(X + 10, Y + 10, w - 20, 3); break;
      case 'booth': cx.fillStyle = '#e8eef2'; cx.fillRect(X, Y + 4, w, 12); cx.fillStyle = '#fff'; cx.shadowColor = '#fff'; cx.shadowBlur = 14; cx.fillRect(X + 4, Y + 6, w - 8, 6); cx.shadowBlur = 0; break;
      case 'stairs': cx.fillStyle = '#5d6370'; cx.fillRect(X, Y, w, h); cx.fillStyle = '#ffd23f'; for (let k = 0; k < h / 12; k++) cx.fillRect(X + 2, Y + 4 + k * 12, w - 4, 3); text('MEZZ', X + w / 2, Y - 6, 9, P.mut, 'center', 800); break;
      case 'lumber': sh(); for (let k = 0; k < 6; k++) { cx.fillStyle = k % 2 ? '#a8743a' : '#8a5a2b'; cx.fillRect(X, Y + k * (h / 6), w, h / 6 - 2); } cx.fillStyle = '#6b4520'; for (let k = 0; k < 4; k++) cx.fillRect(X + 10 + k * 40, Y, 6, h); break;
      case 'wrapper': sh(); cx.fillStyle = '#7a8088'; cx.fillRect(X, Y, w, h); cx.strokeStyle = '#4a4f59'; cx.lineWidth = 3; cx.beginPath(); cx.arc(X + w / 2, Y + h / 2, w / 2 - 6, 0, 7); cx.stroke(); cx.save(); cx.translate(X + w / 2, Y + h / 2); cx.rotate(g.wrapT > 0 ? t * 6 : 0); cx.fillStyle = '#c8d8e8'; cx.fillRect(-10, -10, 20, 20); cx.restore(); cx.fillStyle = '#ffd23f'; cx.fillRect(X + w - 8, Y, 8, h); break;
      case 'pallets': sh(); for (let k = 0; k < 4; k++) { cx.fillStyle = '#9a6a3a'; cx.fillRect(X, Y + k * 14, w, 10); } break;
      case 'truck': { const off = g.truckGone ? Math.min(900, g.truckGone * g.truckGone * 120) : 0, Yt = Y + off; cx.fillStyle = 'rgba(0,0,0,.3)'; cx.fillRect(X + 6, Yt + 10, w, h); cx.fillStyle = '#e8ecf0'; cx.fillRect(X, Yt, w, h - 70); cx.fillStyle = '#c8ced6'; for (let k = 0; k < 8; k++) cx.fillRect(X + 4, Yt + 10 + k * 30, w - 8, 2); text('GERARDEN', X + w / 2, Yt + 60, 13, '#1f2a36', 'center', 900); cx.fillStyle = '#2f5d8a'; cx.fillRect(X + 6, Yt + h - 66, w - 12, 60); cx.fillStyle = '#9fd0ff'; cx.fillRect(X + 14, Yt + h - 30, w - 28, 18); cx.fillStyle = '#1e1e1e'; for (const [ax, ay] of [[-4, 40], [w - 2, 40], [-4, 160], [w - 2, 160], [-4, h - 50], [w - 2, h - 50]]) cx.fillRect(X + ax, Yt + ay, 6, 22); break; }
      case 'snowpile': cx.fillStyle = '#f4f7fb'; cx.beginPath(); cx.ellipse(X + w / 2, Y + h / 2 + 6, w / 2, h / 2, 0, 0, 7); cx.fill(); cx.fillStyle = '#dfe7f0'; cx.beginPath(); cx.ellipse(X + w / 2 + 6, Y + h / 2 + 12, w / 3, h / 4, 0, 0, 7); cx.fill(); break;
      case 'tuberack': for (let k = 0; k < w / 64; k++) { cx.fillStyle = '#1f4aa0'; cx.fillRect(X + k * 64 + 28, Y, 8, h); } for (let j = 0; j < 4; j++) { cx.fillStyle = j % 2 ? '#8b95a3' : '#a3acb8'; cx.fillRect(X, Y + 6 + j * 14, w, 8); cx.fillStyle = '#5d6673'; for (let k = 0; k < w; k += 9) cx.fillRect(X + k, Y + 6 + j * 14, 1.5, 8); } break;
      case 'rollers': cx.fillStyle = '#4a4f59'; cx.fillRect(X, Y + 8, w, h - 16); cx.fillStyle = '#9aa3b0'; for (let k = X + 4; k < X + w; k += 14) cx.fillRect(k, Y + 10, 8, h - 20); cx.fillStyle = '#ffd23f'; for (let k = 0; k < w; k += 32) cx.fillRect(X + k, Y + h - 10, 2, 4); break;
      case 'saw': { sh(); cx.fillStyle = '#5d6673'; cx.fillRect(X, Y + 10, w, h - 20); cx.fillStyle = '#d6202a'; cx.fillRect(X + 6, Y + 20, w - 12, 30); cx.fillStyle = '#b8bec8'; const spin = g.mini && g.mini.type === 'saw' ? t * 30 : 0; cx.save(); cx.translate(X + w / 2, Y + h / 2); cx.rotate(spin); cx.beginPath(); cx.arc(0, 0, 22, 0, 7); cx.fill(); cx.strokeStyle = '#6b7280'; cx.lineWidth = 2; for (let k = 0; k < 8; k++) { cx.beginPath(); cx.moveTo(0, 0); cx.lineTo(Math.cos(k) * 20, Math.sin(k) * 20); cx.stroke(); } cx.restore(); text('EVOLUTION', X + w / 2, Y + 32, 8, '#fff', 'center', 900); break; }
      case 'gage': cx.fillStyle = '#222'; rr(X + 4, Y + 4, 24, 18, 3); cx.fill(); cx.fillStyle = '#4ad08a'; cx.globalAlpha = .7; cx.fillRect(X + 7, Y + 7, 18, 12); cx.globalAlpha = 1; break;
      case 'weldtable': sh(); cx.fillStyle = '#5d6370'; cx.fillRect(X, Y, w, h); cx.fillStyle = 'rgba(255,255,255,.12)'; cx.fillRect(X, Y, w, 3); cx.fillStyle = '#3d4450'; cx.fillRect(X + 10, Y + 20, w - 20, 8); break;
      case 'welder': sh(); cx.fillStyle = '#2a5fa0'; cx.fillRect(X + 4, Y + 2, w - 8, h - 6); cx.fillStyle = '#ffd23f'; cx.fillRect(X + 8, Y + 6, 10, 6); break;
      case 'cart': sh(); cx.fillStyle = '#6b7280'; cx.fillRect(X + 2, Y + 4, w - 4, h - 8); cx.fillStyle = '#9aa3b0'; for (let k = 0; k < 3; k++) cx.fillRect(X + 6, Y + 10 + k * 14, w - 12, 4); break;
    }
  }
  function floorTile(c, tx, ty, X, Y, t) {
    if (c === 's' || c === undefined) { cx.fillStyle = '#e9eef5'; cx.fillRect(X, Y, RT, RT); const h = hash(tx, ty); if (h < .3) { cx.fillStyle = '#dbe3ee'; cx.beginPath(); cx.ellipse(X + h * 60, Y + 16, 10, 4, 0, 0, 7); cx.fill(); } if (tx >= 41 && tx <= 47 && ty >= 9 && ty <= 20 || (ty >= 16 && ty <= 19 && tx > 40 && tx < 49)) { cx.fillStyle = '#c9d3e0'; cx.fillRect(X, Y + 8, RT, 4); cx.fillRect(X, Y + 22, RT, 4); } return; }
    if (c === '.' || c === 'o' || c === 'd') { cx.fillStyle = P.card; cx.fillRect(X, Y, RT, RT); cx.strokeStyle = 'rgba(255,255,255,.035)'; cx.lineWidth = 1; cx.strokeRect(X + .5, Y + .5, RT, RT); const h = hash(tx, ty); if (h < .06) { cx.fillStyle = 'rgba(0,0,0,.25)'; cx.beginPath(); cx.ellipse(X + 16, Y + 16, 10 + h * 60, 6, h * 9, 0, 7); cx.fill(); } }
    if (c === ',') { cx.fillStyle = P.pn; cx.fillRect(X, Y, RT, RT); cx.fillStyle = 'rgba(120,140,200,.06)'; if ((tx + ty) % 2) cx.fillRect(X, Y, RT, RT); }
    if (c === 'b') { cx.fillStyle = '#d8dde4'; cx.fillRect(X, Y, RT, RT); cx.strokeStyle = 'rgba(0,0,0,.06)'; cx.strokeRect(X + .5, Y + .5, RT, RT); }
    if (c === 'o') { cx.fillStyle = '#ffd23f'; cx.globalAlpha = .7; for (let k = 0; k < 4; k++) { cx.beginPath(); cx.moveTo(X + k * 8, Y); cx.lineTo(X + k * 8 + 4, Y); cx.lineTo(X + k * 8 + 4 - 4, Y + RT); cx.lineTo(X + k * 8 - 4, Y + RT); cx.fill(); } cx.globalAlpha = 1; }
    if (c === 'd') { cx.fillStyle = '#6b4a2e'; cx.fillRect(X + 2, Y + 2, RT - 4, 4); }
  }
  function wallTile(tx, ty, X, Y) {
    const outside = (FL[ty + 1] && FL[ty + 1][tx] === 's') || (FL[ty - 1] && FL[ty - 1][tx] === 's') || (FL[ty] && (FL[ty][tx + 1] === 's' || FL[ty][tx - 1] === 's'));
    cx.fillStyle = outside ? '#5d6a7a' : P.ln; cx.fillRect(X, Y, RT, RT);
    if (outside) { cx.fillStyle = 'rgba(255,255,255,.12)'; for (let k = 4; k < RT; k += 8) cx.fillRect(X + k, Y, 2, RT); }
    cx.fillStyle = 'rgba(255,255,255,.14)'; cx.fillRect(X, Y, RT, 4);
    if (FL[ty + 1] && FL[ty + 1][tx] !== '#' && FL[ty + 1][tx] !== 's') { cx.fillStyle = 'rgba(0,0,0,.28)'; cx.fillRect(X, Y + RT, RT, 8); }
  }
  g.draw = () => {
    if (g.ready) { const tt = now() * .04; g.cam = { x: (Math.sin(tt) + 1) / 2 * (RMW * RT - VW), y: 6 * RT + (Math.cos(tt * .7) + 1) / 2 * 8 * RT }; }
    const t = now(), cam = g.cam, x0 = Math.max(0, Math.floor(cam.x / RT)), y0 = Math.max(0, Math.floor(cam.y / RT)), x1 = Math.min(RMW - 1, x0 + Math.ceil(VW / RT) + 1), y1 = Math.min(RMH - 1, y0 + Math.ceil(VH / RT) + 1);
    cx.fillStyle = '#e9eef5'; cx.fillRect(0, 0, W, H); cx.save(); cx.scale(RZ, RZ);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) { const c = FL[ty][tx]; if (c !== '#') floorTile(c, tx, ty, tx * RT - cam.x, ty * RT - cam.y, t); }
    for (const fp of g.prints) { cx.fillStyle = 'rgba(120,135,160,' + Math.min(.45, fp.t / 10 * .45) + ')'; cx.beginPath(); cx.ellipse(fp.x - cam.x, fp.y - cam.y, 3, 4.5, 0, 0, 7); cx.fill(); }
    // the yellow walkway lines on the fab floor
    cx.strokeStyle = '#ffd23f'; cx.globalAlpha = .35; cx.lineWidth = 3; cx.setLineDash([16, 10]); cx.beginPath(); cx.moveTo(12 * RT - cam.x, 10.5 * RT - cam.y); cx.lineTo(40 * RT - cam.x, 10.5 * RT - cam.y); cx.moveTo(12.5 * RT - cam.x, 10 * RT - cam.y); cx.lineTo(12.5 * RT - cam.x, 22 * RT - cam.y); cx.stroke(); cx.setLineDash([]); cx.globalAlpha = 1;
    // warm pools of light under the high-bay lights
    cx.globalCompositeOperation = 'lighter';
    for (const [lx2, ly2] of LIGHTS) { const X = lx2 * RT - cam.x, Y = ly2 * RT - cam.y; if (X < -160 || Y < -160 || X > VW + 160 || Y > VH + 160) continue; const gr = cx.createRadialGradient(X, Y, 10, X, Y, 150); gr.addColorStop(0, 'rgba(255,235,190,.10)'); gr.addColorStop(1, 'rgba(255,235,190,0)'); cx.fillStyle = gr; cx.fillRect(X - 150, Y - 150, 300, 300); }
    cx.globalCompositeOperation = 'source-over';
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (FL[ty][tx] === '#') wallTile(tx, ty, tx * RT - cam.x, ty * RT - cam.y);
    // things, then people and foes from back to front
    const draws = [];
    for (const o of OBJS) { const X = o.x0 * RT - cam.x, Y = o.y0 * RT - cam.y, w = (o.x1 - o.x0 + 1) * RT, h = (o.y1 - o.y0 + 1) * RT; if (X > VW || Y > VH || X + w < 0 || Y + h < -40) { if (o.type !== 'truck') continue; } draws.push({ y: (o.y1 + 1) * RT - (o.type === 'truck' ? 999 : 0), f: () => obj(o, X, Y, w, h, t) }); }
    for (const d of g.drops) draws.push({ y: d.y, f: () => { const X = d.x - cam.x, Y = d.y - cam.y + Math.sin(t * 5 + d.x) * 2; if (d.t < 2 && Math.floor(t * 8) % 2) return; if (d.kind === 'bolt') { cx.fillStyle = P.or; cx.beginPath(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; cx.lineTo(X + Math.cos(a) * 7, Y - 8 + Math.sin(a) * 7); } cx.fill(); cx.fillStyle = P.bg; cx.beginPath(); cx.arc(X, Y - 8, 2.5, 0, 7); cx.fill(); } else { cx.fillStyle = '#eee'; cx.fillRect(X - 6, Y - 16, 12, 14); cx.fillStyle = '#6b3e1e'; cx.fillRect(X - 5, Y - 15, 10, 3); } } });
    for (const n of g.npcs) if (!n.hidden) draws.push({ y: n.y, f: () => person(n.x - cam.x, n.y - cam.y, n, n.moving ? t : 0) });
    RPG_GOLD.forEach(([gx, gy], i) => { if (g.gold.includes(i)) return; const X = (gx + .5) * RT - cam.x, Y = (gy + .5) * RT - cam.y + Math.sin(t * 3 + i) * 3; draws.push({ y: (gy + .6) * RT, f: () => {
      cx.fillStyle = 'rgba(255,210,63,.18)'; cx.beginPath(); cx.arc(X, Y, 16 + Math.sin(t * 4 + i) * 3, 0, 7); cx.fill();
      cx.fillStyle = '#ffd23f'; cx.shadowColor = '#ffd23f'; cx.shadowBlur = 14; cx.beginPath(); cx.moveTo(X - 9, Y + 8); cx.lineTo(X + 9, Y + 8); cx.lineTo(X - 9, Y - 10); cx.closePath(); cx.fill(); cx.shadowBlur = 0;
      cx.fillStyle = '#a8820f'; cx.beginPath(); cx.arc(X - 4, Y + 3, 2, 0, 7); cx.fill();
      if (Math.sin(t * 5 + i * 2) > .8) { cx.fillStyle = '#fff'; cx.fillRect(X + 4, Y - 8, 2, 6); cx.fillRect(X + 2, Y - 6, 6, 2); } } }); });
    for (const f of g.foes) draws.push({ y: f.y, f: () => foe(f, f.x - cam.x, f.y - cam.y, t) });
    const p = g.p;
    draws.push({ y: p.y, f: () => { if (p.inv > 0 && Math.floor(t * 14) % 2) return; person(p.x - cam.x, p.y - cam.y, { shirt: '#ff8a1e', vest: true, cap: g.items.includes('PPE') ? '#ff8a1e' : null, hair: '#4a3020', glasses: g.items.includes('PPE'), ppe: true, dir: p.dir, moving: p.moving, carry: g.carry }, p.run / 30);
      if (p.swing > 0) { const [dx, dy] = DIRV[p.dir], a0 = Math.atan2(dy, dx), k = 1 - p.swing / .24, X = p.x - cam.x, Y = p.y - 16 - cam.y; cx.strokeStyle = tool() > 1 ? '#ffd23f' : '#c9a36a'; cx.lineWidth = tool() > 1 ? 4 : 6; cx.globalAlpha = .8; cx.beginPath(); cx.arc(X, Y, 30, a0 - 1.1 + k * 2.2 - .5, a0 - 1.1 + k * 2.2 + .5); cx.stroke(); cx.globalAlpha = 1;
        const ha = a0 - 1.1 + k * 2.2; cx.strokeStyle = '#8a6a3a'; cx.lineWidth = 3; cx.beginPath(); cx.moveTo(X, Y); cx.lineTo(X + Math.cos(ha) * 30, Y + Math.sin(ha) * 30); cx.stroke(); } } });
    draws.sort((a, b) => a.y - b.y); for (const d of draws) d.f();
    for (const s of g.shots) { cx.save(); cx.translate(s.x - cam.x, s.y - cam.y); cx.rotate(s.spin); cx.fillStyle = '#8b95a3'; cx.fillRect(-9, -3, 18, 6); cx.restore(); }
    cx.save(); cx.translate(-cam.x, -cam.y); drawFx(g, 0); cx.restore();
    // falling snow over the yard, light pools inside
    cx.fillStyle = '#fff'; for (let k = 0; k < 60; k++) { const sx = (hash(k, 3) * RMW * RT + Math.sin(t + k) * 10), sy = ((hash(k, 7) * RMH * RT + t * (30 + hash(k, 1) * 30)) % (RMH * RT)); const tx = Math.floor(sx / RT), ty = Math.floor(sy / RT); if (FL[ty] && FL[ty][tx] === 's') { cx.globalAlpha = .8; cx.beginPath(); cx.arc(sx - cam.x, sy - cam.y, 1.5 + hash(k, 2) * 1.5, 0, 7); cx.fill(); } } cx.globalAlpha = 1;
    cx.restore();
    // where to go: a bouncing marker on the target, or an arrow at the edge of the screen
    const tg = target();
    if (tg && !g.dlg && !g.mini && !g.dayEnd) {
      const X = (tg.x - cam.x) * RZ, Y = (tg.y - cam.y - 34) * RZ + Math.sin(t * 5) * 4;
      if (X > 20 && X < W - 20 && Y > 70 && Y < H - 20) { cx.fillStyle = P.or; cx.beginPath(); cx.moveTo(X - 9, Y - 12); cx.lineTo(X + 9, Y - 12); cx.lineTo(X, Y); cx.fill(); }
      else { const a = Math.atan2(Y - H / 2, X - W / 2), ex = W / 2 + Math.cos(a) * (W / 2 - 34), ey = Math.max(84, Math.min(H - 30, H / 2 + Math.sin(a) * (H / 2 - 34))); cx.save(); cx.translate(ex, ey); cx.rotate(a); cx.fillStyle = P.or; cx.shadowColor = P.or; cx.shadowBlur = 10; cx.beginPath(); cx.moveTo(16, 0); cx.lineTo(-8, -11); cx.lineTo(-8, 11); cx.fill(); cx.shadowBlur = 0; cx.restore(); }
    }
    for (const n of g.npcs) { if (n.hidden) continue; const d = near(n, p), X = (n.x - cam.x) * RZ, Y = (n.y - cam.y - 58) * RZ, s = step(), hot = s && s.talk === n.n; if (d < 110 || hot) nameTag(X, Y, n.n, hot); }
    // HUD: the day and the task, level, energy, bolts
    cx.fillStyle = 'rgba(5,6,12,.78)'; cx.fillRect(0, 0, W, 64);
    const D = RPG_DAYS[g.day], s = step();
    text(D.name.toUpperCase(), 14, 16, 15, P.or, 'left', 900); const dw = cx.measureText(D.name.toUpperCase()).width; text(D.title, 24 + dw, 16, 13, P.mut, 'left', 700); const tw = cx.measureText(D.title).width;
    if (g.items.length) { cx.font = '700 11px ' + P.font; let it = g.items.join(' · '); while (cx.measureText(it).width > W - 300 - dw - tw && it.length > 4) it = it.slice(0, -2); text(it, 40 + dw + tw, 17, 11, P.mut, 'left', 700); }
    { cx.font = '700 15px ' + P.font; let gl = s ? '▶ ' + s.goal + (s.clear ? '  (' + g.foes.length + ' left)' : '') : ''; while (cx.measureText(gl).width > W - 270 && gl.length > 4) gl = gl.slice(0, -2); text(gl, 14, 44, 15, '#fff', 'left', 700); }
    { const steps2 = D.steps.length, mins = 7 * 60 + Math.round(Math.min(1, g.step / steps2) * 510 + (g.played % 60) / 60 * 8), hh = Math.floor(mins / 60), mm = mins % 60; text((hh > 12 ? hh - 12 : hh) + ':' + String(mm).padStart(2, '0') + (hh >= 12 ? ' PM' : ' AM'), W - 300, 16, 13, '#fff', 'right', 800); }
    if (g.gold.length) text('◆ ' + g.gold.length + '/6', W - 66, 16, 13, '#ffd23f', 'right', 900);
    text('LV ' + g.lvl, W - 230, 16, 14, P.sk, 'left', 900); const need0 = g.lvl > 1 ? need(g.lvl - 1) : 0; cx.fillStyle = '#222'; cx.fillRect(W - 186, 11, 80, 8); cx.fillStyle = P.sk; cx.fillRect(W - 186, 11, 80 * (g.xp - need0) / (need(g.lvl) - need0), 8);
    text('⬢ ' + g.bolts, W - 16, 16, 14, P.or, 'right', 900);
    text('ENERGY', W - 230, 44, 11, P.mut, 'left', 800); const pw = Math.min(12, 156 / maxE()); for (let k = 0; k < maxE(); k++) { cx.fillStyle = k < g.energy ? (g.energy <= 2 ? P.rd : P.gn) : '#2a2e3a'; rr(W - 172 + k * pw, 38, pw - 3, 12, 2); cx.fill(); }
    if (g.card && !g.ready && !g.over) { cx.globalAlpha = Math.min(1, g.card.t * 2, (3 - g.card.t) * 4); panel(W / 2 - 220, 96, 440, 64, P.or); text(g.card.s, W / 2, 128, 24, P.or, 'center', 900); cx.globalAlpha = 1; }
    // the dialog box
    if (g.dlg) { const d = g.dlg, [who, line] = d.lines[d.i], C = RPG_CREW[who], X = 30, Y = H - 150;
      panel(X, Y, W - 60, 128, P.or);
      cx.fillStyle = '#1a1d28'; rr(X + 14, Y + 14, 96, 100, 10); cx.fill(); cx.save(); rr(X + 14, Y + 14, 96, 100, 10); cx.clip(); cx.translate(X + 62, Y + 120); cx.scale(2, 2); person(0, 0, C ? { ...C, dir: 'down' } : { shirt: '#ff8a1e', vest: true, cap: g.items.includes('PPE') ? '#ff8a1e' : null, hair: '#4a3020', glasses: true, ppe: true, dir: 'down' }, 0); cx.restore();
      text(C ? C.full : 'You', X + 128, Y + 26, 18, P.or, 'left', 900); if (C) text(C.role, X + 128 + cx.measureText(C.full).width + 12, Y + 27, 12, P.mut, 'left', 700);
      const shown = line.slice(0, Math.floor(d.chars)); cx.font = '600 17px ' + P.font; const words = shown.split(' '); let ln = '', ly = Y + 58; for (const wd of words) { if (cx.measureText(ln + wd).width > W - 220) { text(ln, X + 128, ly, 17, '#fff', 'left', 600); ln = ''; ly += 24; } ln += wd + ' '; } text(ln, X + 128, ly, 17, '#fff', 'left', 600);
      if (d.chars >= line.length) { cx.globalAlpha = .5 + Math.sin(t * 6) * .5; text('Space ▸', W - 50, Y + 110, 13, P.sk, 'right', 800); cx.globalAlpha = 1; } }
    if (!g.dlg && !g.mini && !g.menu && !g.dayEnd && !g.credits && !g.ready && !g.over) {
      const fight = tool() && g.foes.some(f => near(f, p) < 110), h = fight ? '' : hint();
      if (h) { cx.font = '800 14px ' + P.font; const w = cx.measureText(h).width + 70; cx.fillStyle = 'rgba(5,6,12,.75)'; rr(W / 2 - w / 2, H - 46, w, 30, 15); cx.fill(); cx.fillStyle = P.or; rr(W / 2 - w / 2 + 6, H - 41, 46, 20, 6); cx.fill(); text('SPACE', W / 2 - w / 2 + 29, H - 31, 10, P.bg, 'center', 900); text(h, W / 2 - w / 2 + 60, H - 31, 14, '#fff', 'left', 800); }
      drawMap(t);
    }
    if (g.savedT > 0 && !g.ready) { cx.globalAlpha = Math.min(1, g.savedT); text('✓ Saved', 14, H - 16, 13, P.gn, 'left', 800); cx.globalAlpha = 1; }
    if (g.menu) drawMenu(t);
    if (g.mini) drawMini(t);
    if (g.dayEnd) { const D2 = RPG_DAYS[g.day]; cx.fillStyle = 'rgba(5,6,12,.6)'; cx.fillRect(0, 0, W, H); panel(W / 2 - 230, H / 2 - 110, 460, 220, P.gn); text(D2.name.toUpperCase() + ': DONE', W / 2, H / 2 - 70, 30, P.gn, 'center', 900); text('Level ' + g.lvl + '  ·  ' + g.xp + ' XP  ·  ' + g.bolts + ' bolts', W / 2, H / 2 - 24, 17, '#fff', 'center', 700); text(g.day < 4 ? 'Tomorrow: ' + RPG_DAYS[g.day + 1].name + ', ' + RPG_DAYS[g.day + 1].title : '', W / 2, H / 2 + 12, 15, P.mut, 'center', 700); text('Your week is saved.', W / 2, H / 2 + 40, 13, P.mut, 'center', 600); if (g.dayEnd.t > .8) { cx.globalAlpha = .5 + Math.sin(t * 5) * .5; text('Space for the next morning', W / 2, H / 2 + 80, 17, P.sk, 'center', 800); cx.globalAlpha = 1; } }
    if (g.credits) { const c = g.credits.t; cx.fillStyle = 'rgba(5,6,12,' + Math.min(.92, c * .8) + ')'; cx.fillRect(0, 0, W, H);
      const roll = [['FIRST WEEK AT GERARDEN', '', 34, P.or], ['', '', 20], ['Starring the crew of Gerarden Fabrication', '', 16, P.mut], ['', '', 16]].concat(Object.values(RPG_CREW).map(c2 => [c2.full, c2.role, 22, '#fff'])).concat([['', '', 20], ['and you, the new hire', '', 22, P.gn], ['', '', 30], ['Made for the crew. No dust bunnies were harmed.', '', 14, P.mut]]);
      let y = H + 20 - c * 52; for (const [a, b, sz, col] of roll) { if (y > 60 && y < H + 40) { text(a, W / 2, y, sz, col || '#fff', 'center', 900); if (b) text(b, W / 2, y + 22, 13, P.mut, 'center', 700); } y += sz + (b ? 34 : 16); }
      if (c > 1.5) { cx.globalAlpha = .4 + Math.sin(t * 4) * .3; text('Space to skip', W - 20, H - 20, 12, P.mut, 'right', 700); cx.globalAlpha = 1; } }
    if (g.faint > 0) { cx.fillStyle = 'rgba(0,0,0,' + Math.min(.85, (2.2 - g.faint) * .6) + ')'; cx.fillRect(0, 0, W, H); }
    if (g.fade > 0) { cx.fillStyle = 'rgba(0,0,0,' + g.fade + ')'; cx.fillRect(0, 0, W, H); }
    vignette();
    if (g.ready) drawTitle(t); else drawMsg(g);
  };
  let mapC = null;
  function drawMap(t) {
    const S = 3, mw = RMW * S, mh = RMH * S, X0 = W - mw - 12, Y0 = H - mh - 12;
    if (!mapC) { mapC = document.createElement('canvas'); mapC.width = mw; mapC.height = mh; const m = mapC.getContext('2d');
      for (let y = 0; y < RMH; y++) for (let x = 0; x < RMW; x++) { const c = FL[y][x], o = OCC[y][x]; m.fillStyle = c === '#' ? '#5d6a7a' : c === 's' ? '#cfd8e4' : c === 'b' ? '#bfc6d0' : c === ',' ? '#3a4660' : '#2a2f3c'; if (o && o.type !== 'fence') m.fillStyle = o.type === 'laser' ? '#2f6fb4' : o.type === 'truck' ? '#e8ecf0' : '#4a5160'; m.fillRect(x * S, y * S, S, S); } }
    cx.globalAlpha = .9; cx.fillStyle = 'rgba(5,6,12,.7)'; cx.fillRect(X0 - 4, Y0 - 4, mw + 8, mh + 8); cx.drawImage(mapC, X0, Y0); cx.globalAlpha = 1;
    cx.strokeStyle = 'rgba(255,255,255,.6)'; cx.lineWidth = 1; cx.strokeRect(X0 + g.cam.x / RT * S, Y0 + g.cam.y / RT * S, VW / RT * S, VH / RT * S);
    for (const f of g.foes) { cx.fillStyle = P.rd; cx.fillRect(X0 + f.x / RT * S - 1, Y0 + f.y / RT * S - 1, 3, 3); }
    const tg = target(); if (tg) { cx.fillStyle = P.or; cx.beginPath(); cx.arc(X0 + tg.x / RT * S, Y0 + tg.y / RT * S, 3 + Math.sin(t * 6), 0, 7); cx.fill(); }
    cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(X0 + g.p.x / RT * S, Y0 + g.p.y / RT * S, 2.6, 0, 7); cx.fill();
  }
  function drawMenu(t) {
    const m = g.menu; panel(W / 2 - 230, 140, 460, 300, P.or); text('VENDING MACHINE', W / 2, 168, 20, P.or, 'center', 900); text('You have ⬢ ' + g.bolts + ' bolts', W / 2, 194, 14, P.mut, 'center', 700);
    RPG_VEND.forEach((it, i) => { const Y = 228 + i * 46, sel = m.i === i, have = g.up[it.id] || 0; if (sel) { cx.fillStyle = 'rgba(255,156,56,.18)'; rr(W / 2 - 210, Y - 18, 420, 38, 8); cx.fill(); }
      text((sel ? '▶ ' : '') + it.name, W / 2 - 196, Y - 2, 17, sel ? P.or : '#fff', 'left', 800); if (it.desc) text(it.desc + (it.max > 1 ? '  (' + have + '/' + it.max + ')' : have ? '  (owned)' : ''), W / 2 - 196, Y + 13, 11, P.mut, 'left', 600);
      if (it.cost) text('⬢ ' + it.cost, W / 2 + 196, Y + 2, 16, have >= it.max ? P.mut : g.bolts >= it.cost ? P.gn : P.rd, 'right', 900); });
    text(m.msg || '↑ ↓ choose  ·  Space buy', W / 2, 420, 13, m.msg ? P.or : P.mut, 'center', 700);
  }
  function drawTitle(t) {
    cx.fillStyle = 'rgba(5,6,12,.55)'; cx.fillRect(0, 0, W, H);
    cx.shadowColor = P.or; cx.shadowBlur = 24; text('FIRST WEEK', W / 2, 70, 52, P.or, 'center', 900); cx.shadowBlur = 0; text('AT GERARDEN FABRICATION', W / 2, 112, 22, '#fff', 'center', 900);
    text('A top-down RPG. You are the new hire. Make it to Friday.', W / 2, 142, 14, P.mut, 'center', 600);
    for (let i = 0; i < 3; i++) { const inf = slotInfo(i), Y = 178 + i * 74, sel = g.slot === i; panel(W / 2 - 260, Y, 520, 62, sel ? P.or : P.ln);
      text('SLOT ' + (i + 1), W / 2 - 244, Y + 18, 12, sel ? P.or : P.mut, 'left', 900); text(inf.line, W / 2 - 244, Y + 38, 15, inf.done ? P.gn : inf.empty ? P.mut : '#fff', 'left', 800); if (inf.sub) text(inf.sub, W / 2 - 244, Y + 54, 11, P.mut, 'left', 600);
      if (sel) { cx.globalAlpha = .5 + Math.sin(t * 5) * .5; text(inf.empty ? 'Space: start' : inf.done ? 'Space: play again' : 'Space: continue', W / 2 + 244, Y + 30, 13, P.sk, 'right', 900); cx.globalAlpha = 1; }
      if (g.confirm === i) text('Press N again to erase this slot', W / 2 + 244, Y + 50, 11, P.rd, 'right', 800); }
    text('↑ ↓ choose a slot  ·  Space play  ·  N erases the chosen slot', W / 2, 410, 13, P.mut, 'center', 700);
    const crew = Object.values(RPG_CREW); cx.save(); crew.forEach((c, i) => { const x = W / 2 - (crew.length - 1) * 30 + i * 60, y = 520 + Math.abs(Math.sin(t * 3 + i)) * -4; cx.save(); cx.translate(x, y); cx.scale(1.3, 1.3); person(0, 0, { ...c, dir: 'down' }, 0); cx.restore(); text(c.full.replace(/ ".*"/, '').replace(/^Zach.*/, 'Sticks').replace(/^Antonio.*/, 'Tone'), x, y + 18, 11, P.mut, 'center', 800); }); cx.restore();
    text('Best ' + (best[g.id] || 0), W / 2, H - 14, 12, P.mut, 'center', 700);
  }
  function drawMini(t) {
    const m = g.mini; cx.fillStyle = 'rgba(5,6,12,.72)'; cx.fillRect(0, 64, W, H - 64);
    if (m.type === 'saw') {
      panel(40, 120, W - 80, 380, P.or); text('THE SAW  ·  CUT ' + Math.min(3, m.i + 1) + ' OF 3', W / 2, 150, 20, P.or, 'center', 900);
      const want = m.cuts[Math.min(2, m.i)]; text('Cut list says: ' + frac(want), W / 2, 186, 26, '#fff', 'center', 900);
      const x0 = 80, x1 = W - 80, px = v => x0 + v / 36 * (x1 - x0), Y = 300;
      cx.fillStyle = '#e8c547'; cx.fillRect(x0 - 10, Y - 40, x1 - x0 + 20, 60); cx.fillStyle = '#c9a72e'; cx.fillRect(x0 - 10, Y + 14, x1 - x0 + 20, 6);
      for (let k = 0; k <= 36 * 4; k++) { const v = k / 4, X = px(v), big = k % 4 === 0; cx.fillStyle = '#1a1a1a'; cx.fillRect(X, Y - 40, 1.5, big ? 22 : k % 2 === 0 ? 14 : 9); if (big && v % 2 === 0) text(String(v), X, Y - 6, 13, '#1a1a1a', 'center', 800); }
      cx.fillStyle = 'rgba(74,208,138,.5)'; cx.fillRect(px(want - .25), Y - 44, px(want + .25) - px(want - .25), 68); cx.fillStyle = P.gn; cx.fillRect(px(want) - 1, Y - 48, 2, 76);
      const X = px(m.pos); cx.fillStyle = '#d6202a'; cx.beginPath(); cx.moveTo(X, Y - 46); cx.lineTo(X - 10, Y - 64); cx.lineTo(X + 10, Y - 64); cx.fill(); cx.fillRect(X - 1, Y - 46, 2, 70);
      text(m.wait ? m.msg : (m.msg || 'Space stops the blade on the green line.'), W / 2, 400, 18, m.wait && m.res[m.res.length - 1] <= .25 ? P.gn : m.wait ? P.rd : P.mut, 'center', 700);
      text(m.res.map(e => e <= .25 ? '✓' : '✗').join('  '), W / 2, 446, 24, P.ink, 'center', 900);
    }
    if (m.type === 'laser') {
      panel(120, 110, W - 240, 400, P.sk); text("MISS DAISY  ·  PART " + Math.min(3, m.round + 1) + ' OF 3', W / 2, 140, 20, P.sk, 'center', 900);
      const pos = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] };
      ARROWS.forEach((a, i) => { const [dx, dy] = pos[a], X = W / 2 + dx * 90, Y = 320 + dy * 90, lit = m.lit === i; cx.fillStyle = lit ? P.or : '#2a2e3a'; if (lit) { cx.shadowColor = P.or; cx.shadowBlur = 24; } rr(X - 38, Y - 38, 76, 76, 14); cx.fill(); cx.shadowBlur = 0; cx.strokeStyle = P.sk; cx.lineWidth = 2; cx.stroke(); text(['▲', '▶', '▼', '◀'][i], X, Y + 2, 30, lit ? P.bg : P.sk, 'center', 900); });
      text(m.phase === 'show' ? 'Watch Daisy...' : m.phase === 'input' ? 'Your turn: ' + m.idx + ' of ' + m.seq.length : m.phase === 'done' ? 'Parts cut!' : 'Nice.', W / 2, 470, 18, m.phase === 'input' ? P.or : P.mut, 'center', 800);
      if (m.msg && m.phase !== 'show') text(m.msg, W / 2, 180, 14, P.mut, 'center', 700);
    }
    if (m.type === 'weld') {
      panel(40, 110, W - 80, 420, P.or); text('WELD  ·  SEAM ' + Math.min(2, m.seam + 1) + ' OF 2', W / 2, 140, 20, P.or, 'center', 900);
      cx.fillStyle = '#4a4f59'; cx.fillRect(100, 200, W - 200, 260); cx.fillStyle = '#5d6370'; cx.fillRect(100, 200, W - 200, 6);
      cx.strokeStyle = '#1e2128'; cx.lineWidth = 5; cx.beginPath(); for (let x = 140; x <= 660; x += 6) { const y = seamY(x, m.seam); x === 140 ? cx.moveTo(x, y) : cx.lineTo(x, y); } cx.stroke();
      for (const [x, y, on] of m.pts) { cx.fillStyle = on ? '#c8ccd2' : '#8a6a4a'; cx.beginPath(); cx.arc(x, y, on ? 5 : 4, 0, 7); cx.fill(); }
      for (let i = 0; i < m.pts.length; i += 3) { const [x, y, on] = m.pts[i]; if (on) { cx.strokeStyle = 'rgba(0,0,0,.25)'; cx.lineWidth = 1; cx.beginPath(); cx.arc(x, y, 5, -1.2, 1.2); cx.stroke(); } }
      for (const q of m.sparks) { cx.globalAlpha = q.t / .4; cx.fillStyle = Math.random() < .5 ? '#ffd23f' : P.or; cx.fillRect(q.x - 1, q.y - 1, 3, 3); } cx.globalAlpha = 1;
      if (!m.wait) { cx.fillStyle = '#fff'; cx.shadowColor = '#9fe7ff'; cx.shadowBlur = keys.action ? 40 : 6; cx.beginPath(); cx.arc(m.tx, m.ty, keys.action ? 7 : 4, 0, 7); cx.fill(); cx.shadowBlur = 0; cx.strokeStyle = '#2a5fa0'; cx.lineWidth = 6; cx.beginPath(); cx.moveTo(m.tx + 6, m.ty - 6); cx.lineTo(m.tx + 40, m.ty - 50); cx.stroke(); }
      const acc = m.total ? Math.round(m.good / m.total * 100) : 0; text(m.wait ? m.msg : 'On the seam: ' + acc + '%   (70% passes)', W / 2, 490, 17, m.wait ? (m.msg.startsWith('Good') ? P.gn : P.rd) : P.mut, 'center', 700);
      if (m.msg && !m.wait) text(m.msg, W / 2, 176, 14, P.mut, 'center', 700);
    }
  }
  g._world = W0; g._step = () => step(); g._target = target; g._interact = interact; g._mini = () => g.mini; g._seamY = seamY; g._days = RPG_DAYS; g._blocked = blocked; g._spawn = spawn; g._startMini = startMini;
  return g;
}


// ===================================================== GFD: an open-world, top-down game around the shop
// Snowy countryside (the shop on Water Division Rd, farms, the sawmill, the Kwick Stop), Highway 29 east past the
// county line, and a small city with a frozen river, a steel yard, a rival shop and the Stadium. Cars crash, people
// get knocked over and get back up, the sheriff chases you. Nobody dies.
const GT = 32, GW = 180, GH = 116;
const G_CITY_X = [106, 118, 130, 152, 164, 176], G_CITY_Y = [10, 22, 34, 46, 60, 74, 86, 98, 110];
function gfdWorld() {
  const T = Array.from({ length: GH }, () => Array(GW).fill('n')), S = Array.from({ length: GH }, () => new Uint8Array(GW));
  const B = [], roads = [], trees = [], deco = [], R = seeded(29);
  const fill = (x0, y0, x1, y1, c) => { for (let y = Math.max(0, y0); y <= Math.min(GH - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(GW - 1, x1); x++) T[y][x] = c; };
  const road = (h, c, a0, a1, half = 2, kind = 'road') => { roads.push({ h, c, a0, a1, half, kind }); if (h) fill(a0, c - half, a1, c + half - 1, kind === 'hwy' ? 'h' : 'r'); else fill(c - half, a0, c + half - 1, a1, 'r'); };
  const bld = (x0, y0, x1, y1, o = {}) => { const b = { x0, y0, x1, y1, roof: o.roof || pick(['#6b7280', '#7c6f64', '#5d6a7a', '#8a8f98', '#6e6258', '#596273']), h: o.h || 1 + Math.floor(R() * 3), ...o }; B.push(b); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { T[y][x] = 'b'; S[y][x] = 1; } return b; };
  // fields and the frozen river first; roads go over them
  for (const [x0, y0, x1, y1] of [[24, 26, 46, 56], [54, 64, 76, 94], [24, 64, 46, 94], [84, 26, 100, 54], [6, 30, 16, 56], [84, 68, 100, 94]]) fill(x0, y0, x1, y1, 'f');
  fill(138, 0, 141, GH - 1, 'i');
  road(true, 60, 0, GW - 1, 3, 'hwy');                                                        // Highway 29
  for (const c of [20, 50, 80]) road(false, c, 2, GH - 3);                                    // the rural roads (50 is Water Division Rd)
  for (const c of [22, 98]) road(true, c, 2, 105);
  for (const c of G_CITY_X) road(false, c, 8, c >= 164 ? 87 : 112);
  for (const c of G_CITY_Y) if (c !== 60) road(true, c, 104, c >= 98 ? 153 : 177);
  // sidewalks along the city streets
  for (let y = 6; y < GH; y++) for (let x = 102; x < GW; x++) if (T[y][x] === 'n' && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const c = (T[y + dy] || [])[x + dx]; return c === 'r' || c === 'h'; })) T[y][x] = 's';
  // city blocks
  const half = c => c === 60 ? 3 : 2, place = {};
  for (let i = 0; i < G_CITY_X.length - 1; i++) for (let j = 0; j < G_CITY_Y.length - 1; j++) {
    const x0 = G_CITY_X[i] + half(G_CITY_X[i]) + 1, x1 = G_CITY_X[i + 1] - half(G_CITY_X[i + 1]) - 2, y0 = G_CITY_Y[j] + half(G_CITY_Y[j]) + 1, y1 = G_CITY_Y[j + 1] - half(G_CITY_Y[j + 1]) - 2;
    if (i >= 3 && j >= 6) continue;                                                           // the Stadium goes here
    if (i === 2) { fill(x0, y0, x1, y1, 'n'); for (let k = 0; k < 5; k++) trees.push([x0 + 1 + R() * 4, y0 + 1 + R() * (y1 - y0 - 1)], [x1 - 1 - R() * 4, y0 + 1 + R() * (y1 - y0 - 1)]); fill(138, y0, 141, y1, 'i'); continue; }   // the river parks
    const key = i + ',' + j;
    if (key === '0,0') { place.steel = [x0 + 4, y1 + 1]; fill(x0, y0, x1, y1, 'p'); bld(x0, y0, x1, y0 + 2, { roof: '#2f5d8a', label: 'IRON SUPPLY', h: 2 }); deco.push({ type: 'steel', x0, y0: y0 + 4, x1, y1: y1 - 1 }); continue; }
    if (key === '3,1') { place.rival = [x0 + 5, y1 + 1]; bld(x0, y0, x1, y1 - 3, { roof: '#7a3b2e', label: 'HACK & SLAG FAB', h: 2 }); fill(x0, y1 - 2, x1, y1, 'p'); continue; }
    if (key === '1,2') { place.lot = [x0 + 4, y0 + 4]; fill(x0, y0, x1, y1, 'p'); continue; }
    if (key === '4,4') { place.customer = [x0 + 4, y1 + 1]; bld(x0, y0, x1, y1 - 3, { roof: '#8a6a4a', label: 'THE LOFTS', h: 3 }); fill(x0, y1 - 2, x1, y1, 'p'); continue; }
    if (key === '1,4') { bld(x0, y0, x1, y1, { roof: '#55606e', label: 'SHERIFF', h: 2 }); continue; }
    if (R() < .14) { fill(x0, y0, x1, y1, 'n'); for (let k = 0; k < 6; k++) trees.push([x0 + .5 + R() * (x1 - x0), y0 + .5 + R() * (y1 - y0)]); continue; }
    if (R() < .25) { bld(x0, y0, x1, y1); continue; }
    const mx = Math.floor((x0 + x1) / 2); if (R() < .5) { bld(x0, y0, mx, y1); bld(mx + 1, y0, x1, y1); } else { const my = Math.floor((y0 + y1) / 2); bld(x0, y0, x1, my); bld(x0, my + 1, x1, y1); }
  }
  // the Stadium
  fill(154, 88, 177, 113, 'p'); const st = bld(157, 91, 174, 110, { roof: '#2e5a3a', label: 'THE STADIUM', h: 4, stadium: true }); place.stadium = [165.5, 89];
  // the shop on Water Division Rd: building, yard, Mason's booth door, and a forklift
  fill(52, 34, 68, 51, 'p'); bld(55, 35, 67, 43, { roof: '#d9dde3', label: 'GERARDEN FABRICATION', h: 2, shop: true }); place.shop = [60, 48]; place.booth = [53.2, 39];
  bld(56, 52, 64, 55, { roof: '#9aa3b0', label: 'EXPANSION', h: 1 }); fill(52, 52, 55, 55, 'p');
  // the Kwick Stop on the highway, the sawmill up north, farms
  fill(82, 64, 94, 72, 'p'); bld(88, 66, 93, 71, { roof: '#c0392b', label: 'KWICK STOP', h: 1 }); deco.push({ type: 'pumps', x0: 83, y0: 66, x1: 86, y1: 70 }); place.kwik = [85, 64];
  fill(6, 6, 16, 18, 'g'); bld(7, 7, 12, 11, { roof: '#6b4a2e', label: 'SAWMILL', h: 2 }); deco.push({ type: 'logs', x0: 7, y0: 14, x1: 15, y1: 17 }); place.sawmill = [17, 12];
  for (const [x, y] of [[36, 66], [66, 101], [40, 14], [90, 46], [8, 66]]) { bld(x, y, x + 4, y + 3, { roof: '#9b2d20', barn: true, h: 2 }); trees.push([x + 6, y + 1]); }
  // pine trees across the countryside, not on roads or fields
  for (let k = 0; k < 520; k++) { const x = 1 + R() * 100, y = 1 + R() * (GH - 2), tx = Math.floor(x), ty = Math.floor(y); if (T[ty][tx] === 'n' && ![[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]].some(([dx, dy]) => 'rhpbf'.includes((T[ty + dy] || [])[tx + dx] || ''))) trees.push([x, y]); }
  for (const [x, y] of trees) { const tx = Math.floor(x), ty = Math.floor(y); if (T[ty] && T[ty][tx] !== undefined) S[ty][tx] = 1; }
  // scrap piles to collect
  const scrap = []; for (let k = 0; k < 400 && scrap.length < 24; k++) { const x = 2 + Math.floor(R() * (GW - 4)), y = 2 + Math.floor(R() * (GH - 4)); if ((T[y][x] === 'n' || T[y][x] === 's' || T[y][x] === 'g') && !S[y][x] && 'rh'.includes((T[y + 1] || [])[x] || '') === false && scrap.every(([a, b]) => Math.abs(a - x) + Math.abs(b - y) > 12)) scrap.push([x + .5, y + .5]); }
  return { T, S, B, roads, trees, deco, place, scrap };
}
const G_VEH = {
  sedan: { len: 44, wid: 22, max: 320, acc: 260, turn: 2.7, hp: 100, colors: ['#c0392b', '#2f6fb4', '#e8ecf0', '#2b2b33', '#8a8f98', '#27ae60', '#d35400'] },
  pickup: { len: 50, wid: 24, max: 300, acc: 240, turn: 2.5, hp: 120, colors: ['#7a3b2e', '#1f4a7a', '#55606e', '#e8ecf0'] },
  gfd: { len: 78, wid: 30, max: 250, acc: 170, turn: 1.9, hp: 200, colors: ['#e8ecf0'] },
  sheriff: { len: 46, wid: 22, max: 265, acc: 200, turn: 2.4, hp: 140, colors: ['#e9e2c9'] },
  plow: { len: 62, wid: 30, max: 190, acc: 150, turn: 1.8, hp: 220, colors: ['#e67e22'] },
  semi: { len: 112, wid: 30, max: 230, acc: 130, turn: 1.5, hp: 260, colors: ['#2f5d8a', '#7a3b2e', '#e8ecf0'] },
  forklift: { len: 32, wid: 20, max: 110, acc: 200, turn: 3.4, hp: 80, colors: ['#e6b800'] },
  tractor: { len: 40, wid: 26, max: 120, acc: 160, turn: 2.6, hp: 140, colors: ['#2e7d32', '#b71c1c'] },
};
const G_MISSIONS = [
  { who: 'Codey', name: 'Joyride', pay: 500, steps: [
    { say: [['Codey', 'Somebody took the company truck for a joyride. It is tearing around town.'], ['Codey', 'Take my pickup, it is by the gate. Bump the truck three times and they will give up.'], ['Codey', 'Or get it stopped, hop out, and pull them out of the cab. Space does both.']] },
    { getin: 'any', spawnCodey: true, text: "Get in Codey's pickup by the gate (or any car)" },
    { spawnJoy: true, text: 'Find the GFD truck in town' },
    { ram: true, text: 'Bump the GFD truck 3 times, or stop it and pull them out (Space)' },
    { getin: 'gfd', text: 'Get in the GFD truck' },
    { goto: 'shop', need: 'gfd', text: 'Bring the truck back to the shop' },
    { say: [['Codey', 'There she is. A little dented. Like all of us.']] } ] },
  { who: 'Kyle', name: 'Steel Run', pay: 800, steps: [
    { say: [['Kyle', 'We are out of 11 gauge and Daisy is hungry. Iron Supply has our order.'], ['Kyle', 'Take the truck. Two and a half minutes. Steel does not like potholes. Neither does Daisy.']] },
    { getin: 'gfd', text: 'Get in the GFD truck', truck: true },
    { goto: 'steel', need: 'gfd', text: 'Drive to Iron Supply in the city', timer: 150 },
    { wait: 3, text: 'Loading steel. Hold still.' },
    { goto: 'shop', need: 'gfd', text: 'Get the steel back to the shop', cargo: 'Steel' },
    { say: [['Kyle', 'Daisy says thank you. Daisy does not actually talk. But she would.']] } ] },
  { who: 'Tone', name: 'Walnut', pay: 700, steps: [
    { say: [['Tone', 'Good morning! The sawmill has our walnut. Beautiful planks.'], ['Tone', 'The north roads are all snow. Drive like it is your grandma in the back.']] },
    { getin: 'gfd', text: 'Get in the GFD truck', truck: true },
    { goto: 'sawmill', need: 'gfd', text: 'Drive to the sawmill up north', timer: 120 },
    { wait: 3, text: 'Loading walnut. Hold still.' },
    { goto: 'shop', need: 'gfd', text: 'Bring the walnut back to the shop', cargo: 'Walnut' },
    { say: [['Tone', 'Look at that grain! You did good.']] } ] },
  { who: 'Josh', name: 'Rush Delivery', pay: 1000, steps: [
    { say: [['Josh', 'A dining table for The Lofts, downtown. They want it in three minutes.'], ['Josh', 'I would do it but I am on second shift. Hit every checkpoint and do not scratch it.']] },
    { getin: 'gfd', text: 'Get in the GFD truck', truck: true },
    { goto: 'cp1', need: 'gfd', text: 'Checkpoint 1: the county line', timer: 180, cargo: 'Table' },
    { goto: 'cp2', need: 'gfd', text: 'Checkpoint 2: over the river' },
    { goto: 'customer', need: 'gfd', text: 'Deliver to The Lofts' },
    { say: [['Josh', 'They love it. They tipped. I am keeping the tip.']] } ] },
  { who: 'Dennis', name: 'The RazorGage Job', pay: 1200, steps: [
    { say: [['Dennis', 'Hack & Slag Fab borrowed our RazorGage tablet at the trade show. They are not giving it back.'], ['Dennis', 'Go get it. Their yard is in the city. They will call the sheriff, so be quick.']] },
    { goto: 'rival', text: 'Go to Hack & Slag Fab in the city' },
    { goto: 'rivalIn', need: 'foot', text: 'Get out and grab the tablet from their yard', r: 40 },
    { wanted: 2, text: 'Got it! Get away' },
    { lose: true, text: 'Lose the sheriff (or get a respray at the shop)' },
    { goto: 'shop', text: 'Bring the tablet back to the shop' },
    { say: [['Dennis', 'Our RazorGage. With their stickers on it. Classic.']] } ] },
  { who: 'Sticks', name: 'Coffee Run', pay: 400, steps: [
    { say: [['Sticks', 'Twelve coffees from the Kwick Stop. Hot. Not lukewarm. Hot.'], ['Sticks', 'You have about a minute and a half before they go cold.']] },
    { goto: 'kwik', text: 'Get to the Kwick Stop', timer: 90 },
    { wait: 2, text: 'Twelve coffees, two trays. Hold still.' },
    { goto: 'shop', text: 'Back to the shop before they go cold', cargo: 'Coffee' },
    { say: [['Sticks', 'Still hot. You are alright.']] } ] },
  { who: 'Codey', name: 'The Big One', pay: 5000, steps: [
    { say: [['Codey', 'The big job: twelve tables for the holiday party at the Stadium. Tonight.'], ['Dave', 'Small problem. I forgot to renew the truck registration. The sheriff thinks it is stolen.'], ['Codey', 'Just get it there.']] },
    { getin: 'gfd', text: 'Get in the GFD truck', truck: true },
    { wanted: 2, text: 'The sheriff is on you. Mason can respray the truck for $50' },
    { goto: 'stadium', need: 'gfd', text: 'Deliver to the Stadium', cargo: 'Tables' },
    { say: [['Codey', 'Every table, on time, at the Stadium. Gerarden Fabrication, everybody.'], ['Dave', 'And I renewed the registration. Just now. On my phone.']], finish: true } ] },
];
function gfd() {
  const g = { id: 'gfd', title: 'GFD', howto: 'Open world around the shop. Missions from the crew. The sheriff is watching.', score: 0, ready: true,
    tips: ['On foot: arrows walk, Space gets in a car or talks, F punches. Driving: Up gas, Down brake, F honks, Space gets out.', 'Mission markers glow at the shop. Mason\'s booth at the shop resprays your car and clears your stars.'],
    controls: [[['↑', '↓', '←', '→'], 'walk / drive'], [['Space'], 'get in or out, talk'], [['F'], 'punch / horn'], [['R'], 'retry a mission'], [['N'], 'new game (title)'], [['P'], 'pause'], [['Esc'], 'close']] };
  const Wd = gfdWorld(), T = Wd.T, S = Wd.S, PL = Wd.place;
  PL.cp1 = [100, 60]; PL.cp2 = [140, 46]; PL.rivalIn = [PL.rival[0], PL.rival[1] - 2];
  const SAVE = 'fleet-gfd', load = () => { try { return JSON.parse(localStorage.getItem(SAVE) || 'null'); } catch { return null; } }, save = v => { try { v ? localStorage.setItem(SAVE, JSON.stringify(v)) : localStorage.removeItem(SAVE); } catch {} };
  const fresh = () => { g.m = 0; g.cash = 200; g.scrap = []; g.played = 0; g.tod = 14.5; };
  fresh();
  const sv = load(); if (sv && !sv.done) { Object.assign(g, sv); g.howto = 'Continue: next up, ' + (G_MISSIONS[g.m] ? G_MISSIONS[g.m].who + "'s " + G_MISSIONS[g.m].name : 'free roam') + '. N starts over.'; }
  const keep = () => { if (g.ready || g.over) return; save({ m: g.m, cash: g.cash, scrap: g.scrap.slice(), played: Math.round(g.played), tod: Math.round(g.tod * 10) / 10, savedAt: Date.now() }); g.savedT = 1.5; g.saveClock = 0; };
  const rescore = () => { g.score = Math.round(g.cash + g.m * 1000); };
  // ---- the world ----
  const tile = (x, y) => { const tx = Math.floor(x / GT), ty = Math.floor(y / GT); return (T[ty] || [])[tx]; };
  const solidAt = (x, y) => { const tx = Math.floor(x / GT), ty = Math.floor(y / GT); return tx < 0 || ty < 0 || tx >= GW || ty >= GH || !!S[ty][tx]; };
  const P2 = n => ({ x: PL[n][0] * GT, y: PL[n][1] * GT });
  let vid = 0;
  const mkCar = (type, x, y, a, o = {}) => { const V = G_VEH[type]; const c = { id: ++vid, type, x, y, a, vx: 0, vy: 0, v: 0, hp: V.hp, color: o.color || pick(V.colors), driver: o.driver || 'none', steer: 0, ...o }; g.cars.push(c); return c; };
  const shopTruck = () => { let t = g.cars.find(c => c.tag === 'gfd'); if (!t || t.hp <= 0) { if (t) g.cars = g.cars.filter(c => c !== t); t = mkCar('gfd', 63 * GT, 48.5 * GT, Math.PI, { tag: 'gfd', color: '#e8ecf0' }); } return t; };
  const reset = () => {
    g.cars = []; g.peds = []; g.drops = []; g.retryI = null; g.stars = 0; g.seen = 0; g.mis = null; g.dlg = null; g.busted = 0; g.ko = 0; g.fx = []; g.sirenT = 0;
    g.p = { x: 60 * GT, y: 50 * GT, dir: 'up', moving: false, run: 0, hp: 100, inv: 0, car: null };
    mkCar('forklift', 66 * GT, 46 * GT, Math.PI / 2, { tag: 'fork' }); mkCar('tractor', 31 * GT, 67 * GT, 0, {}); mkCar('plow', 21 * GT, 40 * GT, Math.PI / 2);
    if (g.m > 0) shopTruck();
    g.cam = { x: g.p.x - 400, y: g.p.y - 300, z: 1.1 };
  };
  reset();
  g.onStart = () => { sfx('power'); keep(); say(g, g.m < G_MISSIONS.length ? 'Go see ' + G_MISSIONS[g.m].who + ' in the shop yard.' : 'Free roam. The county is yours.', 2.6); };
  g.stats = () => ['Missions ' + Math.min(g.m, G_MISSIONS.length) + '/' + G_MISSIONS.length + '  ·  $' + g.cash.toLocaleString() + '  ·  scrap ' + g.scrap.length + '/' + Wd.scrap.length];
  // ---- traffic on the roads ----
  // Each driver keeps a place on a road (road, direction, distance along it). The car itself follows that place
  // and turns toward it at a car's pace, so a turn at a crossing is a curve, not a jump.
  const roadAt = (x, y) => Wd.roads.find(r => r.h ? Math.abs(y - r.c * GT) <= r.half * GT && x >= r.a0 * GT && x <= (r.a1 + 1) * GT : Math.abs(x - r.c * GT) <= r.half * GT && y >= r.a0 * GT && y <= (r.a1 + 1) * GT);
  const laneOff = (r, dir) => (r.kind === 'hwy' ? 1.6 : .95) * GT * (r.h ? dir : -dir);
  const laneAt = (r, dir, s) => r.h ? { x: s, y: r.c * GT + laneOff(r, dir), a: dir > 0 ? 0 : Math.PI } : { x: r.c * GT + laneOff(r, dir), y: s, a: dir > 0 ? Math.PI / 2 : -Math.PI / 2 };
  const placeAI = (c, r, dir, s, snap) => { c.road = r; c.dir = dir; c.s = s; const q = laneAt(r, dir, s); c.tx = q.x; c.ty = q.y; c.ta = q.a; if (snap) { c.x = q.x; c.y = q.y; c.a = q.a; } };
  const clearAt = (x, y, r, skip) => !g.cars.some(o => o !== skip && Math.abs(o.x - x) < r && Math.abs(o.y - y) < r && Math.hypot(o.x - x, o.y - y) < r);
  const spawnTraffic = () => {
    const p = g.p.car || g.p;
    for (let tries = 0; tries < 20; tries++) {
      const r = pick(Wd.roads), dir = Math.random() < .5 ? 1 : -1, s = (r.a0 + 3 + Math.random() * (r.a1 - r.a0 - 6)) * GT, q = laneAt(r, dir, s), d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < 700 || d > 1300 || !clearAt(q.x, q.y, 120)) continue;
      const type = r.kind === 'hwy' && Math.random() < .2 ? 'semi' : Math.random() < .3 ? 'pickup' : q.x < 104 * GT && Math.random() < .08 ? 'plow' : 'sedan';
      const c = mkCar(type, q.x, q.y, q.a, { driver: 'ai' }); placeAI(c, r, dir, s, true); c.want = (r.kind === 'hwy' ? 250 : q.x > 104 * GT ? 150 : 190) * rnd(.85, 1.1); c.v = c.want * .8; return;
    }
  };
  const angTo = (a, b) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
  const stepAI = (c, dt) => {
    const r = c.road, fx = Math.cos(c.a), fy = Math.sin(c.a);
    // brake for anything just ahead: cars in the lane, cars crossing, people. Two cars that wait on each other: the older one goes.
    let block = null; const look = 46 + c.v * .55;
    if (!c.joy) {
      for (const o of g.cars) { if (o === c) continue; const dx = o.x - c.x, dy = o.y - c.y; if (Math.abs(dx) > 220 || Math.abs(dy) > 220) continue; const ahead = dx * fx + dy * fy, side = Math.abs(dx * -fy + dy * fx);
        if (ahead > 0 && ahead < look + G_VEH[o.type].len / 2 && side < (G_VEH[o.type].wid + G_VEH[c.type].wid) * .5 + 4) { if (o.blockBy === c.id && o.id < c.id) continue; block = o; break; } }
      const pp = g.p.car ? null : g.p; if (!block && pp) { const dx = pp.x - c.x, dy = pp.y - c.y, ahead = dx * fx + dy * fy, side = Math.abs(dx * -fy + dy * fx); if (ahead > 0 && ahead < look && side < 20) block = pp; }
      if (!block) for (const pd of g.peds) { const dx = pd.x - c.x, dy = pd.y - c.y, ahead = dx * fx + dy * fy, side = Math.abs(dx * -fy + dy * fx); if (ahead > 0 && ahead < look && side < 18) { block = pd; break; } }
    }
    c.blockBy = block && block.id ? block.id : 0; c.waitT = block ? (c.waitT || 0) + dt : 0;
    if (c.waitT > 4) { block = null; if (!c.honk) { c.honk = 1; sfx('blip'); } }   // nobody waits forever
    c.v += ((block ? 0 : c.want) - c.v) * Math.min(1, dt * (block ? 5 : 1.2)); c.braking = !!block && c.v > 20;
    if (c.stunT > 0) { c.stunT -= dt; c.v *= Math.pow(.01, dt); c.braking = true; }
    const s0 = c.s; c.s += c.dir * c.v * dt;
    // turn at crossings now and then, and always before the road runs out
    for (const o of Wd.roads) { if (o === r || o.h === r.h) continue; const at = o.c * GT; if ((s0 - at) * (c.s - at) > 0) continue; const along = r.c; if (along < o.a0 + 1 || along > o.a1 - 1) continue;
      const left = c.dir > 0 ? (r.a1 + 1) * GT - at : at - r.a0 * GT, force = left < 7 * GT;
      if (!force && Math.random() > .35) continue;
      const opts = [1, -1].filter(nd => !((nd > 0 && along > o.a1 - 6) || (nd < 0 && along < o.a0 + 6))); if (!opts.length) continue;
      const nd = pick(opts), ns = along * GT + nd * 10, q = laneAt(o, nd, ns + nd * 30); if (!clearAt(q.x, q.y, 50, c)) { if (force) c.v *= .5; continue; }
      placeAI(c, o, nd, ns, false); c.v *= .7; break; }
    if (c.road === r && (c.s < (r.a0 + 1) * GT || c.s > r.a1 * GT)) { c.dir = -c.dir; c.s = Math.max((r.a0 + 1) * GT, Math.min(r.a1 * GT, c.s)); }
    if (c.road === r) placeAI(c, r, c.dir, c.s, false);
    // the car follows its place on the road: position eases in, the heading turns at most a steering wheel's worth
    const ox = c.x, oy = c.y, k = Math.min(1, dt * 7);
    c.x += (c.tx - c.x) * k; c.y += (c.ty - c.y) * k;
    const da = angTo(c.a, c.ta), mx = (2.2 + c.v / 90) * dt; c.a += Math.max(-mx, Math.min(mx, da));
    c.vx = (c.x - ox) / Math.max(dt, 1e-4); c.vy = (c.y - oy) / Math.max(dt, 1e-4);
  };
  // ---- free cars: the player, the sheriff, wrecks ----
  const corners = c => { const V = G_VEH[c.type], ca = Math.cos(c.a), sa = Math.sin(c.a), l = V.len / 2 - 2, w = V.wid / 2 - 2; return [[l, w], [l, -w], [-l, w], [-l, -w], [l, 0], [-l, 0]].map(([a, b]) => [c.x + ca * a - sa * b, c.y + sa * a + ca * b]); };
  const hitsWall = c => corners(c).some(([x, y]) => solidAt(x, y));
  const me0 = () => g.p.car || g.p;
  const near = (c, r) => { const m = g.p.car || g.p; return Math.abs(c.x - m.x) < r && Math.abs(c.y - m.y) < r; };
  const crash = (c, speed) => { if (speed < 40) return; if (c.driver === 'cop' && speed > 70) { c.stun = 1.6; c.rev = 0; } if (c.joy && speed > 40) { c.stunT = 1.6; } c.hp -= speed * .06 * (c.type === 'gfd' ? .7 : 1); if (!near(c, 700)) return;
    if (c === g.p.car || near(c, 260)) g.shake = Math.min(12, speed / 40); sfx(speed > 200 ? 'boom' : 'thud'); fx(c.x, c.y, '#ccd', 6 + speed / 30);
    if (c === g.p.car && g.mis && g.mis.cargo != null) { if (speed < 70) return; g.mis.cargo = Math.max(0, g.mis.cargo - speed * .05); float(g, c.x, c.y - 30, g.mis.cargoName + ' -' + Math.round(speed * .05) + '%', P.rd, 14); } };
  // Driving: speed builds along the nose; what goes sideways is what the tyres have to scrub off. Grip decides how fast:
  // on the road almost at once, on snow slower, on the frozen river hardly at all, so the car slides.
  const physics = (c, dt, gas, brake, steer) => {
    const V = G_VEH[c.type], tl = tile(c.x, c.y), grip = tl === 'i' ? .12 : tl === 'n' || tl === 'f' || tl === 'g' ? .45 : 1, rough = tl === 'n' || tl === 'f' ? 1 : tl === 'g' ? .5 : 0;
    const fx = Math.cos(c.a), fy = Math.sin(c.a);
    let v = c.vx * fx + c.vy * fy, lat = -c.vx * fy + c.vy * fx;
    c.braking = false;
    const cap = V.max * (rough ? .55 : 1);
    if (c.hp > 0) { if (gas && v < cap) v = Math.min(cap, v + V.acc * dt * (tl === 'i' ? .5 : 1)); if (brake) { if (v > 15) { v -= V.acc * 1.8 * dt; c.braking = true; } else v -= V.acc * .7 * dt; } }
    if (v > cap) v -= (v - cap) * Math.min(1, dt * 3); v = Math.max(-V.max * .35, v); v *= Math.pow(rough ? .7 : .85, dt);
    if (!gas && !brake) v *= Math.pow(.6, dt);
    const turn = V.turn * Math.max(-1, Math.min(1, v / 110)) * (grip < .5 ? .85 : 1), oa = c.a; c.a += steer * turn * dt;
    const nfx = Math.cos(c.a), nfy = Math.sin(c.a), wx = fx * v - fy * lat, wy = fy * v + fx * lat;
    const f2 = wx * nfx + wy * nfy; let l2 = -wx * nfy + wy * nfx; l2 *= Math.max(0, 1 - grip * 10 * dt);
    c.vx = nfx * f2 - nfy * l2; c.vy = nfy * f2 + nfx * l2; c.slip = Math.abs(l2);
    // walls: slide along them; only the part of the speed that goes into the wall hurts
    const ox = c.x, oy = c.y; c.x += c.vx * dt; c.y += c.vy * dt;
    if (hitsWall(c)) { const sp = Math.hypot(c.vx, c.vy); let hit = sp;
      c.y = oy; if (!hitsWall(c)) { hit = Math.abs(c.vy); c.vy *= -.2; c.vx *= .92; }
      else { c.x = ox; c.y = oy + c.vy * dt; if (!hitsWall(c)) { hit = Math.abs(c.vx); c.vx *= -.2; c.vy *= .92; } else { c.x = ox; c.y = oy; c.vx *= -.25; c.vy *= -.25; } }
      if (hitsWall(c)) c.a = oa; crash(c, hit); }
    c.v = c.vx * nfx + c.vy * nfy;
    if (near(c, 700)) {
      if (grip < .5 && Math.abs(c.v) > 60 && Math.random() < dt * 20) g.fx.push({ x: c.x - nfx * 20, y: c.y - nfy * 20, t: .6, kind: 'snow' });
      if ((c.slip > 45 || (c.braking && Math.abs(c.v) > 120) || (rough && Math.abs(c.v) > 30)) && c.hp > 0) mark(c, rough ? 'rgba(150,165,185,.22)' : 'rgba(20,22,28,.28)');
    }
  };
  const stepCop = (c, dt) => {
    const tgt = g.p.car || g.p, dx = tgt.x - c.x, dy = tgt.y - c.y, d = Math.hypot(dx, dy), want = Math.atan2(dy, dx);
    let da = want - c.a; while (da > Math.PI) da -= Math.PI * 2; while (da < -Math.PI) da += Math.PI * 2;
    if (c.stun > 0) { c.stun -= dt; physics(c, dt, false, true, 0); return; }
    c.stuck = Math.abs(c.v) < 25 ? (c.stuck || 0) + dt : 0; if (c.stuck > 1.2) { c.rev = .8; c.stuck = 0; }
    if (c.rev > 0) { c.rev -= dt; physics(c, dt, false, true, -Math.sign(da)); return; }
    physics(c, dt, d > 60 || Math.abs(da) > .5, d < 60 && Math.abs(c.v) > 120, Math.max(-1, Math.min(1, da * 2)));
  };
  const carCollide = (a, b) => {
    const Va = G_VEH[a.type], Vb = G_VEH[b.type];
    for (const sa of [-.28, .28]) for (const sb of [-.28, .28]) {
      const ax = a.x + Math.cos(a.a) * Va.len * sa, ay = a.y + Math.sin(a.a) * Va.len * sa, bx = b.x + Math.cos(b.a) * Vb.len * sb, by = b.y + Math.sin(b.a) * Vb.len * sb;
      const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy), rr2 = (Va.wid + Vb.wid) * .55;
      if (d < rr2 && d > 0) {
        const nx = dx / d, ny = dy / d, push = (rr2 - d) / 2, rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        const ma = Va.len, mb = Vb.len; a.x -= nx * push * mb / (ma + mb) * 2; a.y -= ny * push * mb / (ma + mb) * 2; b.x += nx * push * ma / (ma + mb) * 2; b.y += ny * push * ma / (ma + mb) * 2;
        if (rel > 0) { const j = rel * 1.3; a.vx -= nx * j * mb / (ma + mb); a.vy -= ny * j * mb / (ma + mb); b.vx += nx * j * ma / (ma + mb); b.vy += ny * j * ma / (ma + mb); crash(a, rel); crash(b, rel);
          for (const c of [a, b]) if (c.driver === 'ai' && !c.joy) { c.driver = 'none'; c.honk = 1; }
          const mine = a === g.p.car || b === g.p.car, other = a === g.p.car ? b : a, mc = mine ? g.p.car : null, push = mc ? ((other.x - mc.x) * mc.vx + (other.y - mc.y) * mc.vy) / Math.max(1, Math.hypot(other.x - mc.x, other.y - mc.y)) : 0;
          if (mine && (rel > 80 || (other.joy && rel > 35))) { if (other.type === 'sheriff') { if (push > 80) addStar(1, 'Rammed a deputy'); } else if (copNear(400) && !other.joy) addStar(1, 'The sheriff saw that'); if (other.joy && g.played - (other.lastHit || -9) > .6) { other.lastHit = g.played; other.joyHits = (other.joyHits || 0) + 1; other.stunT = 1.8; other.want = Math.max(110, (other.want || 150) * .85); float(g, other.x, other.y - 40, other.joyHits >= 3 ? 'THEY GIVE UP!' : 'HIT ' + other.joyHits + '/3', P.or, 18); } } }
        return;
      }
    }
  };
  // ---- wanted stars and the sheriff ----
  const copNear = r => g.cars.some(c => c.type === 'sheriff' && Math.hypot(c.x - (g.p.car || g.p).x, c.y - (g.p.car || g.p).y) < r);
  const addStar = (n, why) => { const s0 = g.stars; g.stars = Math.min(5, g.stars + n); if (g.stars > s0) { sfx('siren'); float(g, (g.p.car || g.p).x, (g.p.car || g.p).y - 60, '★'.repeat(g.stars) + (why ? '  ' + why : ''), '#ffd23f', 16); } g.seen = 0; };
  const spawnCops = () => {
    const want = Math.min(5, g.stars), have = g.cars.filter(c => c.type === 'sheriff').length; if (have >= want) return;
    const p = g.p.car || g.p;
    for (let tries = 0; tries < 30; tries++) { const r = pick(Wd.roads), s = (r.a0 + 2 + Math.random() * (r.a1 - r.a0 - 4)) * GT, x = r.h ? s : r.c * GT, y = r.h ? r.c * GT : s, d = Math.hypot(x - p.x, y - p.y); if (d < 850 || d > 1300) continue;
      const pc = g.p.car, pv = pc ? Math.hypot(pc.vx, pc.vy) : 0, hx = pc ? (pv > 60 ? pc.vx / pv : Math.cos(pc.a)) : 0, hy = pc ? (pv > 60 ? pc.vy / pv : Math.sin(pc.a)) : 0; if (pc && ((x - p.x) * hx + (y - p.y) * hy) / d > -.3) continue;   // they come from behind you, not out of nowhere in front
      const c = mkCar('sheriff', x, y, Math.atan2(p.y - y, p.x - x), { driver: 'cop' }); if (hitsWall(c)) { g.cars.pop(); continue; } return; }
  };
  // ---- people on the sidewalks ----
  const spawnPed = () => {
    const p = g.p.car || g.p; for (let tries = 0; tries < 30; tries++) { const x = p.x + rnd(-700, 700), y = p.y + rnd(-520, 520); if (Math.hypot(x - p.x, y - p.y) < 420) continue; if (tile(x, y) !== 's') continue;
      g.peds.push({ x, y, dx: pick([-1, 1, 0]), dy: 0, t: 0, down: 0, shirt: pick(['#c0392b', '#2f6fb4', '#27ae60', '#8e44ad', '#d35400', '#2c3e50', '#7f8c8d']), cap: pick([null, '#333', '#a33', '#2a3f6b', '#e8e8e8']), hair: pick(['#3b2a1c', '#5a3c22', '#222', '#a0522d']), dir: 'down' }); return; }
  };
  const stepPed = (pd, dt) => {
    if (pd.down > 0) { pd.down -= dt; return; }
    pd.t -= dt; const car = g.p.car;
    if (car && Math.abs(car.v) > 90) { const dx = pd.x - car.x, dy = pd.y - car.y, d = Math.hypot(dx, dy); if (d < 90 && (car.vx * dx + car.vy * dy) > 0) { pd.dx = Math.sign(dx) || 1; pd.dy = Math.sign(dy); pd.run = 1; } }
    if (pd.t <= 0 || (!pd.dx && !pd.dy)) { pd.t = rnd(1.5, 4); const opts = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => tile(pd.x + a * 20, pd.y + b * 20) === 's'); const o = pick(opts.length ? opts : [[0, 0]]); pd.dx = o[0]; pd.dy = o[1]; }
    const sp = pd.run > 0 ? 130 : 42; pd.run = Math.max(0, (pd.run || 0) - dt);
    const nx = pd.x + pd.dx * sp * dt, ny = pd.y + pd.dy * sp * dt;
    if (!solidAt(nx, ny) && (tile(nx, ny) === 's' || pd.run > 0) && !'i'.includes(tile(nx, ny))) { pd.x = nx; pd.y = ny; pd.moving = true; } else { pd.t = 0; pd.moving = false; }
    pd.dir = pd.dx > 0 ? 'right' : pd.dx < 0 ? 'left' : pd.dy > 0 ? 'down' : 'up';
  };
  const fx = (x, y, color, n) => { for (let i = 0; i < n; i++) g.fx.push({ x, y, vx: rnd(-140, 140), vy: rnd(-140, 140), t: rnd(.3, .7), color, kind: 'spark' }); };
  // ---- the crew in the shop yard, who give the missions ----
  const GIVERS = { Dave: [55.5, 47.6], Codey: [57.5, 47.6], Kyle: [59.5, 47.6], Tone: [61.5, 47.6], Josh: [63.5, 47.6], Dennis: [65.5, 47.6], Sticks: [67.2, 47.6], Mason: [53.4, 44.2] };
  const giverPos = n => ({ x: GIVERS[n][0] * GT, y: GIVERS[n][1] * GT });
  // ---- missions ----
  const cur = () => g.mis && G_MISSIONS[g.mis.i].steps[g.mis.k];
  const talkTo = (lines, after) => { g.dlg = { lines, i: 0, chars: 0, after }; sfx('blip'); };
  const nextStep = () => {
    const ms = g.mis; if (!ms) return; ms.k++; ms.waitT = 0; const st = cur();
    if (!st) { const M = G_MISSIONS[ms.i]; g.cash += M.pay; g.m = Math.max(g.m, ms.i + 1); g.mis = null; rescore(); sfx('win'); g.passed = { t: 3, s: 'MISSION PASSED', sub: M.name + '  ·  +$' + M.pay.toLocaleString() }; keep(); return; }
    if (st.timer != null) ms.timer = st.timer;
    if (st.cargo && ms.cargo == null) { ms.cargo = 100; ms.cargoName = st.cargo; }
    if (st.truck) { const t = shopTruck(); if (!g.p.car && Math.hypot(t.x - g.p.x, t.y - g.p.y) > 900) { t.x = 63 * GT; t.y = 48.5 * GT; t.a = Math.PI; t.vx = t.vy = 0; } }
    if (st.say) { talkTo(st.say, () => { if (st.finish) finishGame(); else nextStep(); }); return; }
    if (st.spawnJoy) { const old = g.cars.find(c => c.tag === 'gfd'); if (old && old !== g.p.car) g.cars = g.cars.filter(c => c !== old); const r = Wd.roads.find(r => !r.h && r.c === 106); const c = mkCar('gfd', 0, 0, 0, { tag: 'gfd', driver: 'ai', joy: true, color: '#e8ecf0' }); placeAI(c, r, 1, 36 * GT, true); c.want = 150; c.v = 100; nextStep(); return; }
    if (st.spawnCodey) { let k = g.cars.find(c => c.tag === 'codey'); if (!k || k.hp <= 0) { if (k) g.cars = g.cars.filter(c => c !== k); k = mkCar('pickup', 56 * GT, 50.5 * GT, Math.PI, { tag: 'codey', color: '#1f4a7a' }); } }
    if (st.wanted) { g.stars = Math.max(g.stars, st.wanted); sfx('siren'); g.seen = 0; nextStep(); return; }
  };
  const startMission = (i, skipTalk) => { g.retryI = null; g.msgT = 0; g.mis = { i, k: -1, timer: null, cargo: null, cargoName: '' }; if (skipTalk) { const st2 = G_MISSIONS[i].steps; let k = 0; while (st2[k] && st2[k].say) k++; g.mis.k = k - 1; } if (i === G_MISSIONS.length - 1 && darkOf(g.tod) < .8) g.tod = 19; sfx('power'); nextStep(); };
  const failMission = why => { if (!g.mis) return; g.retryI = g.mis.i; g.mis = null; sfx('lose'); g.passed = { t: 3.5, s: 'MISSION FAILED', sub: why + '  ·  R to try again', bad: true }; const t = g.cars.find(c => c.tag === 'gfd'); if (t && t.joy) { t.joy = false; t.driver = 'none'; } };
  const targetOf = () => { const st = cur(); if (!st) return g.mis || g.m >= G_MISSIONS.length ? null : { ...giverPos(G_MISSIONS[g.m].who), giver: true };
    if (st.goto) return P2(st.goto); if (st.wait) return P2(G_MISSIONS[g.mis.i].steps[g.mis.k - 1].goto); const t = g.cars.find(c => c.tag === (st.getin && st.getin !== 'any' ? st.getin : st.getin === 'any' ? 'codey' : 'gfd')); if ((st.ram || st.getin || st.spawnJoy) && t) return t; if (st.lose) return P2('booth'); return null; };
  const checkMission = dt => {
    const ms = g.mis, st = cur(); if (!ms || !st || g.dlg) return;
    if (ms.timer != null) { ms.timer -= dt; if (ms.timer <= 0) return failMission(ms.cargoName === 'Coffee' ? 'The coffee went cold.' : 'Out of time.'); }
    if (ms.cargo != null && ms.cargo <= 0) return failMission('The ' + ms.cargoName.toLowerCase() + ' did not make it.');
    const truck = g.cars.find(c => c.tag === 'gfd'); if (truck && truck.hp <= 0 && (st.getin === 'gfd' || st.need === 'gfd' || st.ram)) return failMission('The truck is wrecked.');
    const me = g.p.car || g.p;
    if (st.goto) { const t = P2(st.goto), ok = st.need === 'gfd' ? g.p.car && g.p.car.tag === 'gfd' : st.need === 'foot' ? !g.p.car : true; if (ok && Math.hypot(me.x - t.x, me.y - t.y) < (st.r || 80)) { sfx('coin'); nextStep(); } }
    else if (st.wait) { const t = targetOf(); if (Math.hypot(me.x - t.x, me.y - t.y) < 110 && Math.abs((g.p.car || {}).v || 0) < 25) { ms.waitT += dt; if (ms.waitT >= st.wait) { sfx('cash'); nextStep(); } } }
    else if (st.ram) { const t = g.cars.find(c => c.tag === 'gfd'); if (t && (t.joyHits || 0) >= 3) { t.joy = false; t.driver = 'none'; t.vx *= .2; t.vy *= .2; g.peds.push({ x: t.x + 30, y: t.y + 30, dx: 1, dy: 1, t: 3, run: 6, down: 0, shirt: '#8e44ad', cap: '#333', hair: '#222', dir: 'right' }); say(g, 'The joyrider bails and runs!', 1.6); nextStep(); } }
    else if (st.getin) { if (g.p.car && (st.getin === 'any' || g.p.car.tag === st.getin)) nextStep(); }
    else if (st.lose) { if (g.stars === 0) { sfx('power'); nextStep(); } }
  };
  // R after a failed mission: back to the shop yard and straight into it again, no speeches
  const retry = () => { const i = g.retryI; if (i == null || g.mis || g.busted > 0 || g.credits) return;
    g.stars = 0; g.cars = g.cars.filter(c => c.type !== 'sheriff' && !(c.tag === 'gfd' && (c.joy || i === 0)));
    if (g.p.car) { g.p.car.driver = 'none'; g.p.car = null; } g.p.x = 60 * GT; g.p.y = 50 * GT; g.p.hp = 100; g.p.down = 0;
    if (i > 0) { const t = shopTruck(); t.x = 63 * GT; t.y = 48.5 * GT; t.a = Math.PI; t.vx = t.vy = 0; t.hp = G_VEH.gfd.hp; t.driver = 'none'; }
    startMission(i, true); say(g, 'Again: ' + G_MISSIONS[i].name, 1.6); };
  // F: a punch on foot (people drop a little cash), the horn in a car
  const DIRV = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const attack = () => {
    if (g.p.car) { sfx('bumper'); float(g, g.p.x, g.p.y - 44, 'HONK', P.or, 14); for (const pd of g.peds) if (Math.hypot(pd.x - g.p.x, pd.y - g.p.y) < 170 && !(pd.down > 0)) { pd.run = 1.5; pd.dx = Math.sign(pd.x - g.p.x) || 1; pd.dy = 0; } return; }
    const p = g.p; if (p.punch > 0 || p.down > 0) return; p.punch = .22; sfx('flap');
    const [dx, dy] = DIRV[p.dir] || [0, 1], hx = p.x + dx * 24, hy = p.y + dy * 18;
    const hit = g.peds.find(pd => !(pd.down > 0) && Math.hypot(pd.x - hx, pd.y - hy) < 30);
    if (hit) { hit.down = 2.2; hit.run = 4; hit.dx = dx || pick([-1, 1]); hit.dy = dy; sfx('hit'); g.shake = 4; float(g, hit.x, hit.y - 44, pick(['POW!', 'BAM!', 'WHAM!', 'OOF!']), '#ffd23f', 20); fx(hit.x, hit.y - 20, '#ffd23f', 6);
      if (Math.random() < .75) g.drops.push({ x: hit.x + (dx || 1) * 26 + rnd(-6, 6), y: hit.y + dy * 20 + 6, v: 5 * (1 + Math.floor(Math.random() * 4)), t: 25 });
      if (copNear(380)) addStar(1, 'Right in front of a deputy'); return; }
    const c = g.cars.find(c => Math.hypot(c.x - hx, c.y - hy) < G_VEH[c.type].wid / 2 + 14);
    if (c) { sfx('thud'); float(g, hx, hy - 30, 'CLANG', '#ccd', 14); if (c.type === 'sheriff' && c.driver === 'cop') addStar(1, 'Punched a sheriff car'); }
  };
  const finishGame = () => { g.cash += G_MISSIONS[G_MISSIONS.length - 1].pay; g.m = G_MISSIONS.length; g.mis = null; rescore(); g.score += 5000; save({ done: true, score: g.score, savedAt: Date.now() }); g.credits = { t: 0 }; sfx('win'); };
  const endCredits = () => { g.credits = null; end(g, 'DELIVERED'); };
  // ---- getting in and out, talking ----
  const nearestCar = () => { let best = null, bd = 1e9; for (const c of g.cars) { const d = Math.hypot(c.x - g.p.x, c.y - g.p.y); if (d < G_VEH[c.type].len / 2 + 26 && d < bd) { bd = d; best = c; } } return best; };
  const nearestGiver = () => { for (const n of Object.keys(GIVERS)) { const q = giverPos(n); if (Math.hypot(q.x - g.p.x, q.y - g.p.y) < 40) return n; } return null; };
  const CHAT = { Dave: ['I built an app for this. It is called GFD. You are in it.', 'Drive safe. Or at least drive.'], Codey: ['Every job leaves here right, or it does not leave.'], Kyle: ['If you need steel, tell me before you need it.'], Tone: ['Good morning! Clean shop, safe shop.'], Josh: ['The truck is warmed up. Mostly.'], Dennis: ['The cut list says what it says.'], Sticks: ['Glasses down, hood down, then strike the arc.'], Mason: ['Bring it in the booth. Stars off, fresh coat, fifty bucks.'] };
  const action = () => {
    if (g.p.car) { const c = g.p.car; if (Math.abs(c.v) > 80) { say(g, 'Slow down to get out.', 1); return; } const ca = Math.cos(c.a), sa = Math.sin(c.a), wd = G_VEH[c.type].wid / 2 + 16;
      for (const sg of [-1, 1]) { const x = c.x + sa * wd * sg, y = c.y - ca * wd * sg; if (!solidAt(x, y)) { g.p.x = x; g.p.y = y; break; } } g.p.car = null; c.driver = 'none'; sfx('thud'); return; }
    const n = nearestGiver();
    if (n) { const M = G_MISSIONS[g.m]; if (!g.mis && M && M.who === n) { startMission(g.m); return; } talkTo([[n, n === 'Codey' && g.m >= G_MISSIONS.length ? 'Free roam. Go collect some scrap.' : pick(CHAT[n])]]); return; }
    const c = nearestCar(); if (!c) return;
    if (c.hp <= 0) { say(g, 'That one is not going anywhere.', 1.2); return; }
    if (c.driver === 'ai' || c.driver === 'cop') { g.peds.push({ x: c.x + 20, y: c.y + 20, dx: 1, dy: 0, t: 2, run: 4, down: 0, shirt: c.driver === 'cop' ? '#6b5a2e' : '#2c3e50', cap: c.driver === 'cop' ? '#6b5a2e' : null, hair: '#3b2a1c', dir: 'right' });
      if (c.joy) { if (Math.abs(c.v) < 70) { c.joyHits = 3; sfx('hit'); float(g, c.x, c.y - 40, 'OUT YOU GET!', P.or, 18); } else say(g, 'Too fast. Ram it to stop it, then pull them out.', 1.6); g.peds.pop(); return; }
      if (c.driver === 'cop') addStar(2, 'Took a sheriff car'); else if (copNear(450)) addStar(1, 'Car theft'); say(g, pick(['"Hey! That is my car!"', '"I just got that washed!"', '"Not again."']), 1.4); }
    c.driver = 'player'; c.joy = false; g.p.car = c; sfx('jump');
  };
  g.key = (k, down) => {
    if (down === false) return;
    if (k === 'new' && (g.ready || g.over)) { save(null); fresh(); reset(); g.howto = 'Open world around the shop. Missions from the crew. The sheriff is watching.'; sfx('blip'); return; }
    if (g.ready || g.over) return;
    if (g.credits) { if (k === 'action' && g.credits.t > 1.5) endCredits(); return; }
    if (g.dlg) { if (k === 'action') { const d = g.dlg, line = d.lines[d.i][1]; if (d.chars < line.length) d.chars = line.length; else if (++d.i >= d.lines.length) { g.dlg = null; if (d.after) d.after(); } else { d.chars = 0; sfx('blip'); } } return; }
    if (g.busted > 0) return;
    if (k === 'action') action();
    if (k === 'attack') attack();
    if (k === 'retry') retry();
  };
  // ---- the frame ----
  g.update = dt => {
    if (g.ready || g.over) return;
    g.played += dt; g.stepN = (g.stepN || 0) + 1; g.tod = ((g.tod || 14.5) + dt / 15) % 24; g.savedT = Math.max(0, (g.savedT || 0) - dt); if (g.passed) { g.passed.t -= dt; if (g.passed.t <= 0) g.passed = null; }
    if (g.credits) { g.credits.t += dt; if (g.credits.t > 20) endCredits(); return; }
    if ((g.saveClock = (g.saveClock || 0) + dt) > 15) keep();
    if (g.busted > 0) { g.busted -= dt; if (g.busted <= 0) { const lose = Math.min(g.cash, Math.max(50, Math.round(g.cash * .1))); g.cash -= lose; rescore(); failMission(g.bustKind === 'ko' ? 'You got knocked out.' : 'You got busted.'); g.stars = 0; g.cars = g.cars.filter(c => c.type !== 'sheriff'); if (g.p.car) { g.p.car.driver = 'none'; g.p.car = null; } g.p.x = 60 * GT; g.p.y = 50 * GT; g.p.hp = 100; say(g, (g.bustKind === 'ko' ? 'You wake up at the shop.' : 'Bailed out by Codey.') + ' -$' + lose, 2.4); keep(); } return; }
    if (g.dlg) { const d = g.dlg; d.chars = Math.min(d.lines[d.i][1].length, d.chars + dt * 60); return; }
    const p = g.p, steer = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    if (p.car) { physics(p.car, dt, keys.up, keys.down, steer); p.x = p.car.x; p.y = p.car.y; const c = p.car;
      if (c.hp > 0 && (g.puffT = (g.puffT || 0) - dt) <= 0 && g.fx.length < 160) { g.puffT = keys.up ? .07 : .16; const L = G_VEH[c.type].len, ca = Math.cos(c.a), sa = Math.sin(c.a); g.fx.push({ x: c.x - ca * (L / 2 + 3) + sa * 6, y: c.y - sa * (L / 2 + 3) - ca * 6, vx: -ca * 30 + rnd(-8, 8), vy: -sa * 30 + rnd(-8, 8), t: .55, kind: 'puff' }); } }
    else { let mx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0), my = (keys.down ? 1 : 0) - (keys.up ? 1 : 0); p.moving = !!(mx || my); p.inv = Math.max(0, p.inv - dt);
      if (p.down > 0) { p.down -= dt; p.moving = false; }
      else if (p.moving) { const l = Math.hypot(mx, my); mx /= l; my /= l; p.dir = Math.abs(mx) > Math.abs(my) ? (mx > 0 ? 'right' : 'left') : (my > 0 ? 'down' : 'up'); const sp = 130 * dt, ox = p.x;
        if (!solidAt(p.x + mx * sp + mx * 8, p.y) && !solidAt(p.x + mx * sp + mx * 8, p.y - 8)) p.x += mx * sp; if (!solidAt(ox, p.y + my * sp + (my > 0 ? 2 : -10))) p.y += my * sp; p.run += sp; } }
    // everyone else
    for (const c of g.cars) { if (c === p.car) continue; if (c.driver === 'ai') stepAI(c, dt); else if (c.driver === 'cop') stepCop(c, dt); else physics(c, dt, false, Math.abs(c.v) > 5, 0); if (c.honk > 0) { c.honk -= dt; } }
    for (let i = 0; i < g.cars.length; i++) for (let j = i + 1; j < g.cars.length; j++) { const a = g.cars[i], b = g.cars[j]; if (Math.abs(a.x - b.x) < 140 && Math.abs(a.y - b.y) < 140 && !(a.driver === 'ai' && b.driver === 'ai')) carCollide(a, b); }
    // cars and people on foot
    for (const c of g.cars) { const sp = Math.hypot(c.vx, c.vy), V = G_VEH[c.type];
      if (!p.car && sp > 60 && !(p.down > 0) && Math.hypot(c.x - p.x, c.y - p.y) < V.wid / 2 + 12) { p.down = 1.2; p.hp -= sp * .08; g.shake = 8; sfx('hit'); float(g, p.x, p.y - 40, 'OOF', P.rd, 18); if (p.hp <= 0) { g.busted = 2.5; g.bustKind = 'ko'; } }
      if (c === p.car && sp > 60) for (const pd of g.peds) if (!(pd.down > 0) && Math.hypot(c.x - pd.x, c.y - pd.y) < V.wid / 2 + 10) { pd.down = 3; sfx('hit'); float(g, pd.x, pd.y - 30, pick(['OOF!', 'HEY!', 'MY BACK!']), P.or, 14); if (copNear(450)) addStar(1, 'Knocked somebody over'); } }
    for (const pd of g.peds) stepPed(pd, dt);
    if (p.punch > 0) p.punch -= dt;
    for (const d of g.drops) { d.t -= dt; if (d.t > 0 && Math.abs(d.x - me0().x) < 22 && Math.abs(d.y - me0().y) < 24) { d.t = 0; g.cash += d.v; rescore(); sfx('coin'); float(g, d.x, d.y - 24, '+$' + d.v, P.gn, 16); } } g.drops = g.drops.filter(d => d.t > 0);
    // the sheriff closes in
    const me = p.car || p, copsTouch = g.cars.some(c => c.type === 'sheriff' && c.driver === 'cop' && Math.hypot(c.x - me.x, c.y - me.y) < (p.car ? 70 : 34));
    if (g.stars > 0 && copsTouch && (!p.car || Math.abs(p.car.v) < 20)) { g.bustT = (g.bustT || 0) + dt; if (g.bustT > (p.car ? 3 : 1.5)) { g.busted = 2.5; g.bustKind = 'bust'; sfx('lose'); g.bustT = 0; } } else g.bustT = 0;
    if (g.stars > 0) { g.seen = copNear(420) ? 0 : g.seen + dt; if (g.seen > 4 + g.stars * 1.5) { g.stars--; g.seen = 0; float(g, me.x, me.y - 60, g.stars ? '★'.repeat(g.stars) : 'LOST THEM', P.gn, 16); } if ((g.sirenT -= dt) <= 0 && copNear(700)) { g.sirenT = 3; sfx('siren'); } spawnCops(); }
    else for (const c of g.cars) if (c.driver === 'cop') c.driver = 'none';
    // Mason's booth: a respray clears the stars
    if (p.car && g.stars > 0 && Math.hypot(p.car.x - P2('booth').x, p.car.y - P2('booth').y) < 60 && !(g.sprayT > 0)) { if (g.cash >= 50) { g.cash -= 50; g.stars = 0; p.car.color = pick(['#2b2b33', '#7a3b2e', '#1f4a7a', '#55606e', '#e8ecf0']); p.car.hp = G_VEH[p.car.type].hp; g.cars = g.cars.filter(c => c.type !== 'sheriff' || Math.hypot(c.x - p.x, c.y - p.y) < 400); for (const c of g.cars) if (c.type === 'sheriff') c.driver = 'none'; sfx('cash'); float(g, p.x, p.y - 50, "MASON'S RESPRAY  -$50", P.gn, 18); rescore(); } else say(g, 'A respray is $50. You are short.', 1.4); g.sprayT = 4; }
    g.sprayT = Math.max(0, (g.sprayT || 0) - dt);
    // scrap
    Wd.scrap.forEach(([sx, sy], i) => { if (!g.scrap.includes(i) && Math.hypot(me.x - sx * GT, me.y - sy * GT) < 34) { g.scrap.push(i); g.cash += 40; rescore(); sfx('coin'); float(g, sx * GT, sy * GT - 30, 'SCRAP +$40  (' + g.scrap.length + '/' + Wd.scrap.length + ')', '#ffd23f', 15); } });
    checkMission(dt);
    // keep the world populated around you, and tidy up far away
    if (g.cars.filter(c => c.driver === 'ai').length < 22) spawnTraffic();
    const inCity = me.x > 100 * GT && me.x < 180 * GT && me.y < 114 * GT; if (inCity && g.peds.length < 18) spawnPed();
    g.cars = g.cars.filter(c => c === p.car || c.tag || Math.hypot(c.x - me.x, c.y - me.y) < (c.type === 'sheriff' ? 1700 : 1500) || c.type === 'tractor' || c.type === 'forklift' || (c.type === 'plow' && !c.driver));
    g.peds = g.peds.filter(pd => Math.hypot(pd.x - me.x, pd.y - me.y) < 950);
    for (const f of g.fx) { f.t -= dt; if (f.vx) { f.x += f.vx * dt; f.y += f.vy * dt; } } g.fx = g.fx.filter(f => f.t > 0);
    // the camera pulls back as you go faster
    const v = p.car ? Math.abs(p.car.v) : 0, zt = p.car ? Math.max(.62, 1 - v / 800) : 1.1; g.cam.z += (zt - g.cam.z) * Math.min(1, dt * 1.5);
    const vwid = W / g.cam.z, vhei = H / g.cam.z, lead = p.car ? .45 : 0, tx = me.x + (p.car ? p.car.vx : 0) * lead - vwid / 2, ty = me.y + (p.car ? p.car.vy : 0) * lead - vhei / 2;
    g.cam.x += (tx - g.cam.x) * Math.min(1, dt * 4); g.cam.y += (ty - g.cam.y) * Math.min(1, dt * 4);
    g.cam.x = Math.max(0, Math.min(GW * GT - vwid, g.cam.x)); g.cam.y = Math.max(-40, Math.min(GH * GT - vhei, g.cam.y));
  };
  // ---- drawing ----
  // The ground, the buildings, the trees and the lamp posts never move, so they are painted once into 256 px tiles
  // and kept (the ones far away are let go). A frame then draws a handful of pictures, the cars and people on top,
  // and at night one layer of darkness with the lights cut out of it.
  const hsh = (x, y) => { let h = x * 374761393 + y * 668265263; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const TC = { n: '#e9eef5', f: '#e3e9f0', r: '#3b4048', h: '#383d45', s: '#a9b0ba', p: '#474c54', g: '#c9c2b5', i: '#bcd6ec', b: '#2b2f37' };
  const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k))); return 'rgb(' + f(n >> 16) + ',' + f(n >> 8 & 255) + ',' + f(n & 255) + ')'; };
  // the time of day: an hour every 15 seconds; dark from dusk to dawn
  const darkOf = h => { const s = v => v * v * (3 - 2 * v); return h >= 8 && h < 16 ? 0 : h >= 16 && h < 18.5 ? s((h - 16) / 2.5) : h >= 5 && h < 8 ? s(1 - (h - 5) / 3) : 1; };
  const clockOf = h => { const hh = Math.floor(h), mm = Math.floor((h - hh) * 60 / 5) * 5; return ((hh + 11) % 12 + 1) + ':' + String(mm).padStart(2, '0') + (hh < 12 ? ' AM' : ' PM'); };
  // street lamps at the crossings and in the shop yard; the windows that are lit at night
  const LAMPS = [];
  { const road = (x, y) => 'rh'.includes((T[y] || [])[x] || '#'), free = (x, y) => T[y] && T[y][x] && !S[y][x] && !road(x, y);
    const cross = [[20, 60], [50, 60], [80, 60], [20, 22], [50, 22], [80, 22], [20, 98], [50, 98], [80, 98]]; for (const x of G_CITY_X) for (const y of G_CITY_Y) cross.push([x, y]);
    for (const [x, y] of cross) { if (!road(x, y)) continue; const hh = y === 60 ? 3 : 2; for (const [lx, ly] of [[x + 2, y + hh], [x - 3, y - hh - 1], [x + 2, y - hh - 1], [x - 3, y + hh]]) if (free(lx, ly)) { LAMPS.push([(lx + .5) * GT, (ly + .5) * GT]); break; } }
    LAMPS.push([53.5 * GT, 47.5 * GT], [68.5 * GT, 47.5 * GT], [83.5 * GT, 65 * GT], [154.5 * GT, 89 * GT], [176.5 * GT, 89 * GT]); }
  // ---- the ground tiles ----
  const CH = 256, chunks = new Map(), pool = []; let chunkClock = 0;
  const treeBucket = new Map(); for (const [tx, ty] of Wd.trees) { const X = tx * GT, Y = ty * GT, o = [X, Y]; for (let i = Math.floor((X - 30) / CH); i <= Math.floor((X + 30) / CH); i++) for (let j = Math.floor((Y - 30) / CH); j <= Math.floor((Y + 30) / CH); j++) { const k = i + ',' + j; (treeBucket.get(k) || treeBucket.set(k, []).get(k)).push(o); } }
  for (const l of treeBucket.values()) l.sort((a, b) => a[1] - b[1]);
  const ell = (m, x, y, rx, ry, a = 0) => { m.beginPath(); m.ellipse(x, y, rx, ry, a, 0, 7); m.fill(); };
  function groundTile(m, x, y) {
    const c = T[y][x], X = x * GT, Y = y * GT, h0 = hsh(x, y), h1 = hsh(y + 7, x + 3);
    m.fillStyle = TC[c] || TC.n; m.fillRect(X, Y, GT, GT);
    if (c === 'n') { if (h0 < .4) { m.fillStyle = '#dde5ef'; ell(m, X + h0 * 70 % 32, Y + 6 + h1 * 20, 9 + h1 * 8, 3); } if (h1 < .3) { m.fillStyle = '#f8fafd'; ell(m, X + h1 * 90 % 32, Y + h0 * 28, 8, 2.5); } if (h0 > .88) { m.fillStyle = '#fff'; m.fillRect(X + h1 * 30, Y + h0 * 300 % 30, 1.5, 1.5); } }
    else if (c === 'f') { m.fillStyle = '#d0d9e3'; m.fillRect(X, Y + 6, GT, 3); m.fillRect(X, Y + 22, GT, 3); m.fillStyle = '#f5f8fb'; m.fillRect(X, Y + 9, GT, 1.5); m.fillRect(X, Y + 25, GT, 1.5); if (h0 < .55) { m.fillStyle = '#a89a7c'; m.fillRect(X + h1 * 28, Y + 4, 1.5, 3); m.fillRect(X + h0 * 50 % 28, Y + 20, 1.5, 3); } }
    else if (c === 'r' || c === 'h' || c === 'p') { for (let k = 0; k < 5; k++) { m.fillStyle = k % 2 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.13)'; m.fillRect(X + hsh(x * 7 + k, y * 3 + k) * 30, Y + hsh(y * 5 + k, x + k) * 30, 2, 2); }
      if (c === 'p' && x > 100 && y % 4 !== 0 && T[y][x - 1] === 'p') { m.fillStyle = 'rgba(235,240,246,.55)'; m.fillRect(X, Y + 3, 2, GT - 6); }
      if (h0 < .025) { m.fillStyle = 'rgba(0,0,0,.13)'; ell(m, X + 16, Y + 16, 10, 5, h1 * 3); } if (h1 < .14) { m.fillStyle = 'rgba(215,225,238,.09)'; ell(m, X + h0 * 32, Y + 16, 14, 6, h0 * 3); } }
    else if (c === 's') { m.fillStyle = 'rgba(0,0,0,.10)'; m.fillRect(X, Y, GT, 1); m.fillRect(X, Y, 1, GT); m.fillRect(X + 16, Y, 1, GT); if (h0 < .45) { m.fillStyle = 'rgba(255,255,255,.4)'; ell(m, X + h1 * 32, Y + h0 * 60 % 32, 7, 3); } }
    else if (c === 'g') { for (let k = 0; k < 6; k++) { m.fillStyle = k % 2 ? '#a89f90' : '#ddd6ca'; m.fillRect(X + hsh(x + k, y * 2) * 30, Y + hsh(y + k * 3, x) * 30, 2.5, 2); } }
    else if (c === 'i') { if (h0 < .5) { m.fillStyle = 'rgba(255,255,255,.22)'; m.fillRect(X, Y + h0 * 56, GT, 2); } if (h1 < .25) { m.fillStyle = 'rgba(80,130,185,.14)'; ell(m, X + 16, Y + 16, 15, 7, h0 * 3); }
      if (h1 > .62) { m.strokeStyle = 'rgba(255,255,255,.6)'; m.lineWidth = 1; m.beginPath(); m.moveTo(X + h0 * 30, Y + 2); m.lineTo(X + 14 + h1 * 6, Y + 14); m.lineTo(X + h1 * 30, Y + 30); m.lineTo(X + 14 + h1 * 6, Y + 14); m.lineTo(X + 30, Y + h0 * 24); m.stroke(); }
      if (h0 > .85) { m.fillStyle = 'rgba(245,248,252,.85)'; ell(m, X + h1 * 32, Y + 16, 9, 4); } }
  }
  // plowed banks where snow meets the road, and curbs on the sidewalks
  function bankTile(m, x, y) {
    const c = T[y][x], X = x * GT, Y = y * GT, rd = (dx, dy) => 'rh'.includes((T[y + dy] || [])[x + dx] || '#');
    if (c === 'n' || c === 'f' || c === 'g') for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { if (!rd(dx, dy)) continue;
      const vx = dx !== 0, ex = dx > 0 ? X + GT : dx < 0 ? X : 0, ey = dy > 0 ? Y + GT : dy < 0 ? Y : 0;
      m.fillStyle = 'rgba(20,26,38,.22)'; if (vx) m.fillRect(dx > 0 ? ex : ex - 3, Y, 3, GT); else m.fillRect(X, dy > 0 ? ey : ey - 3, GT, 3);
      m.fillStyle = '#c3cedb'; if (vx) m.fillRect(dx > 0 ? ex - 9 : ex, Y, 9, GT); else m.fillRect(X, dy > 0 ? ey - 9 : ey, GT, 9);
      m.fillStyle = '#f9fbfe'; for (let k = 0; k < 3; k++) { const o = 5 + k * 11 + hsh(x + k, y) * 4, r = 4 + hsh(y + k, x) * 2.5; if (vx) ell(m, dx > 0 ? ex - 5 : ex + 5, Y + o, r, r * 1.3); else ell(m, X + o, dy > 0 ? ey - 5 : ey + 5, r * 1.3, r); }
      m.fillStyle = 'rgba(235,240,247,.5)'; if (hsh(x, y + 9) < .5) { if (vx) ell(m, dx > 0 ? ex + 4 : ex - 4, Y + 16, 3, 7); else ell(m, X + 16, dy > 0 ? ey + 4 : ey - 4, 7, 3); } }
    else if (c === 's') for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { if (!rd(dx, dy)) continue; const ex = dx > 0 ? X + GT : X, ey = dy > 0 ? Y + GT : Y;
      m.fillStyle = '#dde2e8'; if (dx) m.fillRect(dx > 0 ? ex - 3 : ex, Y, 3, GT); else m.fillRect(X, dy > 0 ? ey - 3 : ey, GT, 3);
      m.fillStyle = 'rgba(0,0,0,.28)'; if (dx) m.fillRect(dx > 0 ? ex : ex - 2, Y, 2, GT); else m.fillRect(X, dy > 0 ? ey : ey - 2, GT, 2); }
  }
  // lane lines that stop at the crossings, zebra crossings in town, bridge rails over the river
  const ROADS = Wd.roads.map(r => { const gaps = []; for (const o of Wd.roads) if (o.h !== r.h && o.c >= r.a0 && o.c <= r.a1 + 1 && r.c >= o.a0 && r.c <= o.a1 + 1) gaps.push([(o.c - o.half) * GT, (o.c + o.half) * GT, o]); gaps.sort((a, b) => a[0] - b[0]); return { r, gaps }; });
  function roadLines(m, { r, gaps }, x0, y0, x1, y1) {
    const a0 = r.a0 * GT, a1 = (r.a1 + 1) * GT, c = r.c * GT, e = r.half * GT;
    if (r.h ? (c + e < y0 || c - e > y1 || a1 < x0 || a0 > x1) : (c + e < x0 || c - e > x1 || a1 < y0 || a0 > y1)) return;
    const line = (lo, hi, off, col, dash, lw) => { m.strokeStyle = col; m.lineWidth = lw; m.setLineDash(dash); m.beginPath(); if (r.h) { m.moveTo(lo, c + off); m.lineTo(hi, c + off); } else { m.moveTo(c + off, lo); m.lineTo(c + off, hi); } m.stroke(); };
    const segs = []; let at = a0; for (const [g0, g1] of gaps) { if (g0 > at) segs.push([at, g0]); at = Math.max(at, g1); } if (at < a1) segs.push([at, a1]);
    for (const [lo, hi] of segs) { line(lo, hi, -2.5, '#e3bf3f', [], 2); line(lo, hi, 2.5, '#e3bf3f', [], 2); line(lo, hi, -e + 4, 'rgba(240,244,250,.65)', [], 2); line(lo, hi, e - 4, 'rgba(240,244,250,.65)', [], 2);
      if (r.kind === 'hwy') { line(lo, hi, -GT * 1.05, 'rgba(240,244,250,.6)', [18, 16], 2); line(lo, hi, GT * 1.05, 'rgba(240,244,250,.6)', [18, 16], 2); } }
    m.setLineDash([]);
    const town = r.h ? true : r.c > 100; m.fillStyle = 'rgba(236,240,246,.78)';
    if (town) for (const [g0, g1, o] of gaps) { if (!(r.h ? (o.c > 100) : true) || (r.h && r.c * GT > 0 && o.c < 100)) continue;
      for (const at2 of [g0 - 14, g1 + 4]) for (let k = -e + 5; k < e - 5; k += 9) { if (r.h) m.fillRect(at2, c + k, 10, 5); else m.fillRect(c + k, at2, 5, 10); } }
    if (r.h && 138 * GT < a1 && 142 * GT > a0) { const X = 138 * GT - 10, Wb = 4 * GT + 20; m.fillStyle = 'rgba(255,255,255,.06)'; m.fillRect(X, c - e, Wb, e * 2); m.fillStyle = 'rgba(0,0,0,.3)'; m.fillRect(X, c - e - 8, Wb, 3); m.fillRect(X, c + e + 5, Wb, 3);
      m.fillStyle = '#8a909c'; m.fillRect(X, c - e - 6, Wb, 6); m.fillRect(X, c + e, Wb, 6); m.fillStyle = '#5c626c'; for (let k = 0; k <= Wb; k += 16) { m.fillRect(X + k, c - e - 7, 3, 8); m.fillRect(X + k, c + e - 1, 3, 8); } }
  }
  function drawDeco(d) {
    const X = d.x0 * GT, Y = d.y0 * GT, w = (d.x1 - d.x0 + 1) * GT, h = (d.y1 - d.y0 + 1) * GT;
    if (d.type === 'steel') for (let k = 0; k < 4; k++) { cx.fillStyle = 'rgba(0,0,0,.25)'; cx.fillRect(X + 8, Y + 10 + k * (h / 4), w - 8, 16); cx.fillStyle = '#1f4aa0'; cx.fillRect(X + 4, Y + 6 + k * (h / 4), w - 8, 4); cx.fillStyle = '#9aa3b0'; cx.fillRect(X + 8, Y + 12 + k * (h / 4), w - 16, 10); cx.fillStyle = 'rgba(255,255,255,.35)'; cx.fillRect(X + 8, Y + 12 + k * (h / 4), w - 16, 2); cx.fillStyle = 'rgba(248,251,254,.9)'; cx.fillRect(X + 12, Y + 13 + k * (h / 4), (w - 24) * hsh(k, 3), 3); }
    if (d.type === 'pumps') { cx.fillStyle = 'rgba(0,0,0,.25)'; cx.fillRect(X + 10, Y + 10, w, h); cx.fillStyle = '#e8ecf0'; cx.fillRect(X, Y, w, h); cx.fillStyle = '#c0392b'; cx.fillRect(X, Y, w, 6); cx.fillRect(X, Y + h - 4, w, 4); cx.fillStyle = 'rgba(0,0,0,.08)'; for (let k = 0; k < w; k += 12) cx.fillRect(X + k, Y + 6, 1, h - 10);
      for (let k = 0; k < 3; k++) { cx.fillStyle = '#2b2f37'; cx.fillRect(X + 20 + k * 36, Y + h / 2 - 10, 12, 20); cx.fillStyle = '#7ee08a'; cx.fillRect(X + 22 + k * 36, Y + h / 2 - 7, 8, 4); } }
    if (d.type === 'logs') for (let k = 0; k < 14; k++) { const lx = X + hsh(k, 1) * (w - 20) + 10, ly = Y + hsh(1, k) * (h - 20) + 10; cx.fillStyle = 'rgba(0,0,0,.2)'; cx.fillRect(lx - 27, ly - 2, 60, 12); cx.fillStyle = '#6b4520'; cx.fillRect(lx - 30, ly - 6, 60, 12); cx.fillStyle = '#7d5428'; cx.fillRect(lx - 30, ly - 6, 60, 3); cx.fillStyle = 'rgba(248,251,254,.85)'; cx.fillRect(lx - 26, ly - 6, 30 * hsh(k, 5), 3); cx.fillStyle = '#c8a06a'; cx.beginPath(); cx.arc(lx + 30, ly, 6, 0, 7); cx.fill(); cx.strokeStyle = '#a07a48'; cx.lineWidth = 1; cx.beginPath(); cx.arc(lx + 30, ly, 3, 0, 7); cx.stroke(); }
  }
  function drawBuilding(b) {
    const m = cx, X = b.x0 * GT, Y = b.y0 * GT, w = (b.x1 - b.x0 + 1) * GT, h = (b.y1 - b.y0 + 1) * GT;
    if (b.stadium) { m.fillStyle = '#5d6a7a'; rr(X, Y, w, h, 60); m.fill(); m.fillStyle = '#4a5666'; rr(X + 14, Y + 14, w - 28, h - 28, 50); m.fill();
      m.strokeStyle = 'rgba(255,255,255,.12)'; m.lineWidth = 2; for (let k = 18; k < 40; k += 6) { rr(X + k, Y + k, w - k * 2, h - k * 2, 50 - k * .6); m.stroke(); }
      m.fillStyle = '#2e7d32'; rr(X + 40, Y + 40, w - 80, h - 80, 30); m.fill(); m.fillStyle = 'rgba(255,255,255,.06)'; for (let k = 0; k < 10; k += 2) m.fillRect(X + 40, Y + 40 + k * (h - 80) / 10, w - 80, (h - 80) / 10);
      m.strokeStyle = 'rgba(255,255,255,.6)'; m.lineWidth = 2; for (let k = 1; k < 10; k++) { const yy = Y + 40 + k * (h - 80) / 10; m.beginPath(); m.moveTo(X + 50, yy); m.lineTo(X + w - 50, yy); m.stroke(); }
      m.fillStyle = 'rgba(248,251,254,.85)'; rr(X + 6, Y + 6, w - 12, 18, 9); m.fill(); for (const [lx, ly] of [[X + 24, Y + 24], [X + w - 24, Y + 24], [X + 24, Y + h - 24], [X + w - 24, Y + h - 24]]) { m.fillStyle = '#2b2f37'; m.fillRect(lx - 8, ly - 5, 16, 10); m.fillStyle = '#f6f1d8'; m.fillRect(lx - 6, ly - 3, 12, 6); }
      text('THE STADIUM', X + w / 2, Y + 15, 14, '#1f2a36', 'center', 900); return; }
    const rh = h, roof = b.roof;
    // the roof: parapet, a little light from the top, snow, and the units on it
    m.fillStyle = roof; m.fillRect(X, Y, w, rh); m.fillStyle = 'rgba(255,255,255,.09)'; m.fillRect(X, Y, w, rh * .45);
    if (b.barn) { m.fillStyle = 'rgba(0,0,0,.18)'; m.fillRect(X, Y + rh / 2, w, rh / 2); m.fillStyle = 'rgba(248,251,254,.92)'; m.fillRect(X + 3, Y + 3, w - 6, rh * .38); m.strokeStyle = 'rgba(255,255,255,.7)'; m.lineWidth = 3; m.beginPath(); m.moveTo(X, Y + rh / 2); m.lineTo(X + w, Y + rh / 2); m.stroke();
      m.fillStyle = 'rgba(0,0,0,.22)'; ell(m, X + w + 28, Y + 30, 18, 14); m.fillStyle = '#c7ccd3'; m.beginPath(); m.arc(X + w + 20, Y + 20, 16, 0, 7); m.fill(); m.fillStyle = '#e8ecf0'; m.beginPath(); m.arc(X + w + 17, Y + 17, 10, 0, 7); m.fill(); m.strokeStyle = 'rgba(0,0,0,.15)'; m.lineWidth = 1; m.beginPath(); m.arc(X + w + 20, Y + 20, 12, 0, 7); m.stroke(); return; }
    m.strokeStyle = shade(roof, .22); m.lineWidth = 4; m.strokeRect(X + 2, Y + 2, w - 4, rh - 4); m.strokeStyle = 'rgba(0,0,0,.22)'; m.lineWidth = 1.5; m.strokeRect(X + 6, Y + 6, w - 12, rh - 12);
    m.fillStyle = 'rgba(247,250,253,.88)';
    if (b.label) { m.fillRect(X + 4, Y + 4, w - 8, Math.min(14, rh * .18)); for (let k = 0; k < w / 40; k++) ell(m, X + 14 + k * 40 + hsh(k, b.x0) * 10, Y + 4 + Math.min(14, rh * .18), 10, 4); }
    else { rr(X + 8, Y + 8, w - 16, rh * .5, 10); m.fill(); for (let k = 0; k < w / 34; k++) ell(m, X + 16 + k * 34, Y + 8 + rh * .5, 12, 5);
      const units = Math.min(4, 1 + Math.floor(w * rh / 22000)); for (let k = 0; k < units; k++) { const ux = X + 14 + hsh(b.x0 + k, b.y0) * (w - 48), uy = Y + 14 + hsh(b.y0, b.x0 + k) * (rh - 44);
        m.fillStyle = 'rgba(0,0,0,.25)'; m.fillRect(ux + 5, uy + 5, 22, 16); m.fillStyle = '#9aa0a8'; m.fillRect(ux, uy, 22, 16); m.fillStyle = '#7d838c'; m.beginPath(); m.arc(ux + 11, uy + 8, 5, 0, 7); m.fill(); m.fillStyle = 'rgba(250,252,254,.9)'; m.fillRect(ux, uy, 22, 4); } }
    if (b.shop) { m.fillStyle = '#ff8a1e'; m.fillRect(X, Y + rh - 12, w, 6); text('GERARDEN FABRICATION', X + w / 2, Y + rh / 2 - 6, 22, '#1f2a36', 'center', 900); text('GFD', X + w / 2, Y + rh / 2 + 20, 16, '#2f5d8a', 'center', 900); }
    else if (b.label) { m.shadowColor = 'rgba(0,0,0,.45)'; m.shadowBlur = 4; text(b.label, X + w / 2, Y + rh / 2 + 4, Math.min(18, w / b.label.length * 1.6), '#fff', 'center', 900); m.shadowBlur = 0; }
  }
  function drawTree(m, X, Y, crown, s = .85 + hsh(Math.floor(X), Math.floor(Y)) * .4, rot = hsh(Math.floor(Y), Math.floor(X)) * 3) {
    if (!crown) { m.fillStyle = 'rgba(25,35,55,.22)'; ell(m, X + 16 * s, Y + 12 * s, 19 * s, 10 * s, .5); m.fillStyle = 'rgba(60,40,25,.5)'; ell(m, X, Y, 3, 2); return; }
    const star = (r, col, ox, oy) => { m.fillStyle = col; m.beginPath(); for (let k = 0; k < 18; k++) { const a = rot + k * Math.PI / 9, rr2 = k % 2 ? r * .7 : r; m.lineTo(X + ox + Math.cos(a) * rr2, Y + oy + Math.sin(a) * rr2); } m.fill(); };
    star(17 * s, '#173d2a', 0, 0); star(12.5 * s, '#21533a', -1, -2); star(8 * s, '#2c6846', -2, -4); m.fillStyle = '#3a7a52'; m.beginPath(); m.arc(X - 3, Y - 5, 3 * s, 0, 7); m.fill();
    m.fillStyle = 'rgba(250,252,255,.92)'; for (const [a, d, r] of [[3.6, 9, 4.5], [4.6, 11, 3.5], [2.6, 12, 3], [5.6, 6, 3], [3.1, 4, 2.5]]) { m.beginPath(); m.arc(X + Math.cos(a + rot * .2) * d * s, Y + Math.sin(a + rot * .2) * d * s, r * s, 0, 7); m.fill(); }
  }
  function drawLamp(m, X, Y) { m.fillStyle = 'rgba(20,26,38,.25)'; ell(m, X + 14, Y + 9, 10, 2.5, .55); m.fillStyle = '#3a3f48'; m.beginPath(); m.arc(X, Y, 3.5, 0, 7); m.fill(); }
  // ---- the city in 3D, GTA 2 style. The camera hangs above the middle of the screen, so anything with height (walls,
  // roofs, treetops, lamp heads) leans away from the middle as you drive past. Drawn each frame, farthest first. ----
  const HT = b => b.barn ? 52 : 30 + b.h * 32;
  const WALLC = ['#8a5a44', '#a39e93', '#6d7684', '#b9a27c', '#5b6574', '#7d6b5d'];
  for (const b of Wd.B) { const base = b.shop ? '#cfd5dc' : b.barn ? '#9b2d20' : b.label === 'SHERIFF' ? '#b9a27c' : b.label === 'THE LOFTS' ? '#8a5a44' : WALLC[Math.floor(hsh(b.x0, b.y1) * WALLC.length)];
    b.wc = { n: shade(base, .1), w: shade(base, -.04), s: shade(base, -.2), e: shade(base, -.32) }; b.litPat = [[8, 24, 8, 8, 8, 40], [8, 8, 8, 40, 8, 24], [8, 56, 8, 24]][Math.floor(hsh(b.y0, b.x1) * 3)]; }
  const TREESPR = [0, 1, 2].map(k => { const c = document.createElement('canvas'); c.width = c.height = 96; const m = c.getContext('2d'); m.scale(2, 2); drawTree(m, 24, 24, true, 1.15, k * 1.1); return c; });
  const lit3 = [];
  const lerp = (a, b, v) => a + (b - a) * v;
  function wall(b, side, b0x, b0y, b1x, b1y, t0x, t0y, t1x, t1y, H, dark) {
    const m = cx; m.fillStyle = b.wc[side]; m.beginPath(); m.moveTo(b0x, b0y); m.lineTo(b1x, b1y); m.lineTo(t1x, t1y); m.lineTo(t0x, t0y); m.closePath(); m.fill();
    const P = v => [lerp(b0x, t0x, v), lerp(b0y, t0y, v), lerp(b1x, t1x, v), lerp(b1y, t1y, v)];
    const quad = (u0, u1, v0, v1, col) => { const a = P(v0), c = P(v1); m.fillStyle = col; m.beginPath(); m.moveTo(lerp(a[0], a[2], u0), lerp(a[1], a[3], u0)); m.lineTo(lerp(a[0], a[2], u1), lerp(a[1], a[3], u1)); m.lineTo(lerp(c[0], c[2], u1), lerp(c[1], c[3], u1)); m.lineTo(lerp(c[0], c[2], u0), lerp(c[1], c[3], u0)); m.closePath(); m.fill(); };
    if (b.barn) { quad(0, 1, .92, 1, '#e8ecf0'); if (side === 's' || side === 'n') { quad(.38, .62, 0, .7, '#e8ecf0'); quad(.41, .59, .04, .64, '#7d2418'); } return; }
    const len = Math.hypot(b1x - b0x, b1y - b0y), floors = Math.floor((H - 16) / 16);
    if (b.shop && (side === 's' || side === 'n')) { quad(.3, .44, 0, .55, '#e3e7ec'); quad(.52, .66, 0, .55, '#e3e7ec'); for (let k = 1; k < 6; k++) { quad(.3, .44, k * .09, k * .09 + .012, 'rgba(0,0,0,.16)'); quad(.52, .66, k * .09, k * .09 + .012, 'rgba(0,0,0,.16)'); } }
    m.lineCap = 'butt';
    const q0 = P(0), q1 = P(16 / H), floorPx = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]), lw = Math.min(7, floorPx * .48);
    if (floorPx > 3.5) for (let f = 0; f < floors; f++) { const v = (14 + f * 16) / H, [ax, ay, bx, by] = P(v), dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, x0 = ax + ux * 7, y0 = ay + uy * 7, x1 = bx - ux * 7, y1 = by - uy * 7;
      if (b.shop && f === 0 && (side === 's' || side === 'n')) continue;
      m.strokeStyle = '#1c2533'; m.lineWidth = lw; m.setLineDash([8, 8]); m.beginPath(); m.moveTo(x0, y0); m.lineTo(x1, y1); m.stroke();
      
      if (dark > .05 && len > 30) lit3.push([x0, y0, x1, y1, b.litPat, f * 16, lw]); }
    m.setLineDash([]);
    if (b.shop) quad(0, 1, (H - 12) / H, (H - 7) / H, '#ff8a1e');
    m.strokeStyle = 'rgba(255,255,255,.22)'; m.lineWidth = 3; m.beginPath(); m.moveTo(t0x, t0y); m.lineTo(t1x, t1y); m.stroke();
    m.strokeStyle = 'rgba(0,0,0,.28)'; m.lineWidth = 1.5; m.beginPath(); m.moveTo(b0x, b0y); m.lineTo(t0x, t0y); m.moveTo(b1x, b1y); m.lineTo(t1x, t1y); m.stroke();
  }
  function building3D(b, ccx, ccy, s, dark) {
    const X0 = b.x0 * GT, Y0 = b.y0 * GT, X1 = (b.x1 + 1) * GT, Y1 = (b.y1 + 1) * GT, H = HT(b), tx = x => ccx + (x - ccx) * s, ty = y => ccy + (y - ccy) * s;
    const a0 = tx(X0), a1 = tx(X1), c0 = ty(Y0), c1 = ty(Y1);
    if (ccy > Y1) wall(b, 's', X0, Y1, X1, Y1, a0, c1, a1, c1, H, dark);
    if (ccy < Y0) wall(b, 'n', X0, Y0, X1, Y0, a0, c0, a1, c0, H, dark);
    if (ccx > X1) wall(b, 'e', X1, Y0, X1, Y1, a1, c0, a1, c1, H, dark);
    if (ccx < X0) wall(b, 'w', X0, Y0, X0, Y1, a0, c0, a0, c1, H, dark);
    cx.save(); cx.translate(ccx, ccy); cx.scale(s, s); cx.translate(-ccx, -ccy); drawBuilding(b); cx.restore();
  }
  const TREES = []; for (const l of treeBucket.values()) for (const tr of l) if (!tr.seen) { tr.seen = 1; TREES.push(tr); }
  function city3D(cam, z, vw, vh, dark) {
    lit3.length = 0;
    const ccx = cam.x + vw / 2, ccy = cam.y + vh / 2, F = 620 / z, lean = h => F / (F - h), list = [], pad = 160, inV = (x0, y0, x1, y1) => x1 > cam.x - pad && x0 < cam.x + vw + pad && y1 > cam.y - pad && y0 < cam.y + vh + pad;
    for (const b of Wd.B) { if (b.stadium) continue; const X0 = b.x0 * GT, Y0 = b.y0 * GT, X1 = (b.x1 + 1) * GT, Y1 = (b.y1 + 1) * GT; if (!inV(X0, Y0, X1, Y1)) continue;
      const nx = Math.max(X0, Math.min(ccx, X1)), ny = Math.max(Y0, Math.min(ccy, Y1)); list.push({ d: Math.hypot(nx - ccx, ny - ccy) + 1, b }); }
    const st = lean(36);
    for (const tr of TREES) { const [X, Y] = tr; if (!inV(X, Y, X, Y)) continue; list.push({ d: Math.hypot(X - ccx, Y - ccy), tr }); }
    const sl = lean(46);
    for (const L of LAMPS) { if (!inV(L[0], L[1], L[0], L[1])) continue; list.push({ d: Math.hypot(L[0] - ccx, L[1] - ccy), lamp: L }); }
    list.sort((a, b) => b.d - a.d);
    for (const it of list) {
      if (it.b) building3D(it.b, ccx, ccy, lean(HT(it.b)), dark);
      else if (it.tr) { const [X, Y] = it.tr, k = Math.floor(hsh(Math.floor(X), Math.floor(Y)) * 3), sz = (.85 + hsh(Math.floor(Y), Math.floor(X)) * .4) * st, hx = ccx + (X - ccx) * st, hy = ccy + (Y - ccy) * st;
        cx.strokeStyle = '#4a3322'; cx.lineWidth = 4; cx.beginPath(); cx.moveTo(X, Y); cx.lineTo(hx, hy); cx.stroke(); cx.drawImage(TREESPR[k], hx - 24 * sz, hy - 24 * sz, 48 * sz, 48 * sz); }
      else { const [X, Y] = it.lamp, hx = ccx + (X - ccx) * sl, hy = ccy + (Y - ccy) * sl; cx.strokeStyle = '#4a505a'; cx.lineWidth = 3; cx.beginPath(); cx.moveTo(X, Y); cx.lineTo(hx, hy); cx.stroke(); cx.fillStyle = '#2f343c'; ell(cx, hx, hy, 7, 4.5); cx.fillStyle = dark > .05 ? '#fff3c4' : '#e8e2c8'; ell(cx, hx, hy, 4.5, 3); }
    }
  }
  function bakeChunk(i, j) {
    const cv = pool.pop() || document.createElement('canvas'); cv.width = cv.height = CH + 2;
    const m = cv.getContext('2d'), keep = cx, x0 = i * CH - 1, y0 = j * CH - 1, x1 = x0 + CH + 2, y1 = y0 + CH + 2;
    cx = m;
    try {
      m.translate(1 - i * CH, 1 - j * CH); m.fillStyle = TC.n; m.fillRect(x0, y0, CH + 2, CH + 2);
      const tx0 = Math.max(0, Math.floor(x0 / GT)), ty0 = Math.max(0, Math.floor(y0 / GT)), tx1 = Math.min(GW - 1, Math.floor(x1 / GT)), ty1 = Math.min(GH - 1, Math.floor(y1 / GT));
      for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) groundTile(m, x, y);
      for (let y = Math.max(0, ty0 - 1); y <= Math.min(GH - 1, ty1 + 1); y++) for (let x = Math.max(0, tx0 - 1); x <= Math.min(GW - 1, tx1 + 1); x++) bankTile(m, x, y);
      for (const R of ROADS) roadLines(m, R, x0, y0, x1, y1);
      if (100 * GT > x0 - 200 && 100 * GT < x1 + 200 && 56 * GT > y0 - 20 && 56 * GT < y1 + 20) text('BROWN COUNTY LINE', 100 * GT, 56 * GT, 16, '#1f2a36', 'center', 900);
      for (const d of Wd.deco) if ((d.x1 + 2) * GT > x0 && d.x0 * GT < x1 && (d.y1 + 2) * GT > y0 && d.y0 * GT < y1) drawDeco(d);
      const inB = (b, pad) => (b.x1 + 1) * GT + pad > x0 && b.x0 * GT - 4 < x1 && (b.y1 + 1) * GT + pad > y0 && b.y0 * GT - 4 < y1;
      for (const b of Wd.B) if (inB(b, 90)) { const off = HT(b) * .55, X = b.x0 * GT, Y = b.y0 * GT, w = (b.x1 - b.x0 + 1) * GT, h = (b.y1 - b.y0 + 1) * GT; m.fillStyle = 'rgba(25,35,55,.24)'; if (b.stadium) { rr(X + off, Y + off * .6, w, h, 60); m.fill(); } else m.fillRect(X + off, Y + off * .6, w, h); }
      for (const b of Wd.B) if (inB(b, 10) && !b.stadium) { const X = b.x0 * GT, Y = b.y0 * GT, w = (b.x1 - b.x0 + 1) * GT, h = (b.y1 - b.y0 + 1) * GT; m.fillStyle = '#2d3138'; m.fillRect(X, Y, w, h); }
      for (const b of Wd.B) if (b.stadium && inB(b, 70)) drawBuilding(b);
      for (const [lx, ly] of LAMPS) if (lx > x0 - 30 && lx < x1 + 30 && ly > y0 - 30 && ly < y1 + 30) drawLamp(m, lx, ly);
      for (const tr of treeBucket.get(i + ',' + j) || []) drawTree(m, tr[0], tr[1], false);
    } finally { cx = keep; }
    return cv;
  }
  function chunkOf(i, j) {
    const k = i + ',' + j; let ch = chunks.get(k);
    if (!ch) { ch = { cv: bakeChunk(i, j), i, j }; ch.m = ch.cv.getContext('2d'); chunks.set(k, ch);
      if (chunks.size > 72) { let ok = null, ot = Infinity; for (const [kk, c2] of chunks) if (c2.used < ot) { ot = c2.used; ok = kk; } pool.push(chunks.get(ok).cv); chunks.delete(ok); } }
    ch.used = ++chunkClock; return ch;
  }
  // tyre tracks: pressed into the ground tiles, so they stay (until that tile is let go)
  function mark(c, col) {
    const V = G_VEH[c.type], ca = Math.cos(c.a), sa = Math.sin(c.a), bx = -V.len * .3, pts = [V.wid * .36, -V.wid * .36].map(o => [c.x + ca * bx - sa * o, c.y + sa * bx + ca * o]), last = c.lm;
    c.lm = pts; if (!last || c.lmPrev !== g.stepN - 1) { c.lmPrev = g.stepN; return; } c.lmPrev = g.stepN;
    for (let k = 0; k < 2; k++) { const [ax, ay] = last[k], [bx2, by2] = pts[k]; if (Math.abs(ax - bx2) + Math.abs(ay - by2) > 40) continue;
      const seen = new Set(); for (const [px, py] of [[ax, ay], [bx2, by2]]) { const key = Math.floor(px / CH) + ',' + Math.floor(py / CH); if (seen.has(key)) continue; seen.add(key); const ch = chunks.get(key); if (!ch) continue;
        const m = ch.m; m.setTransform(1, 0, 0, 1, 1 - ch.i * CH, 1 - ch.j * CH); m.strokeStyle = col; m.lineWidth = c.type === 'semi' || c.type === 'gfd' || c.type === 'plow' ? 4 : 3; m.lineCap = 'round'; m.beginPath(); m.moveTo(ax, ay); m.lineTo(bx2, by2); m.stroke(); } }
  }
  // ---- the cars, drawn once per colour into a picture at twice the size ----
  const SPR = new Map(), SPX = 1.25;
  function carSprite(type, color, dead) {
    const key = type + color + (dead ? '!' : ''); let s = SPR.get(key); if (s) return s;
    const V = G_VEH[type], L = V.len, Wd2 = V.wid, ox = L / 2 + 16, oy = Wd2 / 2 + 10, cv = document.createElement('canvas'); cv.width = Math.ceil((L + 32) * SPX); cv.height = Math.ceil((Wd2 + 20) * SPX);
    const m = cv.getContext('2d'), keep = cx; cx = m;
    try { m.scale(SPX, SPX); m.translate(ox, oy); carShape(m, type, color, L, Wd2); if (dead) { m.globalCompositeOperation = 'source-atop'; m.fillStyle = 'rgba(28,28,30,.72)'; m.fillRect(-ox, -oy, L + 32, Wd2 + 20); m.fillStyle = 'rgba(120,60,30,.35)'; ell(m, L * .1, 0, L * .25, Wd2 * .3); m.globalCompositeOperation = 'source-over'; } }
    finally { cx = keep; }
    s = { cv, ox, oy, w: L + 32, h: Wd2 + 20 }; SPR.set(key, s); return s;
  }
  function carShape(m, type, body, L, Wd2) {
    const hw = Wd2 / 2, grad = (col, a = -hw, b = hw) => { const gr = m.createLinearGradient(0, a, 0, b); gr.addColorStop(0, shade(col, -.32)); gr.addColorStop(.5, shade(col, .14)); gr.addColorStop(1, shade(col, -.32)); return gr; };
    const wheels = (xs, wl = 10, ww = 5, out = 1) => { m.fillStyle = '#121418'; for (const x of xs) for (const sg of [-1, 1]) m.fillRect(x - wl / 2, sg * (hw - 1.5 + out) - ww / 2, wl, ww); };
    const glass = (x0, x1, inset, back) => { const gr = m.createLinearGradient(x0, 0, x1, 0); gr.addColorStop(0, back ? '#202a36' : '#3c4c60'); gr.addColorStop(1, back ? '#33414f' : '#1d2632'); m.fillStyle = gr; m.beginPath(); m.moveTo(x0, -hw + inset); m.lineTo(x1, -hw + inset + 1.5); m.lineTo(x1, hw - inset - 1.5); m.lineTo(x0, hw - inset); m.closePath(); m.fill(); if (!back) { m.strokeStyle = 'rgba(255,255,255,.28)'; m.lineWidth = 1.2; m.beginPath(); m.moveTo(x0 - 1, -hw + inset + 3); m.lineTo(x1 + 1, -hw + inset + 8); m.stroke(); } };
    const lamps = (fx, bx) => { m.fillStyle = '#fff4cc'; m.fillRect(fx - 3, -hw + 2.5, 3, 4); m.fillRect(fx - 3, hw - 6.5, 3, 4); m.fillStyle = '#a3241b'; m.fillRect(bx, -hw + 2.5, 2.5, 4.5); m.fillRect(bx, hw - 7, 2.5, 4.5); };
    if (type === 'sedan' || type === 'pickup' || type === 'sheriff') {
      wheels([L * .3, -L * .3]);
      m.fillStyle = grad(body); rr(-L / 2, -hw + 1, L, Wd2 - 2, 8); m.fill();
      if (type === 'sheriff') { m.fillStyle = grad('#3a2e1c'); m.fillRect(L * .22, -hw + 2, L * .28 - 3, Wd2 - 4); m.fillRect(-L / 2 + 3, -hw + 2, L * .16, Wd2 - 4); m.fillStyle = '#c9a227'; for (const sg of [-1, 1]) { m.beginPath(); m.arc(-L * .06, sg * (hw - 3), 2.2, 0, 7); m.fill(); } }
      m.strokeStyle = 'rgba(0,0,0,.16)'; m.lineWidth = 1; m.beginPath(); m.moveTo(L * .22, -hw + 3); m.lineTo(L * .22, hw - 3); m.stroke();
      glass(L * .2, L * .05, 3.5, false);
      if (type === 'pickup') { m.fillStyle = shade(body, .08); rr(-L * .12, -hw + 3, L * .18, Wd2 - 6, 3); m.fill(); glass(-L * .12, -L * .17, 3.5, true); m.fillStyle = shade(body, -.4); m.fillRect(-L / 2 + 3, -hw + 3.5, L * .3, Wd2 - 7); m.fillStyle = 'rgba(0,0,0,.25)'; m.fillRect(-L / 2 + 3, -hw + 3.5, L * .3, 1.5); m.fillStyle = 'rgba(244,248,252,.85)'; ell(m, -L * .36, 2, L * .1, hw * .4); }
      else { m.fillStyle = shade(body, .1); rr(-L * .22, -hw + 3, L * .27, Wd2 - 6, 4); m.fill(); glass(-L * .22, -L * .33, 3.5, true); m.fillStyle = 'rgba(25,32,42,.75)'; m.fillRect(-L * .2, -hw + 2.5, L * .24, 1.6); m.fillRect(-L * .2, hw - 4.1, L * .24, 1.6); }
      if (type === 'sheriff') { m.fillStyle = '#1a1c22'; m.fillRect(-L * .1, -hw + 2, 7, Wd2 - 4); }
      m.fillStyle = shade(body, -.3); m.fillRect(L * .14, -hw - 1, 3, 2.5); m.fillRect(L * .14, hw - 1.5, 3, 2.5);
      lamps(L / 2, -L / 2 + .5); return; }
    if (type === 'gfd') {
      wheels([L * .34, -L * .18, -L * .32], 11, 6);
      m.fillStyle = grad('#2f5d8a'); rr(L * .2, -hw + 2, L * .3, Wd2 - 4, 7); m.fill(); glass(L * .45, L * .32, 4, false); m.fillStyle = 'rgba(0,0,0,.3)'; m.fillRect(L * .2, -hw + 2, 3, Wd2 - 4);
      m.fillStyle = grad(body === '#e8ecf0' ? '#eef1f4' : body); rr(-L / 2, -hw, L * .71, Wd2, 3); m.fill(); m.fillStyle = 'rgba(0,0,0,.07)'; for (let k = -L / 2 + 6; k < L * .2; k += 8) m.fillRect(k, -hw + 1, 1, Wd2 - 2);
      m.fillStyle = '#ff8a1e'; m.fillRect(-L / 2, -hw + 3, L * .71, 3); m.fillRect(-L / 2, hw - 6, L * .71, 3);
      text('GFD', -L * .15, 0, 15, '#1f2a36', 'center', 900); m.fillStyle = '#a3241b'; m.fillRect(-L / 2, -hw + 1, 2.5, 5); m.fillRect(-L / 2, hw - 6, 2.5, 5); m.fillStyle = '#fff4cc'; m.fillRect(L / 2 - 3, -hw + 4, 3, 4); m.fillRect(L / 2 - 3, hw - 8, 3, 4); return; }
    if (type === 'plow') {
      wheels([L * .28, -L * .25, -L * .38], 11, 6);
      m.fillStyle = '#6e757f'; m.beginPath(); m.moveTo(L / 2 + 2, -hw - 7); m.lineTo(L / 2 + 13, -hw + 4); m.lineTo(L / 2 + 13, hw + 1); m.lineTo(L / 2 + 2, hw + 7); m.closePath(); m.fill();
      m.fillStyle = '#9aa3ae'; m.beginPath(); m.moveTo(L / 2 + 4, -hw - 6); m.lineTo(L / 2 + 13, -hw + 4); m.lineTo(L / 2 + 13, hw + 1); m.lineTo(L / 2 + 4, hw + 6); m.lineTo(L / 2 + 8, 0); m.closePath(); m.fill();
      m.fillStyle = '#ffd23f'; for (let k = -hw - 4; k < hw + 4; k += 8) m.fillRect(L / 2 + 11, k, 2, 4);
      m.fillStyle = '#3a3f48'; m.fillRect(L / 2 - 4, -4, 8, 8);
      m.fillStyle = grad(body); rr(L * .1, -hw + 1, L * .38, Wd2 - 2, 6); m.fill(); glass(L * .42, L * .3, 4, false);
      m.fillStyle = grad(shade(body, -.18).replace(/rgb\((\d+),(\d+),(\d+)\)/, (_, r, gg, b) => '#' + [r, gg, b].map(v => (+v).toString(16).padStart(2, '0')).join(''))); rr(-L / 2, -hw, L * .58, Wd2, 3); m.fill();
      m.fillStyle = 'rgba(0,0,0,.18)'; for (let k = -L / 2 + 5; k < L * .06; k += 7) m.fillRect(k, -hw + 2, 1.5, Wd2 - 4); m.fillStyle = 'rgba(214,205,190,.9)'; ell(m, -L * .2, 0, L * .18, hw * .55);
      m.fillStyle = '#3a3f48'; m.fillRect(L * .16, -4, 6, 8); lamps(L / 2 - 1, -L / 2 + .5); return; }
    if (type === 'semi') {
      wheels([L * .4, L * .27, -L * .32, -L * .42], 10, 6);
      m.fillStyle = grad(body); rr(L * .22, -hw + 1, L * .28, Wd2 - 2, 6); m.fill(); glass(L * .45, L * .36, 4, false); m.fillStyle = shade(body, .15); rr(L * .24, -hw + 4, L * .1, Wd2 - 8, 3); m.fill();
      m.fillStyle = '#c0c6ce'; m.fillRect(L * .32, -hw - 1, 3, 3); m.fillRect(L * .32, hw - 2, 3, 3);
      m.fillStyle = '#1a1c22'; m.fillRect(L * .17, -hw + 6, L * .06, Wd2 - 12);
      m.fillStyle = grad('#dfe3e8'); m.fillRect(-L / 2, -hw, L * .69, Wd2); m.fillStyle = 'rgba(0,0,0,.08)'; for (let k = -L / 2 + 8; k < L * .19; k += 10) m.fillRect(k, -hw, 1.5, Wd2); m.fillStyle = shade(body, -.1); m.fillRect(-L / 2, -hw, L * .69, 3); m.fillRect(-L / 2, hw - 3, L * .69, 3);
      m.fillStyle = 'rgba(248,251,254,.75)'; m.fillRect(-L / 2 + 6, -hw + 4, L * .4, 4);
      m.fillStyle = '#a3241b'; m.fillRect(-L / 2, -hw + 1, 2.5, 5); m.fillRect(-L / 2, hw - 6, 2.5, 5); m.fillStyle = '#fff4cc'; m.fillRect(L / 2 - 3, -hw + 4, 3, 4); m.fillRect(L / 2 - 3, hw - 8, 3, 4); return; }
    if (type === 'forklift') {
      m.fillStyle = '#9aa0aa'; m.fillRect(L / 2, -hw + 3, 13, 3); m.fillRect(L / 2, hw - 6, 13, 3); m.fillStyle = '#4a505a'; m.fillRect(L / 2 - 3, -hw, 4, Wd2);
      wheels([L * .25, -L * .28], 8, 5, 0);
      m.fillStyle = grad(body); rr(-L / 2, -hw + 1, L - 3, Wd2 - 2, 4); m.fill(); m.fillStyle = '#2b2f37'; rr(-L / 2, -hw + 2, L * .22, Wd2 - 4, 3); m.fill();
      m.strokeStyle = '#2b2f37'; m.lineWidth = 1.5; m.strokeRect(-L * .18, -hw + 3, L * .44, Wd2 - 6); for (let k = 1; k < 4; k++) { m.beginPath(); m.moveTo(-L * .18 + k * L * .11, -hw + 3); m.lineTo(-L * .18 + k * L * .11, hw - 3); m.stroke(); } return; }
    if (type === 'tractor') {
      m.fillStyle = '#121418'; m.fillRect(-L / 2 + 1, -hw - 4, 15, 7); m.fillRect(-L / 2 + 1, hw - 3, 15, 7); m.fillRect(L * .22, -hw + 1, 9, 5); m.fillRect(L * .22, hw - 6, 9, 5);
      m.fillStyle = 'rgba(255,255,255,.12)'; for (let k = 0; k < 5; k++) { m.fillRect(-L / 2 + 2 + k * 3, -hw - 4, 1.5, 7); m.fillRect(-L / 2 + 2 + k * 3, hw - 3, 1.5, 7); }
      m.fillStyle = grad(body); rr(L * .02, -hw + 6, L * .46, Wd2 - 12, 4); m.fill(); m.fillStyle = 'rgba(0,0,0,.25)'; for (let k = 0; k < 4; k++) m.fillRect(L * .1 + k * 4, -hw + 7, 1.5, Wd2 - 14);
      m.fillStyle = grad(body); rr(-L / 2 + 4, -hw + 3, L * .5, Wd2 - 6, 4); m.fill(); m.fillStyle = '#1d2632'; rr(-L * .3, -hw + 5, L * .26, Wd2 - 10, 3); m.fill(); m.fillStyle = shade(body, .15); rr(-L * .28, -hw + 6, L * .22, Wd2 - 12, 2); m.fill();
      m.fillStyle = '#ffd23f'; m.beginPath(); m.arc(-L / 2 + 8, -hw - .5, 2, 0, 7); m.arc(-L / 2 + 8, hw + .5, 2, 0, 7); m.fill(); m.fillStyle = '#222'; m.beginPath(); m.arc(L * .3, -4, 2.2, 0, 7); m.fill(); return; }
  }
  function drawCar(c, t) {
    const V = G_VEH[c.type], L = V.len, Wd2 = V.wid, dead = c.hp <= 0, s = carSprite(c.type, c.color, dead), ca = Math.cos(c.a), sa = Math.sin(c.a);
    cx.save(); cx.translate(c.x + 5, c.y + 7); cx.rotate(c.a); cx.fillStyle = 'rgba(15,20,35,.30)'; rr(-L / 2, -Wd2 / 2, L, Wd2, 7); cx.fill(); cx.restore();
    cx.save(); cx.translate(c.x, c.y); cx.rotate(c.a); cx.drawImage(s.cv, -s.ox, -s.oy, s.w, s.h);
    if (!dead && c.braking) { cx.fillStyle = 'rgba(255,70,50,.95)'; cx.fillRect(-L / 2 - 1, -Wd2 / 2 + 2, 3.5, 5); cx.fillRect(-L / 2 - 1, Wd2 / 2 - 7, 3.5, 5); }
    if (!dead && c.type === 'sheriff' && c.driver === 'cop') { const ph = (Math.sin(t * 9) + 1) / 2; cx.fillStyle = 'rgba(255,59,48,' + (.35 + ph * .65) + ')'; cx.fillRect(-L * .1, -Wd2 / 2 + 2, 7, Wd2 / 2 - 2); cx.fillStyle = 'rgba(59,123,255,' + (1 - ph * .65) + ')'; cx.fillRect(-L * .1, 0, 7, Wd2 / 2 - 2); }
    if (!dead && c.type === 'plow' && (c.driver !== 'none' || c === g.p.car)) { const ph = (Math.sin(t * 5) + 1) / 2; cx.fillStyle = 'rgba(255,190,40,' + (.4 + ph * .6) + ')'; cx.fillRect(L * .16 + 1, -3, 4, 6); }
    cx.restore();
    if (c.hp > 0 && c.hp < V.hp * .3 && Math.random() < .3) g.fx.push({ x: c.x + rnd(-6, 6), y: c.y + rnd(-6, 6), t: .9, kind: 'smoke' });
    if (dead && Math.random() < .12) g.fx.push({ x: c.x + ca * L * .2 + rnd(-4, 4), y: c.y + sa * L * .2 + rnd(-4, 4), t: 1.2, kind: 'smoke' });
  }
  // ---- night: darkness with the lights cut out of it, then a little coloured glow added back ----
  let LC = null, LX = null; const GLOW = {};
  const glowOf = rgb => GLOW[rgb] || (GLOW[rgb] = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const m = c.getContext('2d'), gr = m.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(' + rgb + ',1)'); gr.addColorStop(.35, 'rgba(' + rgb + ',.55)'); gr.addColorStop(1, 'rgba(' + rgb + ',0)'); m.fillStyle = gr; m.fillRect(0, 0, 128, 128); return c; })());
  const CONE = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 160; const m = c.getContext('2d'), gr = m.createRadialGradient(0, 80, 0, 0, 80, 256); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.5, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); m.fillStyle = gr; m.beginPath(); m.moveTo(0, 70); m.lineTo(256, 0); m.lineTo(256, 160); m.lineTo(0, 90); m.closePath(); m.fill(); return c; })();
  function nightLayer(dark, t, cam, z, vw, vh) {
    if (dark < .02) return;
    if (!LC) { LC = document.createElement('canvas'); LC.width = W / 2; LC.height = H / 2; LX = LC.getContext('2d'); }
    const m = LX, dusk = Math.max(0, 1 - Math.abs(dark - .35) / .35), mix = (a, b) => Math.round(a + (b - a) * (1 - dusk));
    m.setTransform(.5, 0, 0, .5, 0, 0); m.globalCompositeOperation = 'source-over'; m.globalAlpha = 1; m.clearRect(0, 0, W, H); m.fillStyle = 'rgba(' + mix(70, 8) + ',' + mix(38, 14) + ',' + mix(64, 40) + ',' + (dark * .66) + ')'; m.fillRect(0, 0, W, H);
    m.globalCompositeOperation = 'destination-out';
    const inView = (x, y, r) => x > cam.x - r && x < cam.x + vw + r && y > cam.y - r && y < cam.y + vh + r;
    const spot = (ctx, img, x, y, r, a) => { if (!inView(x, y, r)) return; ctx.globalAlpha = a; ctx.drawImage(img, (x - cam.x - r) * z, (y - cam.y - r) * z, r * 2 * z, r * 2 * z); };
    const white = glowOf('255,255,255'), warm = glowOf('255,196,120'), red = glowOf('255,50,40'), blue = glowOf('70,120,255'), amber = glowOf('255,170,40');
    for (const [x, y] of LAMPS) spot(m, white, x, y - 6, 130, .9);
    const cars = g.cars.filter(c => c.hp > 0 && (c.driver !== 'none' || c === g.p.car) && inView(c.x, c.y, 260));
    for (const c of cars) { const L = G_VEH[c.type].len, ca = Math.cos(c.a), sa = Math.sin(c.a); m.save(); m.translate((c.x + ca * L * .45 - cam.x) * z, (c.y + sa * L * .45 - cam.y) * z); m.rotate(c.a); m.globalAlpha = c === g.p.car ? .95 : .8; m.drawImage(CONE, 0, -60 * z, 230 * z, 120 * z); m.restore(); spot(m, white, c.x, c.y, L * .7, .35); }
    for (const c of g.cars) if (c.type === 'sheriff' && c.driver === 'cop') spot(m, white, c.x, c.y, 80, .6);
    if (!g.p.car) spot(m, white, g.p.x, g.p.y - 10, 90, .7);
    for (const n of Object.keys(GIVERS)) { const q = giverPos(n); spot(m, white, q.x, q.y - 10, 40, .5); }
    const tg = targetOf(); if (tg && !g.ready) spot(m, white, tg.x, tg.y, 70, .7);
    m.globalAlpha = 1; m.globalCompositeOperation = 'source-over';
    cx.drawImage(LC, 0, 0, W, H);
    // the colour of the lights, added on top
    cx.globalCompositeOperation = 'lighter';
    for (const [x, y] of LAMPS) spot(cx, warm, x, y - 10, 46, dark * .45);
    cx.save(); cx.scale(z, z); cx.translate(-cam.x, -cam.y); cx.globalCompositeOperation = 'source-over'; cx.globalAlpha = Math.min(1, .3 + dark * .8); cx.strokeStyle = '#ffd08a';
    for (const [x0, y0, x1, y1, pat, off, lw] of lit3) { cx.lineWidth = lw * .85; cx.setLineDash(pat); cx.lineDashOffset = off; cx.beginPath(); cx.moveTo(x0, y0); cx.lineTo(x1, y1); cx.stroke(); } cx.setLineDash([]); cx.lineDashOffset = 0; cx.restore(); cx.globalCompositeOperation = 'lighter';
    for (const c of cars) { const L = G_VEH[c.type].len, wd = G_VEH[c.type].wid, ca = Math.cos(c.a), sa = Math.sin(c.a);
      for (const sg of [-1, 1]) { const rx = c.x - ca * L * .5 - sa * wd * .35 * sg, ry = c.y - sa * L * .5 + ca * wd * .35 * sg; spot(cx, red, rx, ry, c.braking ? 16 : 9, dark * (c.braking ? .9 : .6)); const fx2 = c.x + ca * L * .5 - sa * wd * .3 * sg, fy2 = c.y + sa * L * .5 + ca * wd * .3 * sg; spot(cx, warm, fx2, fy2, 10, dark * .8); } }
    for (const c of g.cars) { if (c.hp <= 0) continue; if (c.type === 'sheriff' && c.driver === 'cop') { const ph = (Math.sin(t * 9) + 1) / 2; spot(cx, red, c.x, c.y - 8, 60, (.25 + dark * .5) * ph); spot(cx, blue, c.x, c.y + 8, 60, (.25 + dark * .5) * (1 - ph)); }
      else if (c.type === 'plow' && (c.driver !== 'none' || c === g.p.car)) spot(cx, amber, c.x, c.y, 40, dark * .5 * (.5 + Math.sin(t * 5) * .5)); }
    cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over';
  }
  let radar = null;
  function drawRadar(t) {
    if (!radar) { radar = document.createElement('canvas'); radar.width = GW * 2; radar.height = GH * 2; const m = radar.getContext('2d'); for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) { const c = T[y][x]; m.fillStyle = c === 'r' || c === 'h' ? '#9aa1ad' : c === 'b' ? '#3a4050' : c === 'i' ? '#6fa0d0' : c === 'p' ? '#6a707c' : c === 's' ? '#7a808c' : c === 'f' ? '#cdd5df' : '#dfe5ee'; m.fillRect(x * 2, y * 2, 2, 2); } }
    const R0 = 70, X0 = 20 + R0, Y0 = H - 20 - R0, me = g.p.car || g.p;
    cx.fillStyle = 'rgba(0,0,0,.35)'; cx.beginPath(); cx.arc(X0 + 3, Y0 + 4, R0 + 2, 0, 7); cx.fill();
    cx.save(); cx.beginPath(); cx.arc(X0, Y0, R0, 0, 7); cx.clip(); cx.fillStyle = '#0b0d18'; cx.fillRect(X0 - R0, Y0 - R0, R0 * 2, R0 * 2);
    cx.drawImage(radar, me.x / GT * 2 - R0, me.y / GT * 2 - R0, R0 * 2, R0 * 2, X0 - R0, Y0 - R0, R0 * 2, R0 * 2);
    const ph = (Math.sin(t * 6) + 1) / 2;
    for (const c of g.cars) if (c.type === 'sheriff' && c.driver === 'cop') { const x = X0 + (c.x - me.x) / GT * 2, y = Y0 + (c.y - me.y) / GT * 2; cx.fillStyle = '#3b7bff'; cx.beginPath(); cx.arc(x, y, 3.5, 0, 7); cx.fill(); cx.globalAlpha = ph; cx.fillStyle = '#ff3b30'; cx.beginPath(); cx.arc(x, y, 3.5, 0, 7); cx.fill(); cx.globalAlpha = 1; }
    const dk = darkOf(g.ready ? 20 : g.tod); if (dk > .05) { cx.fillStyle = 'rgba(8,14,38,' + dk * .4 + ')'; cx.fillRect(X0 - R0, Y0 - R0, R0 * 2, R0 * 2); }
    cx.restore();
    const tg = targetOf(); if (tg) { let dx = (tg.x - me.x) / GT * 2, dy = (tg.y - me.y) / GT * 2; const d = Math.hypot(dx, dy); if (d > R0 - 6) { dx *= (R0 - 6) / d; dy *= (R0 - 6) / d; } cx.fillStyle = '#ffd23f'; cx.beginPath(); cx.arc(X0 + dx, Y0 + dy, 5 + Math.sin(t * 6), 0, 7); cx.fill(); cx.strokeStyle = '#000'; cx.lineWidth = 1.5; cx.stroke(); }
    cx.strokeStyle = 'rgba(255,255,255,.75)'; cx.lineWidth = 3; cx.beginPath(); cx.arc(X0, Y0, R0, 0, 7); cx.stroke();
    text('N', X0, Y0 - R0 + 9, 10, 'rgba(255,255,255,.7)', 'center', 900);
    cx.save(); cx.translate(X0, Y0); cx.rotate(g.p.car ? g.p.car.a : 0); cx.fillStyle = '#fff'; cx.strokeStyle = '#05060c'; cx.lineWidth = 1.5; cx.beginPath(); cx.moveTo(8, 0); cx.lineTo(-5, -5); cx.lineTo(-3, 0); cx.lineTo(-5, 5); cx.closePath(); cx.fill(); cx.stroke(); cx.restore();
  }
  const FLAKES = Array.from({ length: 110 }, (_, k) => ({ x: hsh(k, 5), y: hsh(k, 9), d: k < 60 ? 0 : k < 95 ? 1 : 2, s: hsh(k, 2) }));
  g.draw = () => {
    const t = now(), z = g.cam.z, cam = g.cam, vw = W / z, vh = H / z;
    g.frame = (g.frame || 0) + 1;
    if (g.ready) { const tt = t * .03; cam.x = 104 * GT + (Math.sin(tt) + 1) / 2 * 50 * GT; cam.y = 30 * GT + (Math.cos(tt * .8) + 1) / 2 * 50 * GT; cam.z = .8; }
    const dark = g.ready ? .85 : darkOf(g.tod);
    cx.fillStyle = TC.n; cx.fillRect(0, 0, W, H);
    cx.save(); cx.scale(z, z); cx.translate(-cam.x, -cam.y);
    const NI = Math.ceil(GW * GT / CH), NJ = Math.ceil(GH * GT / CH);
    for (let j = Math.max(0, Math.floor(cam.y / CH)); j <= Math.min(NJ - 1, Math.floor((cam.y + vh) / CH)); j++) for (let i = Math.max(0, Math.floor(cam.x / CH)); i <= Math.min(NI - 1, Math.floor((cam.x + vw) / CH)); i++) cx.drawImage(chunkOf(i, j).cv, i * CH - 1, j * CH - 1);
    // Mason's booth at the shop
    { const b = P2('booth'); cx.strokeStyle = g.stars ? '#ffd23f' : 'rgba(255,210,63,.5)'; cx.lineWidth = 3; cx.setLineDash([8, 6]); cx.strokeRect(b.x - 34, b.y - 50, 60, 100); cx.setLineDash([]); cx.save(); cx.translate(b.x - 4, b.y); cx.rotate(-Math.PI / 2); text("MASON'S BOOTH · RESPRAY $50", 0, 0, 10, '#1f2a36', 'center', 900); cx.restore(); }
    // scrap piles
    Wd.scrap.forEach(([sx, sy], i) => { if (g.scrap.includes(i)) return; const X = sx * GT, Y = sy * GT; if (X < cam.x - 40 || X > cam.x + vw + 40 || Y < cam.y - 40 || Y > cam.y + vh + 40) return; cx.fillStyle = 'rgba(0,0,0,.2)'; cx.beginPath(); cx.ellipse(X + 3, Y + 4, 14, 6, 0, 0, 7); cx.fill(); for (let k = 0; k < 5; k++) { cx.save(); cx.translate(X + (k - 2) * 4, Y - k % 2 * 4); cx.rotate(k); cx.fillStyle = ['#8b95a3', '#6b7280', '#a35f2a'][k % 3]; cx.fillRect(-8, -2, 16, 4); cx.restore(); }
      cx.globalAlpha = Math.max(0, Math.sin(t * 2.5 + i)); cx.fillStyle = '#fff'; cx.fillRect(X + 6, Y - 10, 2, 6); cx.fillRect(X + 4, Y - 8, 6, 2); cx.globalAlpha = 1; });
    // cash on the ground
    for (const d of g.drops) { const bob = Math.sin(t * 4 + d.x) * 2; cx.globalAlpha = Math.min(1, d.t); cx.fillStyle = 'rgba(0,0,0,.25)'; cx.fillRect(d.x - 8, d.y + 2, 18, 6); cx.save(); cx.translate(d.x, d.y - 6 + bob); cx.rotate(-.25); cx.fillStyle = '#3f8f4a'; cx.fillRect(-10, -5, 20, 10); cx.strokeStyle = '#a8e0a0'; cx.lineWidth = 1; cx.strokeRect(-8, -3.5, 16, 7); text('$', 0, 0, 9, '#e8ffe6', 'center', 900); cx.restore(); cx.globalAlpha = 1; }
    // things that move, back to front
    const items = [];
    for (const c of g.cars) if (c.x > cam.x - 120 && c.x < cam.x + vw + 120 && c.y > cam.y - 120 && c.y < cam.y + vh + 120) items.push({ y: c.y, f: () => drawCar(c, t) });
    for (const pd of g.peds) items.push({ y: pd.y, f: () => { if (pd.down > 0) { cx.save(); cx.translate(pd.x, pd.y); cx.rotate(Math.PI / 2); person(0, 10, pd, 0); cx.restore(); } else person(pd.x, pd.y, pd, pd.moving ? t : 0); } });
    for (const n of Object.keys(GIVERS)) { const q = giverPos(n), C = RPG_CREW[n]; items.push({ y: q.y, f: () => person(q.x, q.y, { ...C, dir: 'down' }, 0) }); }
    if (!g.p.car && !g.ready) items.push({ y: g.p.y, f: () => { if (g.p.down > 0) { cx.save(); cx.translate(g.p.x, g.p.y); cx.rotate(Math.PI / 2); person(0, 10, { shirt: '#ff8a1e', vest: true, cap: '#ff8a1e', dir: 'down' }, 0); cx.restore(); } else { person(g.p.x, g.p.y, { shirt: '#ff8a1e', vest: true, cap: '#ff8a1e', glasses: true, ppe: true, dir: g.p.dir, moving: g.p.moving }, g.p.run / 30); if (g.p.punch > 0) { const [dx, dy] = DIRV[g.p.dir] || [0, 1], k = 1 - g.p.punch / .22, reach = 8 + Math.sin(k * Math.PI) * 16, fx2 = g.p.x + dx * reach, fy2 = g.p.y - 22 + dy * reach; cx.strokeStyle = 'rgba(255,255,255,' + (1 - k) * .8 + ')'; cx.lineWidth = 3; cx.beginPath(); cx.arc(g.p.x, g.p.y - 22, 24, Math.atan2(dy, dx) - .7, Math.atan2(dy, dx) + .7); cx.stroke(); cx.fillStyle = '#d9a57a'; cx.beginPath(); cx.arc(fx2, fy2, 5, 0, 7); cx.fill(); } } } });
    items.sort((a, b) => a.y - b.y); for (const it of items) it.f();
    for (const f of g.fx) { if (f.kind === 'smoke') { cx.fillStyle = 'rgba(80,80,90,' + f.t * .5 + ')'; cx.beginPath(); cx.arc(f.x, f.y - (1 - f.t) * 30, 8 + (1 - f.t) * 10, 0, 7); cx.fill(); } else if (f.kind === 'puff') { cx.fillStyle = 'rgba(240,244,250,' + f.t * .6 + ')'; cx.beginPath(); cx.arc(f.x, f.y, 3 + (.55 - f.t) * 12, 0, 7); cx.fill(); } else if (f.kind === 'snow') { cx.fillStyle = 'rgba(255,255,255,' + f.t + ')'; cx.beginPath(); cx.arc(f.x, f.y, 5 + (1 - f.t) * 8, 0, 7); cx.fill(); } else { cx.fillStyle = f.color; cx.fillRect(f.x, f.y, 3, 3); } }
    city3D(cam, z, vw, vh, dark);
    // where to go: a ring on the ground, and the crew member with the next mission
    const tg = targetOf();
    if (tg && !g.ready) { const pr = 30 + Math.sin(t * 4) * 6; cx.strokeStyle = '#ffd23f'; cx.lineWidth = 4; cx.beginPath(); cx.arc(tg.x, tg.y, pr, 0, 7); cx.stroke(); cx.fillStyle = 'rgba(255,210,63,.18)'; cx.beginPath(); cx.arc(tg.x, tg.y, pr, 0, 7); cx.fill(); if (tg.giver) text('!', tg.x, tg.y - 62 + Math.sin(t * 5) * 3, 26, '#ffd23f', 'center', 900); }
    cx.restore();
    nightLayer(dark, t, cam, z, vw, vh);
    // sparks and the floating words stay bright at night
    cx.save(); cx.scale(z, z); cx.translate(-cam.x, -cam.y); drawFx(g, 0); cx.restore();
    // falling snow in three depths, drifting with the wind
    const wind = Math.sin(t * .3) * 30;
    for (const f of FLAKES) { const sp = [40, 70, 120][f.d], sz = [1.1, 1.8, 2.8][f.d], sx = ((f.x * W + t * (wind + 15) * (.5 + f.d * .4) + Math.sin(t + f.s * 9) * 8) % W + W) % W, sy = (f.y * H + t * sp * (.8 + f.s * .4)) % H;
      cx.fillStyle = f.d === 2 ? 'rgba(255,255,255,.55)' : 'rgba(255,255,255,.85)'; if (f.d === 2) { cx.beginPath(); cx.arc(sx, sy, sz, 0, 7); cx.fill(); } else cx.fillRect(sx - sz, sy - sz, sz * 2, sz * 2); }
    if (g.ready) { cx.fillStyle = 'rgba(5,6,12,.3)'; cx.fillRect(0, 0, W, H); drawMsg(g); return; }
    // screen-space: the edge arrow, HUD
    if (tg) { const X = (tg.x - cam.x) * z, Y = (tg.y - cam.y) * z; if (X < 10 || X > W - 10 || Y < 60 || Y > H - 10) { const a = Math.atan2(Y - H / 2, X - W / 2), ex = W / 2 + Math.cos(a) * (W / 2 - 30), ey = Math.max(80, Math.min(H - 30, H / 2 + Math.sin(a) * (H / 2 - 30))); cx.save(); cx.translate(ex, ey); cx.rotate(a); cx.fillStyle = '#ffd23f'; cx.strokeStyle = '#000'; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(18, 0); cx.lineTo(-9, -12); cx.lineTo(-9, 12); cx.closePath(); cx.fill(); cx.stroke(); cx.restore(); } }
    { const gr = cx.createLinearGradient(0, 0, 0, 72); gr.addColorStop(0, 'rgba(5,6,12,.85)'); gr.addColorStop(.75, 'rgba(5,6,12,.6)'); gr.addColorStop(1, 'rgba(5,6,12,0)'); cx.fillStyle = gr; cx.fillRect(0, 0, W, 72); }
    const st = cur(), M = g.mis ? G_MISSIONS[g.mis.i] : null;
    text(M ? M.name.toUpperCase() : g.m < G_MISSIONS.length ? 'NEXT: ' + G_MISSIONS[g.m].who.toUpperCase() : 'FREE ROAM', 14, 16, 14, '#ff8a1e', 'left', 900);
    { let s2 = st && st.ram ? 'Bump the GFD truck (' + ((g.cars.find(c => c.tag === 'gfd') || {}).joyHits || 0) + '/3), or stop it and pull them out' : st && st.text ? st.text : !M && g.retryI != null ? 'Press R to try ' + G_MISSIONS[g.retryI].name + ' again, or go see ' + G_MISSIONS[g.retryI].who : !M && g.m < G_MISSIONS.length ? 'Go see ' + G_MISSIONS[g.m].who + ' in the shop yard (yellow marker)' : !M ? 'Collect scrap, explore, drive anything' : ''; cx.font = '700 15px ' + P.font; while (cx.measureText(s2).width > W - 330 && s2.length > 4) s2 = s2.slice(0, -2); text(s2, 14, 40, 15, '#fff', 'left', 700); }
    text('$' + g.cash.toLocaleString(), W - 14, 18, 22, '#7ee08a', 'right', 900);
    text(clockOf(g.tod), W - 160, 18, 13, '#aab3c2', 'right', 800);
    { const hot = g.stars >= 3, glow = hot ? 6 + Math.sin(t * 4) * 4 : 0; for (let k = 0; k < 5; k++) { if (k < g.stars && hot) { cx.shadowColor = '#ffb020'; cx.shadowBlur = glow; } text('★', W - 150 + k * 22, 44, 20, k < g.stars ? '#ffd23f' : 'rgba(255,255,255,.2)', 'center', 900); cx.shadowBlur = 0; } }
    if (g.mis && g.mis.timer != null) text(Math.max(0, Math.ceil(g.mis.timer)) + 's', W / 2 + 120, 18, 22, g.mis.timer < 15 ? P.rd : '#fff', 'center', 900);
    if (g.mis && g.mis.cargo != null) { text(g.mis.cargoName.toUpperCase(), W / 2 + 60, 44, 11, '#ccc', 'right', 800); cx.fillStyle = '#333'; cx.fillRect(W / 2 + 66, 39, 110, 9); cx.fillStyle = g.mis.cargo > 40 ? '#7ee08a' : P.rd; cx.fillRect(W / 2 + 66, 39, 110 * g.mis.cargo / 100, 9); }
    // the speedometer and the damage, bottom right
    if (g.p.car) { const c = g.p.car, V = G_VEH[c.type], gx = W - 70, gy = H - 64, R = 44, f = Math.min(1, Math.abs(c.v) / V.max), hp = Math.max(0, c.hp) / V.hp, a0 = Math.PI * .75;
      cx.fillStyle = 'rgba(5,6,12,.72)'; cx.beginPath(); cx.arc(gx, gy, R + 10, 0, 7); cx.fill();
      cx.lineCap = 'round'; cx.lineWidth = 6; cx.strokeStyle = 'rgba(255,255,255,.14)'; cx.beginPath(); cx.arc(gx, gy, R, a0, a0 + Math.PI * 1.5); cx.stroke();
      if (f > .01) { cx.strokeStyle = f > .85 ? '#ff8a1e' : '#ffd23f'; cx.beginPath(); cx.arc(gx, gy, R, a0, a0 + Math.PI * 1.5 * f); cx.stroke(); }
      cx.lineWidth = 4; cx.strokeStyle = 'rgba(255,255,255,.1)'; cx.beginPath(); cx.arc(gx, gy, R - 11, a0, a0 + Math.PI * 1.5); cx.stroke(); if (hp > .01) { cx.strokeStyle = hp > .3 ? '#7ee08a' : P.rd; cx.beginPath(); cx.arc(gx, gy, R - 11, a0, a0 + Math.PI * 1.5 * hp); cx.stroke(); } cx.lineCap = 'butt';
      text(String(Math.round(Math.abs(c.v) / 4.4)), gx, gy - 3, 24, '#fff', 'center', 900); text('MPH', gx, gy + 17, 10, '#9aa3b2', 'center', 800); }
    else { cx.fillStyle = 'rgba(5,6,12,.7)'; rr(W - 132, H - 26, 120, 15, 7); cx.fill(); cx.fillStyle = '#ff8a1e'; rr(W - 128, H - 22, 112 * Math.max(0, g.p.hp) / 100, 7, 3); cx.fill(); }
    if (!g.dlg) { const h = g.p.car ? (Math.abs(g.p.car.v) < 80 ? 'Get out' : '') : nearestGiver() ? (G_MISSIONS[g.m] && !g.mis && G_MISSIONS[g.m].who === nearestGiver() ? 'Start: ' + G_MISSIONS[g.m].name : 'Talk to ' + nearestGiver()) : nearestCar() ? 'Get in' : '';
      if (h && !(g.p.car && g.p.car.v > 5)) { cx.font = '800 14px ' + P.font; const w = cx.measureText(h).width + 70; cx.fillStyle = 'rgba(5,6,12,.75)'; rr(W / 2 - w / 2, H - 46, w, 30, 15); cx.fill(); cx.fillStyle = '#ff8a1e'; rr(W / 2 - w / 2 + 6, H - 41, 46, 20, 6); cx.fill(); text('SPACE', W / 2 - w / 2 + 29, H - 31, 10, '#05060c', 'center', 900); text(h, W / 2 - w / 2 + 60, H - 31, 14, '#fff', 'left', 800); } }
    drawRadar(t);
    if (g.mis && cur() && cur().wait) { const w2 = Math.min(1, g.mis.waitT / cur().wait); cx.fillStyle = '#333'; cx.fillRect(W / 2 - 100, H / 2 + 60, 200, 10); cx.fillStyle = '#ffd23f'; cx.fillRect(W / 2 - 100, H / 2 + 60, 200 * w2, 10); }
    if (g.savedT > 0) { cx.globalAlpha = Math.min(1, g.savedT); text('✓ Saved', 180, H - 16, 12, '#7ee08a', 'left', 800); cx.globalAlpha = 1; }
    if (g.passed) { cx.globalAlpha = Math.min(1, g.passed.t * 2); cx.shadowColor = '#000'; cx.shadowBlur = 12; text(g.passed.s, W / 2, H / 2 - 70, 44, g.passed.bad ? '#ff5b4f' : '#ffd23f', 'center', 900); cx.shadowBlur = 0; text(g.passed.sub, W / 2, H / 2 - 30, 18, '#fff', 'center', 800); cx.globalAlpha = 1; }
    if (g.dlg) { const d = g.dlg, [who, line] = d.lines[d.i], C = RPG_CREW[who], X = 30, Y = H - 150; panel(X, Y, W - 60, 128, '#ff8a1e');
      cx.fillStyle = '#1a1d28'; rr(X + 14, Y + 14, 96, 100, 10); cx.fill(); cx.save(); rr(X + 14, Y + 14, 96, 100, 10); cx.clip(); cx.translate(X + 62, Y + 120); cx.scale(2, 2); person(0, 0, C ? { ...C, dir: 'down' } : { shirt: '#ff8a1e', vest: true, dir: 'down' }, 0); cx.restore();
      text(C ? C.full : who, X + 128, Y + 26, 18, '#ff8a1e', 'left', 900); if (C) text(C.role, X + 128 + cx.measureText(C.full).width + 12, Y + 27, 12, '#aaa', 'left', 700);
      const shown = line.slice(0, Math.floor(d.chars)); cx.font = '600 17px ' + P.font; let ln = '', ly = Y + 58; for (const wd of shown.split(' ')) { if (cx.measureText(ln + wd).width > W - 220) { text(ln, X + 128, ly, 17, '#fff', 'left', 600); ln = ''; ly += 24; } ln += wd + ' '; } text(ln, X + 128, ly, 17, '#fff', 'left', 600);
      if (d.chars >= line.length) { cx.globalAlpha = .5 + Math.sin(t * 6) * .5; text('Space ▸', W - 50, Y + 110, 13, '#8fb8ff', 'right', 800); cx.globalAlpha = 1; } }
    if (g.busted > 0) { cx.fillStyle = 'rgba(0,0,0,' + Math.min(.6, (2.5 - g.busted)) + ')'; cx.fillRect(0, 0, W, H); cx.shadowColor = '#000'; cx.shadowBlur = 16; text(g.bustKind === 'ko' ? 'KNOCKED OUT' : 'BUSTED', W / 2, H / 2, 64, g.bustKind === 'ko' ? '#ff8a1e' : '#ff3b30', 'center', 900); cx.shadowBlur = 0; }
    if (g.credits) { const c = g.credits.t; cx.fillStyle = 'rgba(5,6,12,' + Math.min(.92, c * .8) + ')'; cx.fillRect(0, 0, W, H);
      const roll = [['GFD', '', 60, '#ff8a1e'], ['', '', 20], ['Starring the crew of Gerarden Fabrication', '', 16, '#aaa'], ['', '', 16]].concat(Object.values(RPG_CREW).map(c2 => [c2.full, c2.role, 22, '#fff'])).concat([['', '', 20], ['Brown County Sheriff: they were very patient', '', 15, '#aaa'], ['and you, behind the wheel', '', 22, '#7ee08a'], ['', '', 30], ['No one was hurt in the making of this game. Some cars were.', '', 14, '#aaa']]);
      let y = H + 20 - c * 52; for (const [a, b, sz, col] of roll) { if (y > 30 && y < H + 40) { text(a, W / 2, y, sz, col || '#fff', 'center', 900); if (b) text(b, W / 2, y + 22, 13, '#aaa', 'center', 700); } y += sz + (b ? 34 : 16); }
      if (c > 1.5) text('Space to skip', W - 20, H - 20, 12, '#aaa', 'right', 700); }
    vignette();
    if (g.msgT > 0 && g.msg && !g.over && !g.dlg) { cx.globalAlpha = Math.min(1, g.msgT); cx.font = '800 18px ' + P.font; const mw = cx.measureText(g.msg).width + 32; cx.fillStyle = 'rgba(5,6,12,.7)'; rr(W / 2 - mw / 2, H - 100, mw, 34, 17); cx.fill(); text(g.msg, W / 2, H - 83, 18, '#ffd23f', 'center', 800); cx.globalAlpha = 1; }
    const keepMsg = g.msgT; g.msgT = 0; drawMsg(g); g.msgT = keepMsg;
  };
  g._w = Wd; g._mk = mkCar; g._mission = () => g.mis; g._cur = cur; g._target = targetOf; g._action = action; g._start = startMission;
  return g;
}

const GAMES = [
  { id: 'rpg', make: rpg, name: 'First Week at Gerarden', pitch: 'A top-down RPG: you are the new hire. Sweep, saw, run Daisy, weld and ship the big job by Friday, with the real crew.' },
  { id: 'gfd', make: gfd, name: 'GFD', pitch: 'Open world, top-down, around the shop and into the city. Drive anything, run missions for the crew, keep ahead of the sheriff. Nobody dies.' },
  { id: 'sam', make: sam, name: 'Steel Toe Sam', pitch: 'Run, jump and stomp across the shop to the punch clock before quitting time. Shop vacs bite. PO crates hide coffee and hard hats.' },
  { id: 'forklift', make: forklift, name: 'Forklift Crossing', pitch: 'Drive a forklift and its pallet to the shipping dock, past golf carts, pallet jacks, other forklifts and a Roomba with a grudge. Ride the conveyors.' },
  { id: 'gusset', make: gusset, name: 'Flappy Gusset', pitch: 'A pigeon cut from 1/4" plate flaps through the I-beams. Every tenth beam passes QC.' },
  { id: 'inbox', make: asteroids, name: 'Inbox Asteroids', pitch: 'Blast "Quick question?" emails out of the sky. Reply-alls split into three. Inbox zero lasts about four seconds.' },
  { id: 'backlog', make: breaker, name: 'Backlog Breaker', pitch: 'Smash the to-do list one ticket at a time. Catch Overtime for more balls; avoid the Meeting, which slows everything down.' },
  { id: 'dope', make: dope, name: 'Dope Run', pitch: 'Thirty days to pay off Vinnie the loan shark: buy low in one part of town, sell high in another, and keep one step ahead of Officer Hardass.' },
  { id: 'pinball', make: pinball, name: 'Night Shift Pinball', pitch: 'Flippers, a spring launcher and bumpers named after the machines. Drain it and the forklift will get it.' },
];

// ===================================================== the window around the games
function build() {
  ov = document.createElement('div'); ov.id = 'games'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Waiting games');
  ov.innerHTML = '<div class="gbar"><h2>Waiting games</h2><span class="gnote" id="gNote" role="status"></span><button class="btn gh" id="gMenu" hidden>All games</button><button class="btn gh" id="gFull" aria-pressed="false">Full screen (F11)</button><button class="btn gh" id="gClose">Close (Esc)</button></div>' +
    '<div class="glist" id="gList"></div>' +
    '<div class="gplay" id="gPlay" hidden><div class="gdom" id="gDom" hidden></div><canvas id="gCanvas" width="' + W + '" height="' + H + '" tabindex="0"></canvas>' +
    '<div class="gkeys" id="gKeys" aria-label="Controls"></div><div class="gwait" id="gWait" hidden role="alert"><b id="gWho"></b><span id="gWhat"></span><div><button class="btn or" id="gAnswer">Answer now</button><button class="btn gh" id="gKeep">Keep playing</button></div></div></div>';
  document.body.appendChild(ov);
  cv = $('gCanvas'); cx = cv.getContext('2d');
  $('gClose').onclick = close; $('gMenu').onclick = menu;
  $('gFull').onclick = () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else document.documentElement.requestFullscreen().catch(() => {}); cv.focus(); };
  addEventListener('fullscreenchange', () => { const on = !!document.fullscreenElement; $('gFull').textContent = on ? 'Exit full screen (F11)' : 'Full screen (F11)'; $('gFull').setAttribute('aria-pressed', String(on)); requestAnimationFrame(fit); });
  addEventListener('resize', () => requestAnimationFrame(fit));
  $('gKeep').onclick = () => { $('gWait').hidden = true; pending = null; paused = false; cv.focus(); };
  $('gAnswer').onclick = () => { const id = pending && pending.id; close(); if (id && window.fleetGo) window.fleetGo(id, 'reply'); };
  $('gDom').addEventListener('click', e => { const b = e.target.closest('button'); if (b && game && game.click && !b.disabled) game.click(b, $('gDom')); });
  $('gList').addEventListener('click', e => { const b = e.target.closest('[data-game]'); if (b) play(b.dataset.game); });
  cv.addEventListener('pointermove', e => { if (game && game.pointer) { const r = cv.getBoundingClientRect(); game.pointer((e.clientX - r.left) * W / r.width); } });
  $('gPlay').addEventListener('pointerdown', () => cv.focus());
  cv.addEventListener('pointerdown', () => { if (paused && $('gWait').hidden) { paused = false; return; } if (!game) return; if (game.ready || game.over) start(); else game.key('action', true); });
}
const KEYOF = { '↑': 'up', '↓': 'down', '←': 'left', '→': 'right', W: 'up', Space: 'action', F: 'attack', R: 'retry', Z: 'left', '/': 'right' };
function keysUI() {
  const el = $('gKeys'); if (!el || !game) return;
  const list = (game.controls || []).slice(); if (!game.dom) list.splice(Math.max(0, list.length - 1), 0, [['M'], 'sound']);
  el.innerHTML = list.map(([ks, what]) => '<span class="gk">' + ks.map(k => '<kbd' + (KEYOF[k] ? ' data-k="' + KEYOF[k] + '"' : '') + '>' + k + '</kbd>').join('') + '<em>' + what + '</em></span>').join('');
}
function keysLit() { const el = $('gKeys'); if (el) el.querySelectorAll('kbd[data-k]').forEach(k => k.classList.toggle('on', !!keys[k.dataset.k])); }
function menu() {
  stop(); game = null; $('gPlay').hidden = true; $('gList').hidden = false; $('gMenu').hidden = true;
  $('gList').innerHTML = GAMES.map(x => '<button class="gcard" data-game="' + x.id + '"><b>' + x.name + '</b><span>' + x.pitch + '</span><em>Best: ' + (best[x.id] || 0) + '</em></button>').join('');
  const first = $('gList').querySelector('button'); if (first) first.focus();
}
// The game picture grows to fill the window (or the whole screen) at 4:3, and is drawn at the screen's own
// sharpness: the canvas keeps the games' 800 x 600 coordinates and the frame is scaled by K.
let K = 1;
function fit() {
  if (!cv || !ov || ov.hidden || $('gPlay').hidden || cv.hidden) return;
  const box = $('gPlay').getBoundingClientRect(), keysH = ($('gKeys').offsetHeight || 0) + 12, w = Math.floor(Math.max(240, Math.min(box.width, (box.height - keysH) * 4 / 3)));
  cv.style.width = w + 'px'; cv.style.height = Math.floor(w * 3 / 4) + 'px';
  const k = Math.max(1, Math.min(2.5, Math.round(w * (window.devicePixelRatio || 1) / W * 4) / 4));
  if (k !== K) { K = k; cv.width = Math.round(W * K); cv.height = Math.round(H * K); cx = cv.getContext('2d'); }
}
function play(id) {
  const G = GAMES.find(x => x.id === id); if (!G) return;
  P = palette(); game = G.make(); $('gList').hidden = true; $('gPlay').hidden = false; $('gMenu').hidden = false; $('gWait').hidden = true; paused = false;
  cv.hidden = !!game.dom; $('gDom').hidden = !game.dom;
  if (game.dom) { stop(); game.render($('gDom')); keysUI(); const f = $('gDom').querySelector('button:not([disabled])'); if (f) f.focus(); return; }
  cv.setAttribute('aria-label', G.name + '. ' + game.howto + '. Space to start, P to pause, Esc to close.');
  keysUI(); fit(); cv.focus(); loop();
}
function start() { if (!game) return; const id = game.id; if (game.over) { if (performance.now() - (game.overAt || 0) < 900) return; game = GAMES.find(x => x.id === id).make(); keysUI(); } game.ready = false; if (game.onStart) game.onStart(); }
function stop() { cancelAnimationFrame(raf); raf = 0; }
function loop() {
  stop(); last = performance.now();
  const f = t => {
    raf = requestAnimationFrame(f);
    const dt = Math.min(.05, (t - last) / 1000); last = t;
    if (!game || document.hidden) return;
    cx.setTransform(K, 0, 0, K, 0, 0);
    if (!paused) { if (game.freeze > 0) game.freeze -= dt; else { game.update(dt); if (game.msgT > 0) game.msgT -= dt; } stepFx(game, dt); }
    cx.save(); if (game.shake) cx.translate(rnd(-game.shake, game.shake), rnd(-game.shake, game.shake)); game.draw(); cx.restore();
    if (paused && $('gWait').hidden) { cx.fillStyle = P.bg; cx.globalAlpha = .55; cx.fillRect(0, 0, W, H); cx.globalAlpha = 1; panel(W / 2 - 200, H / 2 - 70, 400, 140, P.sk); text('PAUSED', W / 2, H / 2 - 22, 36, P.sk, 'center', 900); text('P to carry on  ·  M sound ' + (gameMute ? 'off' : 'on'), W / 2, H / 2 + 26, 16, P.mut, 'center', 600); }
  };
  raf = requestAnimationFrame(f);
}
function open() {
  if (!ov) build();
  P = palette(); ov.hidden = false; document.documentElement.classList.add('gaming'); menu(); note();
}
function close() { if (!ov) return; stop(); game = null; ov.hidden = true; document.documentElement.classList.remove('gaming'); pending = null; }
function note() { const n = $('gNote'); if (n) n.textContent = waitingNow.length ? waitingNow.length + ' waiting on you' : 'Nothing is waiting on you. Play on.'; }
let waitingNow = [];
// The fleet tells the games who is waiting. Anything new pauses the game and says so, with a way straight to the answer.
function watch(list) {
  waitingNow = list || [];
  const keys2 = waitingNow.map(p => p.id + '\u0000' + p.waiting), fresh = waitingNow.filter((p, i) => !seen.has(keys2[i]));
  seen = new Set(keys2);
  if (!ov || ov.hidden) return;
  note();
  if (fresh.length && game && !game.over) {
    pending = fresh[0]; paused = true;
    $('gWho').textContent = (pending.name || pending.id) + ' needs you'; $('gWhat').textContent = pending.waiting; $('gWait').hidden = false; $('gAnswer').focus();
  }
}
const KEYMAP = { n: 'new', N: 'new', f: 'attack', F: 'attack', x: 'attack', X: 'attack', r: 'retry', R: 'retry', ArrowUp: 'up', w: 'up', W: 'up', ArrowDown: 'down', s: 'down', S: 'down', ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right', z: 'left', Z: 'left', '/': 'right', ' ': 'action', Enter: 'action' };
addEventListener('keydown', e => {
  if (!ov || ov.hidden) return;
  if (e.key === 'Escape') { e.preventDefault(); if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return; } return close(); }
  if (!game || game.dom || !$('gWait').hidden) return;
  const ae = document.activeElement; if (ae && ae !== cv && /^(BUTTON|INPUT|TEXTAREA|SELECT|A)$/.test(ae.tagName)) return;
  if (e.key === 'p' || e.key === 'P') { paused = !paused; return; }
  if (e.key === 'm' || e.key === 'M') { gameMute = !gameMute; const b = store.get(); b.__mute = gameMute; store.set(b); best = b; return; }
  const k = KEYMAP[e.key]; if (!k) return; e.preventDefault();
  if (k === 'action' && (game.ready || game.over)) return start();
  if (!keys[k] && !paused) game.key(k, true);
  keys[k] = true; keysLit();
});
addEventListener('keyup', e => { const k = KEYMAP[e.key]; if (k) { keys[k] = false; keysLit(); } });
addEventListener('blur', () => { for (const k of Object.keys(keys)) keys[k] = false; keysLit(); if (game && !game.ready && !game.over) paused = true; });
window.FleetGames = { open, close, watch, _step: dt => game && game.update(dt), _level: makeLevel, state: () => ({ open: !!(ov && !ov.hidden), game: game && game.id, scale: K, paused, score: game ? game.score : 0, over: !!(game && game.over), ready: !!(game && game.ready) }), _game: () => game };
})();
