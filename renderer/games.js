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
function drawMsg(g) {
  if (g.msgT > 0 && g.msg) { cx.globalAlpha = Math.min(1, g.msgT); text(g.msg, W / 2, H / 2 - 40, 28, P.or); cx.globalAlpha = 1; }
  if (g.over) {
    cx.fillStyle = P.bg; cx.globalAlpha = .75; cx.fillRect(0, H / 2 - 10, W, 120); cx.globalAlpha = 1;
    text(g.overText || 'GAME OVER', W / 2, H / 2 + 20, 34, P.rd);
    text('Score ' + g.score + (g.newBest ? '  ·  new best!' : '') + '   ·   Space to play again', W / 2, H / 2 + 70, 18, P.ink, 'center', 600);
  }
  if (g.ready) {
    cx.fillStyle = P.bg; cx.globalAlpha = .8; cx.fillRect(60, H / 2 - 90, W - 120, 200); cx.globalAlpha = 1;
    text(g.title, W / 2, H / 2 - 45, 36, P.or); text(g.howto, W / 2, H / 2 + 10, 18, P.ink, 'center', 600); text('Press Space to start', W / 2, H / 2 + 60, 20, P.sk);
  }
}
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
}
function drawFx(g, ox = 0) { for (const q of fxOf(g)) { cx.globalAlpha = Math.max(0, Math.min(1, q.t / q.life * 1.5)); cx.fillStyle = q.color; cx.fillRect(q.x - ox - q.size / 2, q.y - q.size / 2, q.size, q.size); } cx.globalAlpha = 1; }
const now = () => performance.now() / 1000;
function vignette() { const v = cx.createRadialGradient(W / 2, H / 2, H * .35, W / 2, H / 2, H * .85); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.35)'); cx.fillStyle = v; cx.fillRect(0, 0, W, H); }
function end(g, overText) {
  if (g.over) return;
  g.over = true; g.overText = overText; g.overAt = performance.now();
  if (g.score > (best[g.id] || 0)) { best[g.id] = g.score; g.newBest = true; store.set(best); }
}

// ===================================================== Forklift Crossing
const COLS = 13, CW = W / COLS, ROWS = 10, CH = (H - 40) / ROWS, TOP = 40;
const DESKS = [1, 4, 6, 8, 11];
const FORK_QUIPS = ['Fender bender. Fill out the form.', 'Forklift vs forklift. Nobody wins.', 'Beep beep beep. Too late.', 'Pallet dropped. Everyone saw.', "That's a write-up.", 'Insurance would like a word.', 'The Roomba wins again.'];
const BELT_QUIPS = ['Drove off the conveyor. Bold.', 'The scrap pit claims another forklift.', 'Forklifts do not float.', 'That belt does not stop for anybody.'];
function forklift() {
  const g = { id: 'forklift', title: 'FORKLIFT CROSSING', howto: 'Drive the pallet to an open dock door. Ride the pallets over the conveyors.', score: 0, lives: 3, level: 1, ready: true,
    controls: [[['↑', '↓', '←', '→'], 'drive'], [['Space'], 'start'], [['P'], 'pause'], [['Esc'], 'close']] };
  g.reset = () => { g.px = 6; g.py = ROWS - 1; g.fx = g.px * CW; g.rx = g.fx; g.ry = g.py * CH; g.top = ROWS - 1; g.time = 30; g.dead = 0; g.hop = 0; };
  g.clock = 0; g.puff = 0;
  g.build = () => {
    const sp = 1 + .18 * (g.level - 1);
    g.lanes = [
      { row: 1, belt: true, dir: 1, v: 70 * sp, len: 3, gap: 5.5 }, { row: 2, belt: true, dir: -1, v: 95 * sp, len: 2, gap: 4 }, { row: 3, belt: true, dir: 1, v: 55 * sp, len: 4, gap: 6.5 },
      { row: 5, dir: -1, v: 110 * sp, len: 2, gap: 5, kind: 'fork' }, { row: 6, dir: 1, v: 70 * sp, len: 1, gap: 3.5, kind: 'jack' }, { row: 7, dir: -1, v: 140 * sp, len: 2, gap: 6, kind: 'cart' },
      { row: 8, dir: 1, v: 90 * sp, len: 3, gap: 7, kind: 'lift' }];
    if (g.level >= 2) g.lanes[4] = { row: 6, dir: 1, v: 190 * sp, len: 1, gap: 6, kind: 'roomba' };
    for (const L of g.lanes) { L.items = []; for (let x = rnd(0, L.gap) * CW; x < W + CW * 6; x += (L.len + rnd(L.gap * .6, L.gap * 1.3)) * CW) L.items.push(x); }
  };
  g.filled = []; g.build(); g.reset();
  g.key = k => {
    if (g.ready || g.over || g.dead > 0) return;
    const m = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[k]; if (!m) return;
    g.px = Math.max(0, Math.min(COLS - 1, Math.round(g.fx / CW) + m[0])); g.fx = g.px * CW; g.py = Math.max(0, Math.min(ROWS - 1, g.py + m[1]));
    if (g.py < g.top) { g.top = g.py; g.score += 10; }
    g.hop = .14;
  };
  const die = q => { g.lives--; g.dead = 1.1; say(g, q); g.shake = 9; const cx0 = g.rx + CW / 2, cy0 = TOP + g.ry + CH / 2; burst(g, cx0, cy0, '#8a5a2b', 18, 260, .9, 6, 500); burst(g, cx0, cy0, '#ffd23f', 12, 220, .7, 4, 500); if (g.lives <= 0) end(g, 'KEYS, PLEASE'); };
  g.update = dt => {
    if (g.ready || g.over) return;
    g.clock += dt; g.rx += (g.fx - g.rx) * Math.min(1, dt * 22); g.ry += (g.py * CH - g.ry) * Math.min(1, dt * 22); g.hop = Math.max(0, g.hop - dt);
    if ((g.puff -= dt) <= 0 && !(g.dead > 0)) { g.puff = .22; fxOf(g).push({ x: g.rx + CW / 2 + rnd(-4, 4), y: TOP + g.ry + CH / 2 + 20, vx: rnd(-10, 10), vy: rnd(20, 40), t: .7, life: .7, color: P.mut, size: rnd(4, 7), grav: 0 }); }
    for (const L of g.lanes) { const span = W + CW * 12; L.items = L.items.map(x => { let n = x + L.dir * L.v * dt; if (L.dir > 0 && n > W + CW * 2) n -= span; if (L.dir < 0 && n < -CW * (L.len + 2)) n += span; return n; }); }
    if (g.dead > 0) { g.dead -= dt; if (g.dead <= 0 && !g.over) g.reset(); return; }
    g.time -= dt; if (g.time <= 0) return die('The truck left without you.');
    const L = g.lanes.find(l => l.row === g.py), x0 = g.fx + 10, x1 = g.fx + CW - 10;
    if (L && L.belt) {
      const on = L.items.some(x => x1 > x && x0 < x + L.len * CW);
      if (!on) return die(pick(BELT_QUIPS));
      g.fx += L.dir * L.v * dt; if (g.fx < -CW / 2 || g.fx > W - CW / 2) return die('Rode the conveyor right out of the building.');
    } else if (L) { if (L.items.some(x => x1 > x + 6 && x0 < x + L.len * CW - 6)) return die(pick(FORK_QUIPS)); }
    if (g.py === 0) {
      const col = Math.round(g.fx / CW);
      if (!DESKS.includes(col) || g.filled.includes(col)) return die(DESKS.includes(col) ? "That truck's already full." : "That's a wall, not a dock door.");
      g.filled.push(col); g.score += 50 + Math.ceil(g.time) * 2; for (const c of [P.or, P.gn, P.sk, P.li]) burst(g, col * CW + CW / 2, TOP + CH / 2, c, 10, 260, 1.1, 5, 300); say(g, pick(['Delivered. The truck driver nods.', 'Pallet on the truck.', 'Shipping thanks you.', 'Not a scratch on it. Mostly.']));
      if (g.filled.length === DESKS.length) { g.level++; g.score += 200; g.filled = []; g.build(); say(g, 'Level ' + g.level + ': rush hour on the shop floor.', 2.6); }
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
    for (const L of g.lanes) for (const x of L.items) L.belt ? pallet(x, y(L.row), L.len) : vehicle(L.kind, x, y(L.row), L.len, L.dir, t);
    drawFx(g);
    if (!(g.dead > 0)) lift(g.rx + CW / 2, TOP + g.ry + CH / 2, t);
    hud(g);
    cx.fillStyle = P.ln; cx.fillRect(W - 230, 10, 120, 14); cx.fillStyle = g.time > 10 ? P.or : P.rd; cx.fillRect(W - 230, 10, 120 * Math.max(0, g.time) / 30, 14); text('SHIFT', W - 236, 17, 12, P.mut, 'right');
    vignette(); drawMsg(g);
  };
  function lift(x, y, t) {
    const s2 = 1 + Math.sin((.14 - g.hop) / .14 * Math.PI) * (g.hop > 0 ? .12 : 0);
    cx.save(); cx.translate(x, y); cx.scale(s2, s2);
    cx.fillStyle = 'rgba(0,0,0,.35)'; cx.beginPath(); cx.ellipse(2, 8, 22, 18, 0, 0, 7); cx.fill();               // shadow
    cx.fillStyle = '#9aa0aa'; cx.fillRect(-10, -27, 4, 18); cx.fillRect(6, -27, 4, 18);                       // forks
    box(0, -22);
    cx.fillStyle = '#e6b800'; cx.fillRect(-14, -10, 28, 31); cx.fillStyle = '#ffd23f'; cx.fillRect(-14, -10, 28, 6);   // body, lit on top
    cx.fillStyle = '#3a3a3a'; cx.fillRect(-10, 8, 20, 12);                                                      // counterweight
    cx.fillStyle = P.bg; cx.fillRect(-9, -4, 18, 11); cx.strokeStyle = '#ffd23f'; cx.lineWidth = 2; cx.strokeRect(-9, -4, 18, 11);   // cab and its roof guard
    cx.fillStyle = '#1e1e1e'; for (const [wx, wy] of [[-18, -7], [14, -7], [-18, 9], [14, 9]]) cx.fillRect(wx, wy, 4, 10);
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
  const g = { id: 'gusset', title: 'FLAPPY GUSSET', howto: 'Space, Up or click to flap between the I-beams', score: 0, ready: true,
    controls: [[['Space', '↑', 'click'], 'flap'], [['P'], 'pause'], [['Esc'], 'close']] };
  g.y = H / 2; g.vy = 0; g.beams = []; g.t = 1; g.flap = 0; g.ground = 0;
  g.onStart = () => { g.vy = -430; g.flap = .18; };
  g.key = k => { if (g.ready || g.over) return; if (k === 'up' || k === 'action') { g.vy = -430; g.flap = .18; } };
  g.update = dt => {
    if (g.ready || g.over) return;
    const speed = 190 + g.score * 3; g.ground = (g.ground + speed * dt) % 40;
    g.t -= dt; if (g.t <= 0) { const gap = Math.max(130, 175 - g.score * 1.5); g.beams.push({ x: W + 40, gy: rnd(90, H - 90 - gap), gap, scored: false }); g.t = 1.55; }
    g.vy += 1450 * dt; g.y += g.vy * dt; g.flap = Math.max(0, g.flap - dt); g.far = (g.far || 0) + speed * dt;
    if (g.flap > .15) burst(g, 188, g.y + 6, P.or, 2, 90, .35, 3, 200);
    for (const b of g.beams) { b.x -= speed * dt; if (!b.scored && b.x + 70 < 200) { b.scored = true; g.score++; if (g.score % 10 === 0) say(g, pick(['QC passed.', 'Certified pigeon.', 'Ten for ten. Nice welds.']), 1.4); } }
    g.beams = g.beams.filter(b => b.x > -100);
    const hit = g.y > H - 40 - 14 || g.y < 40 || g.beams.some(b => 200 + 16 > b.x && 200 - 16 < b.x + 70 && (g.y - 14 < b.gy || g.y + 14 > b.gy + b.gap));
    if (hit) { say(g, pick(GUSSET_QUIPS), 3); g.shake = 10; burst(g, 200, g.y, P.mut, 22, 300, 1, 5, 700); burst(g, 200, g.y, P.or, 14, 260, .6, 3, 300); end(g, 'GUSSET CRASHED'); }
  };
  g.draw = () => {
    const sky = cx.createLinearGradient(0, 34, 0, H); sky.addColorStop(0, P.bg); sky.addColorStop(1, P.card); cx.fillStyle = sky; cx.fillRect(0, 34, W, H - 34);
    // far away: the shop's skyline of stacks and roofs; nearer: roof trusses. Each moves slower the further it is.
    const far = g.far || 0;
    cx.fillStyle = P.pn; for (let i = -1; i < 7; i++) { const x = i * 150 - (far * .15) % 150; cx.fillRect(x, H - 190, 110, 150); cx.fillRect(x + 20, H - 260, 18, 80); cx.fillRect(x + 70, H - 230, 14, 50); }
    cx.strokeStyle = P.ln; cx.lineWidth = 3; for (let i = -1; i < 10; i++) { const x = i * 100 - (far * .4) % 100; cx.beginPath(); cx.moveTo(x, 34); cx.lineTo(x + 50, 74); cx.lineTo(x + 100, 34); cx.moveTo(x + 50, 34); cx.lineTo(x + 50, 74); cx.stroke(); }
    for (const b of g.beams) { beam(b.x, 34, b.gy - 34, true); beam(b.x, b.gy + b.gap, H - 40 - b.gy - b.gap, false); }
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
    vignette(); hud(g); drawMsg(g);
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
  const g = { id: 'inbox', title: 'INBOX ASTEROIDS', howto: 'Left/Right to turn, Up to thrust, Space to reply (fire)', score: 0, lives: 3, wave: 0, ready: true,
    controls: [[['←', '→'], 'turn'], [['↑'], 'thrust'], [['Space'], 'reply (fire)'], [['P'], 'pause'], [['Esc'], 'close']] };
  const ship = () => ({ x: W / 2, y: H / 2 + 20, vx: 0, vy: 0, a: -Math.PI / 2, safe: 2 });
  g.s = ship(); g.shots = []; g.rocks = []; g.cool = 0; g.boom = [];
  g.stars = Array.from({ length: 90 }, () => ({ x: rnd(0, W), y: rnd(34, H), z: rnd(.2, 1) }));
  const rock = (x, y, size, label) => { const sp = rnd(40, 90) * (4 - size) * .6 + 20 * g.wave; const a = rnd(0, Math.PI * 2);
    return { x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, size, rot: rnd(-.3, .3), spin: rnd(-.8, .8), r: [0, 16, 30, 52][size], label: label || pick([0, MAIL_SMALL, MAIL_MID, MAIL_BIG][size]) }; };
  g.next = () => { g.wave++; for (let i = 0; i < 3 + g.wave; i++) { const edge = Math.random() < .5; g.rocks.push(rock(edge ? rnd(0, W) : pick([0, W]), edge ? pick([40, H]) : rnd(40, H), 3)); } };
  g.next();
  g.key = (k, down) => { if (k === 'action' && down && !g.ready && !g.over && g.cool <= 0 && g.shots.length < 6 && g.s) { const s = g.s; g.shots.push({ x: s.x + Math.cos(s.a) * 18, y: s.y + Math.sin(s.a) * 18, vx: s.vx + Math.cos(s.a) * 540, vy: s.vy + Math.sin(s.a) * 540, life: .9 }); g.cool = .17; } };
  const wrap = o => { o.x = (o.x + W) % W; o.y = 34 + ((o.y - 34 + (H - 34)) % (H - 34)); };
  g.update = dt => {
    if (g.ready || g.over) return;
    g.cool -= dt; const s = g.s;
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
    for (const r of g.rocks) for (const o of g.shots) if (o.life > 0 && !r.dead && Math.hypot(o.x - r.x, o.y - r.y) < r.r) {
      o.life = 0; r.dead = true; g.score += [0, 100, 50, 20][r.size]; g.boom.push({ x: r.x, y: r.y, t: .4, r: r.r }); burst(g, r.x, r.y, P.ink, 6 + r.size * 4, 220, .7, 5, 0); burst(g, r.x, r.y, r.label === 'URGENT!!!' || r.label === 'Reply-all' ? P.rd : P.sk, 8, 260, .5, 3); g.shake = Math.max(g.shake || 0, r.size * 1.5);
      if (r.size > 1) for (let i = 0; i < (r.label === 'Reply-all' ? 3 : 2); i++) born.push(rock(r.x, r.y, r.size - 1));
      if (r.label === 'Reply-all') say(g, 'Reply-all multiplies. Of course it does.', 1.8);
    }
    g.rocks = g.rocks.filter(r => !r.dead).concat(born); g.shots = g.shots.filter(o => o.life > 0);
    if (s && s.safe <= 0 && g.rocks.some(r => Math.hypot(r.x - s.x, r.y - s.y) < r.r + 10)) {
      g.boom.push({ x: s.x, y: s.y, t: .8, r: 40 }); burst(g, s.x, s.y, P.or, 30, 320, 1, 4); burst(g, s.x, s.y, P.ink, 16, 200, 1.2, 3); g.shake = 12; g.s = null; g.respawn = 1.6; g.lives--; say(g, pick(SHIP_QUIPS));
      if (g.lives <= 0) end(g, 'BURIED IN EMAIL');
    }
    if (!g.rocks.length) { g.score += 500; say(g, 'Inbox zero! (For now.)', 2.4); g.next(); }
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
    drawFx(g);
    const s = g.s;
    if (s && !(s.safe > 0 && Math.floor(s.safe * 10) % 2)) {
      cx.save(); cx.translate(s.x, s.y); cx.rotate(s.a);
      if (s.safe > 0) { cx.strokeStyle = P.sk; cx.globalAlpha = .4; cx.lineWidth = 2; cx.beginPath(); cx.arc(0, 0, 24, 0, 7); cx.stroke(); cx.globalAlpha = 1; }
      cx.fillStyle = P.pn; cx.strokeStyle = P.ink; cx.lineWidth = 2.5;
      cx.beginPath(); cx.moveTo(18, 0); cx.lineTo(-12, -11); cx.lineTo(-6, 0); cx.lineTo(-12, 11); cx.closePath(); cx.fill(); cx.stroke();
      cx.fillStyle = P.sk; cx.beginPath(); cx.arc(4, 0, 3, 0, 7); cx.fill();
      if (keys.up) { cx.fillStyle = P.or; cx.shadowColor = P.or; cx.shadowBlur = 14; cx.beginPath(); cx.moveTo(-8, -5); cx.lineTo(-20 - Math.random() * 10, 0); cx.lineTo(-8, 5); cx.fill(); cx.shadowBlur = 0; }
      cx.restore();
    }
    vignette(); hud(g); text('WAVE ' + g.wave, W / 2 + 120, 18, 14, P.mut); drawMsg(g);
  };
  return g;
}


// ===================================================== Backlog Breaker
const TICKETS = ['Fix the printer', 'TPS report', 'Update QuickBooks', 'Reply to Bob', 'Clean the break room', 'Order steel', 'Safety meeting', 'Expense report', 'Password reset', 'Label the bins', 'Sweep bay 3', 'Inventory count', 'Call the vendor', 'New hire forms', 'Calibrate the scale', 'Find the tape measure'];
function breaker() {
  const g = { id: 'backlog', title: 'BACKLOG BREAKER', howto: 'Left/Right or the mouse to move, Space to launch', score: 0, lives: 3, level: 1, ready: true,
    controls: [[['←', '→', 'mouse'], 'move'], [['Space'], 'launch'], [['P'], 'pause'], [['Esc'], 'close']] };
  const COLS = 8, BW = (W - 40) / COLS, BH = 30;
  g.pw = 120; g.px = W / 2; g.balls = []; g.drops = []; g.wide = 0; g.squash = 0;
  g.wall = () => { g.bricks = []; const rows = Math.min(7, 3 + g.level); for (let r = 0; r < rows; r++) for (let c = 0; c < COLS; c++) g.bricks.push({ x: 20 + c * BW, y: 70 + r * (BH + 6), hp: r < g.level - 1 ? 2 : 1, label: pick(TICKETS) }); };
  g.serve = () => { g.balls = [{ x: g.px, y: H - 60, vx: 0, vy: 0, stuck: true }]; };
  g.wall(); g.serve();
  g.key = k => { if (k === 'action' && !g.ready && !g.over) for (const b of g.balls) if (b.stuck) { b.stuck = false; b.vx = rnd(-160, 160); b.vy = -(340 + g.level * 25); } };
  g.pointer = x => { g.px = x; };
  g.update = dt => {
    if (g.ready || g.over) return;
    const pw = g.wide > 0 ? 190 : 120; g.wide -= dt;
    if (keys.left) g.px -= 620 * dt; if (keys.right) g.px += 620 * dt; g.px = Math.max(pw / 2, Math.min(W - pw / 2, g.px)); g.pw = pw;
    for (const b of g.balls) {
      if (b.stuck) { b.x = g.px; b.y = H - 60; continue; }
      for (let i = 0; i < 3; i++) {
        b.x += b.vx * dt / 3; b.y += b.vy * dt / 3;
        if (b.x < 8 || b.x > W - 8) { b.vx = -b.vx; b.x = Math.max(8, Math.min(W - 8, b.x)); }
        if (b.y < 42) { b.vy = Math.abs(b.vy); }
        if (b.vy > 0 && b.y > H - 58 && b.y < H - 40 && Math.abs(b.x - g.px) < g.pw / 2 + 8) { g.squash = .15; burst(g, b.x, H - 52, P.or, 5, 140, .3, 3); const t = (b.x - g.px) / (g.pw / 2), sp = Math.min(720, Math.hypot(b.vx, b.vy) * 1.015); b.vx = sp * Math.sin(t * 1.05); b.vy = -sp * Math.cos(t * 1.05); }
        for (const k of g.bricks) if (!k.gone && b.x > k.x - 7 && b.x < k.x + BW - 4 + 7 && b.y > k.y - 7 && b.y < k.y + BH + 7) {
          const ox = Math.min(b.x - (k.x - 7), k.x + BW + 3 - b.x), oy = Math.min(b.y - (k.y - 7), k.y + BH + 7 - b.y);
          if (ox < oy) b.vx = -b.vx; else b.vy = -b.vy;
          k.hitT = .15; if (--k.hp <= 0) { k.gone = true; g.score += 25; burst(g, k.x + BW / 2, k.y + BH / 2, P.sk, 14, 240, .7, 4, 600); burst(g, k.x + BW / 2, k.y + BH / 2, P.ink, 6, 160, .5, 6, 600); if (Math.random() < .14) g.drops.push({ x: k.x + BW / 2, y: k.y, kind: pick(['overtime', 'hands', 'hands', 'meeting']) }); }
          break;
        }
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
        d.got = true;
        if (d.kind === 'overtime') { const b0 = g.balls.find(b => !b.stuck) || g.balls[0]; if (b0) for (const s2 of [-1, 1]) g.balls.push({ x: b0.x, y: b0.y, vx: s2 * 220, vy: -340, stuck: false }); say(g, 'Overtime approved. More balls.', 1.6); }
        else if (d.kind === 'hands') { g.wide = 12; say(g, 'Extra hands on deck.', 1.4); }
        else { for (const b of g.balls) { b.vx *= .7; b.vy *= .7; } say(g, 'A meeting. Everything slows down.', 1.6); }
      }
    }
    g.drops = g.drops.filter(d => !d.got && d.y < H);
    if (!g.balls.length) { g.lives--; g.shake = 10; say(g, pick(['Dropped the ball. Literally.', "That one's going in the backlog.", 'Missed it. Like the deadline.'])); if (g.lives <= 0) end(g, 'THE BACKLOG WON'); else g.serve(); }
    if (g.bricks.every(k => k.gone)) { g.level++; g.score += 300; say(g, 'Backlog cleared. Just kidding, here is more.', 2.6); g.wall(); g.serve(); }
  };
  g.draw = () => {
    const bg = cx.createLinearGradient(0, 34, 0, H); bg.addColorStop(0, P.card); bg.addColorStop(1, P.bg); cx.fillStyle = bg; cx.fillRect(0, 34, W, H - 34);
    cx.strokeStyle = P.ln; cx.lineWidth = 1; cx.globalAlpha = .5; for (let x = 0; x < W; x += 40) { cx.beginPath(); cx.moveTo(x, 34); cx.lineTo(x, H); cx.stroke(); } for (let y = 34; y < H; y += 40) { cx.beginPath(); cx.moveTo(0, y); cx.lineTo(W, y); cx.stroke(); } cx.globalAlpha = 1;
    for (const k of g.bricks) if (!k.gone) {
      const x = k.x + 2, w = BW - 6, tough = k.hp > 1, jig = k.hitT ? Math.sin(k.hitT * 80) * 2 : 0;
      cx.fillStyle = 'rgba(0,0,0,.35)'; cx.fillRect(x + 4, k.y + 5, w, BH);
      // a sticky note: a lighter top strip, a folded corner, a pin
      cx.fillStyle = tough ? P.rd : P.pn; cx.fillRect(x + jig, k.y, w, BH);
      cx.fillStyle = 'rgba(255,255,255,.14)'; cx.fillRect(x + jig, k.y, w, 6);
      cx.fillStyle = tough ? P.bg : P.sk; cx.globalAlpha = .4; cx.beginPath(); cx.moveTo(x + w + jig, k.y + BH - 10); cx.lineTo(x + w + jig, k.y + BH); cx.lineTo(x + w - 10 + jig, k.y + BH); cx.fill(); cx.globalAlpha = 1;
      cx.strokeStyle = tough ? P.rd : P.sk; cx.lineWidth = 2; cx.strokeRect(x + jig, k.y, w, BH);
      fit(k.label, k.x + BW / 2 + jig, k.y + BH / 2 + 2, BW - 14, 13, tough ? P.bg : P.ink);
    }
    for (const d of g.drops) { const c = d.kind === 'meeting' ? P.mut : P.gn, bob = Math.sin(now() * 8 + d.x) * 2; cx.shadowColor = c; cx.shadowBlur = 10; cx.fillStyle = c; cx.fillRect(d.x - 34, d.y - 10 + bob, 68, 20); cx.shadowBlur = 0; text(d.kind === 'overtime' ? 'OVERTIME' : d.kind === 'hands' ? 'HANDS' : 'MEETING', d.x, d.y + bob, 11, P.bg); }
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
    vignette(); hud(g); text('LEVEL ' + g.level, W / 2 + 120, 18, 14, P.mut); drawMsg(g);
  };
  return g;
}

// ===================================================== Night Shift Pinball
function pinball() {
  const g = { id: 'pinball', title: 'NIGHT SHIFT PINBALL', howto: 'Left/Right (or Z and /) for the flippers, hold Space to pull the plunger', score: 0, lives: 3, ready: true,
    controls: [[['←', 'Z'], 'left flipper'], [['→', '/'], 'right flipper'], [['Space'], 'hold, let go to launch'], [['P'], 'pause'], [['Esc'], 'close']] };
  const R = 10, GR = 900;
  // the table: walls as line segments; a launch lane on the right
  const segs = [[40, 560, 40, 120], [40, 120, 120, 50], [120, 50, 640, 50], [640, 50, 720, 120], [720, 120, 720, 580], [680, 580, 680, 180], [680, 180, 640, 140],
    [40, 470, 200, 540], [640, 470, 480, 540], [110, 380, 110, 440], [110, 440, 190, 480], [570, 380, 570, 440], [570, 440, 490, 480]];
  const bumpers = [{ x: 260, y: 200, r: 30, label: 'LASER', pts: 100 }, { x: 420, y: 200, r: 30, label: 'WELDER', pts: 100 }, { x: 340, y: 300, r: 30, label: 'PRESS BRAKE', pts: 150 }, { x: 180, y: 290, r: 22, label: 'SAW', pts: 50 }, { x: 500, y: 290, r: 22, label: 'DRILL', pts: 50 }];
  const fl = [{ x: 200, y: 540, len: 110, side: 1, a: .5, rest: .5, up: -.45, w: 0 }, { x: 480, y: 540, len: 110, side: -1, a: .5, rest: .5, up: -.45, w: 0 }];
  g.serve = () => { g.ball = { x: 700, y: 560, vx: 0, vy: 0, inLane: true }; g.pull = 0; g.save = 0; };
  g.serve(); g.flash = [];
  g.key = () => {};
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
    for (const f of fl) { const want = (f.side > 0 ? keys.left : keys.right) ? f.up : f.rest, prev = f.a; f.a += Math.sign(want - f.a) * Math.min(Math.abs(want - f.a), 14 * dt); f.w = (f.a - prev) / dt; }
    const b = g.ball;
    if (b.inLane) { if (keys.action) g.pull = Math.min(1, g.pull + dt * 1.2); else if (g.pull > 0) { b.vy = -(600 + g.pull * 700); b.inLane = false; g.pull = 0; if (!g.saveUsed) g.save = 4; } b.y = 560 + g.pull * 20; return; }
    for (let i = 0; i < 6; i++) {
      const h = dt / 6; b.vy += GR * h; b.x += b.vx * h; b.y += b.vy * h;
      for (const s2 of segs) hitSeg(b, s2[0], s2[1], s2[2], s2[3], .5);
      for (const u of bumpers) { const dx = b.x - u.x, dy = b.y - u.y, d = Math.hypot(dx, dy); if (d < u.r + R) { const nx = dx / d, ny = dy / d; b.x = u.x + nx * (u.r + R); b.y = u.y + ny * (u.r + R); const sp = Math.max(520, Math.hypot(b.vx, b.vy)); b.vx = nx * sp; b.vy = ny * sp; g.score += u.pts; g.flash.push({ u, t: .25 }); burst(g, b.x, b.y, P.or, 8, 260, .4, 3); g.shake = Math.max(g.shake || 0, 3); if (Math.random() < .08) say(g, pick(['The ' + u.label.toLowerCase() + ' says hi.', 'Ding. Overtime pay.', 'Nice hit. Do it again.']), 1.2); } }
      for (const f of fl) {
        const ex = f.x + Math.cos(f.a) * f.len * f.side, ey = f.y + Math.sin(f.a) * f.len;
        const dist = Math.hypot(b.x - f.x, b.y - f.y), sp = f.w * dist * f.side;   // the flipper's speed where it meets the ball
        hitSeg(b, f.x, f.y, ex, ey, .35, Math.abs(f.w) > 1 ? { n: Math.abs(sp) * .9, tx: 0, ty: 0 } : null);
      }
      const v = Math.hypot(b.vx, b.vy); if (v > 1400) { b.vx *= 1400 / v; b.vy *= 1400 / v; }
    }
    for (const x of g.flash) x.t -= dt; g.flash = g.flash.filter(x => x.t > 0);
    g.trail = g.trail || []; g.trail.push([b.x, b.y]); if (g.trail.length > 10) g.trail.shift();
    g.save = Math.max(0, g.save - dt);
    if (b.vy > 0 && b.x > 680 && b.y > 540) { b.inLane = true; b.vx = b.vy = 0; b.x = 700; return; }   // back in the lane: onto the plunger, no ball lost
    if (b.y > H + 20 && g.save > 0) { g.saveUsed = true; say(g, 'Ball saved. Lucky.', 1.6); const keep = g.score; g.serve(); g.score = keep; return; }
    if (b.y > H + 20 || (b.x > 680 && b.y > 590)) { g.lives--; g.shake = 10; g.trail = []; say(g, pick(['Drain. The forklift will get it.', 'Lost it in the scrap bin.', 'That ball clocked out early.', 'TILT? We do not do that here.']), 2.2); if (g.lives <= 0) end(g, 'LAST CALL'); else { g.serve(); g.saveUsed = false; } }
  };
  g.draw = () => {
    const t = now();
    cx.fillStyle = P.bg; cx.fillRect(0, 34, W, H - 34);
    // the playfield: a lit wooden-ish board inside the walls, with lane arrows that chase
    const pf = cx.createRadialGradient(380, 260, 40, 380, 300, 420); pf.addColorStop(0, P.pn); pf.addColorStop(1, P.card);
    cx.fillStyle = pf; cx.beginPath(); cx.moveTo(40, 560); cx.lineTo(40, 120); cx.lineTo(120, 50); cx.lineTo(640, 50); cx.lineTo(720, 120); cx.lineTo(720, 580); cx.lineTo(40, 580); cx.fill();
    for (let k = 0; k < 4; k++) { const on = Math.floor(t * 6) % 4 === k; cx.fillStyle = on ? P.or : P.ln; cx.beginPath(); cx.moveTo(340 - 12, 470 - k * 26); cx.lineTo(340, 458 - k * 26); cx.lineTo(352, 470 - k * 26); cx.fill(); }
    text('NIGHT SHIFT', 340, 110, 26, P.li, 'center', 800);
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
      cx.strokeStyle = 'rgba(0,0,0,.4)'; cx.lineWidth = 14; cx.beginPath(); cx.moveTo(f.x + 3, f.y + 5); cx.lineTo(ex + 3, ey + 5); cx.stroke();
      cx.strokeStyle = P.gn; cx.lineWidth = 14; cx.beginPath(); cx.moveTo(f.x, f.y); cx.lineTo(ex, ey); cx.stroke();
      cx.strokeStyle = 'rgba(255,255,255,.35)'; cx.lineWidth = 4; cx.beginPath(); cx.moveTo(f.x, f.y - 3); cx.lineTo(ex, ey - 3); cx.stroke();
      cx.fillStyle = P.ink; cx.beginPath(); cx.arc(f.x, f.y, 5, 0, 7); cx.fill();
    }
    // the plunger: a spring that compresses
    cx.strokeStyle = P.mut; cx.lineWidth = 2; cx.beginPath(); const top = 584 + g.pull * 20; for (let k = 0; k <= 8; k++) cx.lineTo(k % 2 ? 690 : 710, top + 4 + k * (596 - top - 4) / 8); cx.stroke();
    cx.fillStyle = P.mut; cx.fillRect(686, 572 + g.pull * 20, 28, 12); text('LAUNCH', 700, 160, 10, P.mut);
    drawFx(g);
    if (g.trail) g.trail.forEach(([x, y], i) => { cx.globalAlpha = i / g.trail.length * .3; cx.fillStyle = P.sk; cx.beginPath(); cx.arc(x, y, R * i / g.trail.length, 0, 7); cx.fill(); }); cx.globalAlpha = 1;
    const b = g.ball, chrome = cx.createRadialGradient(b.x - 3, b.y - 4, 1, b.x, b.y, R + 1); chrome.addColorStop(0, '#ffffff'); chrome.addColorStop(.5, P.ink); chrome.addColorStop(1, P.mut);
    cx.fillStyle = 'rgba(0,0,0,.35)'; cx.beginPath(); cx.arc(b.x + 3, b.y + 5, R, 0, 7); cx.fill();
    cx.fillStyle = chrome; cx.beginPath(); cx.arc(b.x, b.y, R, 0, 7); cx.fill();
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
  let x = 0, top = 12, lastGap = true; const items = [];
  for (; x < 10; x++) ground(x, top);
  while (x < cols - 16) {
    const kind = r();
    if (kind < .18 && !lastGap) { x += ri(2, 3); lastGap = true; continue; }                       // a gap
    const afterGap = lastGap; lastGap = false;
    if (kind < .32) { let nt = Math.max(9, Math.min(12, top + ri(-2, 2))); if (afterGap) nt = Math.max(nt, top); /* never land a jump on higher ground */ top = nt; for (let i = ri(3, 6); i > 0; i--) ground(x++, top); continue; }   // a step
    const len = ri(5, 9), start = x;
    for (let i = 0; i < len; i++) ground(x++, top);
    if (kind < .5) {                                                                                  // a platform with bolts, maybe a crate
      const py = top - ri(3, 4), px = start + 1, pl = Math.min(len - 2, ri(3, 5));
      for (let i = 0; i < pl; i++) { g[py][px + i] = '='; if (py - 1 >= 0) g[py - 1][px + i] = 'o'; }
      if (r() < .6) g[py][px + ri(0, pl - 1)] = '?';
    } else if (kind < .7) { items.push({ t: r() < .65 ? 'vac' : 'screw', x: (start + len - 2) * T, y: (top - 1) * T }); for (let i = start + 1; i < start + 4; i++) g[top - 3][i] = 'o'; }
    else if (kind < .82) { const sx = start + ri(2, Math.max(2, len - 3)); g[top - 1][sx] = '^'; if (r() < .5 && sx + 1 < start + len - 1) g[top - 1][sx + 1] = '^'; }
    else { for (let i = 0; i < 3; i++) g[top - 4][start + 2 + i] = i === 1 ? '?' : '='; }
  }
  for (; x < cols; x++) ground(x, top);
  const flag = cols - 6; g[top - 1][flag] = 'F';
  return { g, cols, items, flagX: flag * T, startY: (12 - 1) * T };
}
const SAM_HURT = ['Wear your steel toes.', "That's going in the incident log.", 'Sam needs a minute.', 'OSHA has entered the chat.', 'Walk it off, Sam.'];
function sam() {
  const g = { id: 'sam', title: 'STEEL TOE SAM', howto: 'Run to the punch clock before quitting time. Stomp the shop vacs.', score: 0, lives: 3, level: 1, ready: true, bolts: 0,
    controls: [[['←', '→'], 'run'], [['↑', 'Space'], 'jump (hold for higher)'], [['P'], 'pause'], [['Esc'], 'close']] };
  const solid = c => c === '#' || c === '=' || c === '?' || c === 'x';
  g.load = () => { const L = makeLevel(g.level); g.L = L; g.mobs = L.items.map(m => ({ ...m, vx: m.t === 'vac' ? -60 : -130, w: 34, h: m.t === 'vac' ? 30 : 26, alive: true })); g.pops = []; g.time = 150; g.spawn(); };
  g.spawn = () => { g.sq = 0; g.p = { x: 2 * T, y: g.L.startY - 40, vx: 0, vy: 0, w: 24, h: 36, ground: false, coyote: 0, buf: 0, face: 1, hat: g.p ? g.p.hat : false, hurt: 0, run: 0 }; g.cam = 0; g.dead = 0; };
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
    if (p.hat && !fatal) { p.hat = false; p.hurt = 1.5; say(g, 'Lost the hard hat. Still got the steel toes.', 1.6); return; }
    g.lives--; g.dead = 1.4; g.shake = 10; burst(g, p.x + p.w / 2, p.y + p.h / 2, P.or, 20, 280, .9, 4, 600); say(g, why || pick(SAM_HURT), 2); if (g.lives <= 0) end(g, 'SENT HOME EARLY');
  };
  g.key = (k, down) => { if (k === 'up' || k === 'action') g.p.buf = .12; };
  g.update = dt => {
    if (g.ready || g.over) return;
    if (g.dead > 0) { g.dead -= dt; if (g.dead <= 0 && !g.over) g.spawn(); return; }
    const p = g.p, run = keys.left ? -1 : keys.right ? 1 : 0, max = p.coffee > 0 ? 420 : 300, jumpHeld = keys.up || keys.action;
    g.time -= dt; if (g.time <= 0) { g.time = 150; hurt('Quitting time. Sam missed the punch clock.', true); }
    p.coffee = Math.max(0, (p.coffee || 0) - dt); p.hurt = Math.max(0, p.hurt - dt);
    const acc = p.ground ? 2600 : 1600;
    if (run) { p.vx += run * acc * dt; p.face = run; } else { const f = (p.ground ? 2600 : 600) * dt; p.vx = Math.abs(p.vx) <= f ? 0 : p.vx - Math.sign(p.vx) * f; }
    p.vx = Math.max(-max, Math.min(max, p.vx));
    p.coyote = p.ground ? .09 : p.coyote - dt; p.buf -= dt;
    if (p.buf > 0 && p.coyote > 0) { p.vy = -760; p.buf = 0; p.coyote = 0; p.ground = false; g.sq = -.16; burst(g, p.x + p.w / 2, p.y + p.h, P.mut, 6, 100, .3, 3, 0); }
    p.vy += (p.vy < 0 && jumpHeld ? 1350 : 2300) * dt; p.vy = Math.min(p.vy, 900);
    p.x += p.vx * dt; hit(p, 'x'); if (p.x < 0) { p.x = 0; p.vx = 0; }
    const wasUp = !p.ground, fall = p.vy;
    p.y += p.vy * dt; const h2 = hit(p, 'y'); p.ground = h2 === 'down';
    if (p.ground && wasUp && fall > 300) { g.sq = .16; burst(g, p.x + p.w / 2, p.y + p.h, P.mut, 8, 120, .4, 4, 0); }
    g.sq = Math.max(0, g.sq - dt);
    if (p.ground && Math.abs(p.vx) > 250 && Math.random() < dt * 14) fxOf(g).push({ x: p.x + p.w / 2 - p.face * 8, y: p.y + p.h - 2, vx: -p.face * rnd(20, 60), vy: rnd(-40, -10), t: .4, life: .4, color: P.mut, size: rnd(3, 5), grav: 0 });
    if (h2 && h2.up && tile(h2.tx, h2.ty) === '?') {                      // a crate hit from below: a bolt, a hard hat or a coffee
      g.L.g[h2.ty][h2.tx] = 'x'; g.bump = { tx: h2.tx, ty: h2.ty, t: .15 }; burst(g, h2.tx * T + T / 2, h2.ty * T + T, P.or, 8, 160, .4, 3, 600); const roll = Math.random();
      g.pops.push({ x: h2.tx * T + 8, y: h2.ty * T - 30, vy: -260, kind: roll < .2 && !p.hat ? 'hat' : roll < .35 ? 'coffee' : 'bolt', t: 0 });
    }
    p.run += Math.abs(p.vx) * dt;
    // bolts, spikes and the punch clock, from the tiles Sam overlaps
    for (let ty = Math.floor(p.y / T); ty <= Math.floor((p.y + p.h - 1) / T); ty++) for (let tx = Math.floor(p.x / T); tx <= Math.floor((p.x + p.w - 1) / T); tx++) {
      const c = tile(tx, ty);
      if (c === 'o') { g.L.g[ty][tx] = '.'; g.score += 10; burst(g, tx * T + 20, ty * T + 20, P.or, 6, 140, .35, 3); if (++g.bolts % 100 === 0) { g.lives++; say(g, '100 bolts. Extra life. Do not ask how.', 1.6); } }
      if (c === '^' && p.y + p.h > ty * T + 18) hurt(pick(['Sharp scrap. Should have been in the bin.', 'Deburr your scrap, people.']));
    }
    if (p.x + p.w > g.L.flagX && !g.dead) { g.score += 1000 + Math.ceil(g.time) * 5; g.level++; say(g, pick(['Clocked out. See you tomorrow.', 'Punched out on time. A miracle.', 'Overtime avoided.']), 2.4); g.load(); return; }
    if (p.y > ROWS_S * T + 60) return hurt('Fell in the pit. The pit was not on the drawing.', true);
    for (const o of g.pops) {
      o.t += dt; if (o.kind === 'bolt') { o.vy += 900 * dt; o.y += o.vy * dt; if (o.t > .5) { o.gone = true; g.score += 10; g.bolts++; } continue; }
      o.vy = Math.min(o.vy + 900 * dt, 400); o.y += o.vy * dt; const tb = Math.floor((o.y + 24) / T), tx2 = Math.floor((o.x + 12) / T); if (solid(tile(tx2, tb))) { o.y = tb * T - 24; o.vy = 0; }
      if (Math.abs(o.x + 12 - (p.x + p.w / 2)) < 24 && Math.abs(o.y + 12 - (p.y + p.h / 2)) < 30) { o.gone = true; if (o.kind === 'hat') { p.hat = true; say(g, 'Hard hat on. One free mistake.', 1.6); } else { p.coffee = 8; say(g, 'Coffee! Sam is unstoppable. For 8 seconds.', 1.6); } }
    }
    g.pops = g.pops.filter(o => !o.gone);
    for (const m of g.mobs) {
      if (!m.alive) continue;
      if (Math.abs(m.x - p.x) > W * 1.2) continue;                     // asleep until Sam is near
      m.vy = (m.vy || 0) + 2000 * dt; const pv = m.vx; m.x += m.vx * dt; if (hit(m, 'x')) m.vx = -pv;
      m.y += m.vy * dt; const mh = hit(m, 'y');
      if (m.t === 'vac' && mh === 'down') { const ahead = Math.floor((m.vx > 0 ? m.x + m.w + 2 : m.x - 2) / T), below = Math.floor((m.y + m.h + 2) / T); if (!solid(tile(ahead, below))) m.vx = -m.vx; }
      if (m.y > ROWS_S * T + 100) m.alive = false;
      if (p.x < m.x + m.w && p.x + p.w > m.x && p.y < m.y + m.h && p.y + p.h > m.y) {
        if (p.vy > 60 && p.y + p.h - m.y < 22) { m.alive = false; burst(g, m.x + m.w / 2, m.y + m.h / 2, m.t === 'vac' ? P.rd : P.mut, 16, 240, .6, 5, 700); g.shake = 4; p.vy = jumpHeld ? -720 : -460; g.score += 100; if (Math.random() < .3) say(g, pick(['Shop vac: emptied.', 'Screw: tightened.', 'Stomped. Very professional.']), 1.2); }
        else hurt(m.t === 'vac' ? 'Sucked up by the shop vac.' : 'Tripped on a loose screw.');
      }
    }
    const want = Math.max(0, Math.min(g.L.cols * T - W, p.x - W * .4 + p.face * 40)); g.cam += (want - g.cam) * Math.min(1, dt * 6);
    if (g.bump) { g.bump.t -= dt; if (g.bump.t <= 0) g.bump = null; }
  };
  g.draw = () => {
    const cam = g.cam, t = now();
    const sky = cx.createLinearGradient(0, 34, 0, H); sky.addColorStop(0, P.bg); sky.addColorStop(1, P.card); cx.fillStyle = sky; cx.fillRect(0, 34, W, H - 34);
    cx.save(); cx.beginPath(); cx.rect(0, 34, W, H - 34); cx.clip();
    // three depths: high windows with light coming through, far racking, near columns
    for (let i = -1; i < 6; i++) { const x = i * 220 - (cam * .1) % 220; const lw = cx.createLinearGradient(x, 60, x + 60, 300); lw.addColorStop(0, 'rgba(255,240,200,.12)'); lw.addColorStop(1, 'rgba(255,240,200,0)'); cx.fillStyle = lw; cx.beginPath(); cx.moveTo(x + 40, 60); cx.lineTo(x + 120, 60); cx.lineTo(x + 200, 420); cx.lineTo(x + 60, 420); cx.fill(); cx.fillStyle = P.ln; cx.fillRect(x + 40, 56, 80, 6); }
    for (let i = -1; i < 8; i++) { const sx = i * 160 - (cam * .3) % 160; cx.fillStyle = P.pn; cx.fillRect(sx, 150, 110, 300); cx.fillStyle = P.ln; for (let k = 0; k < 4; k++) cx.fillRect(sx, 170 + k * 70, 110, 6); cx.fillStyle = P.card; for (let k = 0; k < 4; k++) for (let b = 0; b < 3; b++) cx.fillRect(sx + 8 + b * 34, 146 + k * 70, 26, 22); }
    cx.fillStyle = P.ln; cx.globalAlpha = .6; for (let i = -1; i < 4; i++) { const x = i * 400 - (cam * .6) % 400; cx.fillRect(x, 34, 24, H - 34); cx.fillRect(x - 6, 34, 36, 12); } cx.globalAlpha = 1;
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
      else if (c === 'F') { cx.fillStyle = 'rgba(0,0,0,.3)'; cx.fillRect(X + 10, Y - 36, 28, 80); cx.fillStyle = P.li; cx.fillRect(X + 6, Y - 40, 28, 80); cx.fillStyle = P.bg; cx.beginPath(); cx.arc(X + 20, Y - 20, 10, 0, 7); cx.fill(); cx.strokeStyle = P.li; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(X + 20, Y - 20); cx.lineTo(X + 20 + Math.sin(t * 2) * 7, Y - 20 - Math.cos(t * 2) * 7); cx.moveTo(X + 20, Y - 20); cx.lineTo(X + 25, Y - 20); cx.stroke(); cx.globalAlpha = .6 + Math.sin(t * 4) * .4; text('PUNCH OUT', X + 20, Y - 52, 12, P.li, 'center', 800); cx.globalAlpha = 1; }
    }
    for (const o of g.pops) { const X = o.x - cam; if (o.kind === 'bolt') { cx.strokeStyle = P.or; cx.lineWidth = 3; cx.beginPath(); cx.arc(X + 12, o.y + 12, 8, 0, 7); cx.stroke(); } else if (o.kind === 'hat') { cx.fillStyle = '#ffd23f'; cx.shadowColor = '#ffd23f'; cx.shadowBlur = 10; cx.beginPath(); cx.arc(X + 12, o.y + 18, 12, Math.PI, 0); cx.fill(); cx.fillRect(X - 2, o.y + 17, 28, 4); cx.shadowBlur = 0; } else { cx.fillStyle = P.ink; cx.fillRect(X + 3, o.y + 4, 16, 20); cx.strokeStyle = P.ink; cx.lineWidth = 3; cx.beginPath(); cx.arc(X + 20, o.y + 14, 5, -1.5, 1.5); cx.stroke(); cx.strokeStyle = P.mut; cx.lineWidth = 2; for (const dx of [7, 13]) { cx.beginPath(); cx.moveTo(X + dx, o.y); cx.quadraticCurveTo(X + dx + 4, o.y - 5 + Math.sin(t * 6) * 2, X + dx, o.y - 10); cx.stroke(); } } }
    for (const m of g.mobs) {
      if (!m.alive) continue; const X = m.x - cam;
      cx.fillStyle = 'rgba(0,0,0,.3)'; cx.beginPath(); cx.ellipse(X + m.w / 2, m.y + m.h, m.w / 2, 4, 0, 0, 7); cx.fill();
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
    vignette(); hud(g); text('LEVEL ' + g.level + '  ·  BOLTS ' + g.bolts + '  ·  QUITTING TIME ' + Math.max(0, Math.ceil(g.time)), W / 2 + 150, 18, 13, P.mut);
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
  const fresh = () => ({ day: 1, cash: 2000, debt: 5500, bank: 0, health: 100, room: 100, at: 0, have: {}, paid: {}, log: [{ day: 1, t: 'You owe Vinnie the loan shark $5,500. He charges 10% a day. You have 30 days.' }], over: false });
  let st = fresh(), prices = {}, offer = null, chase = null;
  const news = t => st.log.unshift({ day: st.day, t });   // every line carries its day, so old news never reads as today's
  const used = () => Object.values(st.have).reduce((a, b) => a + b, 0);
  const roll = () => {
    prices = {}; const n = 5 + Math.floor(Math.random() * 3), pickd = GOODS.slice().sort(() => Math.random() - .5).slice(0, n);
    for (const [name, lo, hi] of pickd) prices[name] = Math.round(rnd(lo, hi));
    const r = Math.random(), names = Object.keys(prices);
    if (r < .12) { const k = pick(names); prices[k] = Math.round(prices[k] / 4); news(pick(['The cops just made a big ' + k + ' bust. Prices are rock bottom.', 'A shipment of ' + k + ' hit the street. Dirt cheap.'])); }
    else if (r < .24) { const k = pick(names); prices[k] = Math.round(prices[k] * 3.5); news(pick(['Everyone in ' + PLACES[st.at] + ' wants ' + k + '. Prices are crazy.', k + ' dried up. Buyers are paying anything.'])); }
    else if (r < .31) { const k = pick(GOODS)[0], q = 2 + Math.floor(Math.random() * 6); if (used() + q <= st.room) { st.have[k] = (st.have[k] || 0) + q; news('You found a lost backpack with ' + q + ' ' + k + ' in it. Finders keepers.'); } }
    else if (r < .37 && st.cash > 300) { const lost = Math.round(st.cash * rnd(.1, .3)); st.cash -= lost; news(pick(['You got mugged in an alley. Lost ' + money(lost) + '.', 'A guy sold you a "watch". Lost ' + money(lost) + '. It is not a watch.'])); }
    else if (r < .45) { offer = { kind: 'coat', price: 200 + Math.round(Math.random() * 200) }; }
    else if (r < .55 && used() > 0) { chase = { cops: 1 + Math.floor(Math.random() * Math.min(4, st.day / 5 + 1)) }; news('Officer Hardass' + (chase.cops > 1 ? ' and ' + (chase.cops - 1) + ' of his deputies are' : ' is') + ' chasing you!'); }
  };
  roll();
  const finish = why => {
    st.over = true; const worth = st.cash + st.bank - st.debt; g.score = Math.round(worth);
    news((why ? why + ' ' : '') + 'Final worth: ' + money(worth) + '. ' + (worth > 1e6 ? 'Kingpin. Retire to a beach.' : worth > 100000 ? 'Not bad at all. Vinnie is impressed.' : worth > 0 ? 'You got out with your shirt. Barely.' : 'Vinnie wants a word. In person.'));
    end(g, 'GAME OVER');
  };
  const travel = to => {
    if (st.over || chase || to === st.at) return;
    st.at = to; st.day++; st.debt = Math.round(st.debt * 1.1); st.bank = Math.round(st.bank * 1.05); offer = null;
    if (st.day > 30) return finish('Day 30.');
    roll(); if (st.debt > 50000 && Math.random() < .25) { st.health -= 20; news("Vinnie's guys found you. They want their money. You're bruised."); if (st.health <= 0) return finish('Vinnie collected.'); }
  };
  const trade = (name, q) => {
    const p = prices[name]; if (!p || st.over || chase) return;
    if (q > 0) { q = Math.min(q, Math.floor(st.cash / p), st.room - used()); if (q <= 0) return; st.cash -= q * p; st.have[name] = (st.have[name] || 0) + q; st.paid[name] = p; }
    else { q = Math.min(-q, st.have[name] || 0); if (q <= 0) return; st.cash += q * p; st.have[name] -= q; if (!st.have[name]) delete st.have[name]; }
  };
  const run = how => {
    if (!chase) return;
    if (how === 'bribe') { const cost = 500 * chase.cops; if (st.cash < cost) { news('Not enough cash to bribe them. Run!'); return; } st.cash -= cost; news('Officer Hardass pockets ' + money(cost) + ' and forgets your face.'); chase = null; return; }
    if (how === 'dump') { st.have = {}; news('You dumped everything in a dumpster. Officer Hardass loses interest.'); chase = null; return; }
    if (Math.random() < .55) { news(pick(['You lost them in the parking garage.', 'You hid in a dumpster. Gross, but it worked.', 'You outran them. Cardio pays.'])); chase = null; }
    else { st.health -= 15; chase.cops = Math.max(0, chase.cops - 1); news(pick(['They caught up. A bruise or two. Still running.', 'Tripped over a curb. Ouch.'])); if (st.health <= 0) return finish('Officer Hardass got you.'); if (!chase.cops) { news('The last one gave up. Doughnut break.'); chase = null; } }
  };
  g.render = el => {
    const here = PLACES[st.at], home = st.at === 0, sp = st.room - used();
    const bar = (v, max, c) => '<i class="drbar"><i style="width:' + Math.max(0, Math.min(100, v / max * 100)) + '%;background:var(' + c + ')"></i></i>';
    let h = '<div class="dr"><div class="drsky drp' + st.at + (chase ? ' chase' : '') + '" aria-hidden="true"><b>' + here + '</b><em>' + (chase ? 'SIRENS' : home ? 'Vinnie and the bank are here' : 'Day ' + Math.min(st.day, 30) + ' of 30') + '</em></div><div class="drstats"><span>Day <b>' + Math.min(st.day, 30) + '</b>/30</span><span>Cash <b>' + money(st.cash) + '</b></span><span>Debt <b class="' + (st.debt ? 'bad' : '') + '">' + money(st.debt) + '</b></span><span>Bank <b>' + money(st.bank) + '</b></span><span>Health <b>' + st.health + '</b>' + bar(st.health, 100, st.health > 40 ? '--gn' : '--rd') + '</span><span>Coat <b>' + used() + '/' + st.room + '</b>' + bar(used(), st.room, '--sk') + '</span><span class="drat">In <b>' + here + '</b></span></div>';
    if (chase) h += '<div class="drev bad"><b>Officer Hardass' + (chase.cops > 1 ? ' + ' + (chase.cops - 1) : '') + ' on your tail.</b><div><button class="btn or" data-d="run">Run</button><button class="btn gh" data-d="bribe">Bribe (' + money(500 * chase.cops) + ')</button><button class="btn gh" data-d="dump">Dump the stash</button></div></div>';
    else if (offer && !st.over) h += '<div class="drev"><b>A guy offers a bigger trench coat: 20 more pockets for ' + money(offer.price) + '.</b><div><button class="btn or" data-d="coat">Buy it</button><button class="btn gh" data-d="nocoat">No thanks</button></div></div>';
    h += '<table class="drm"><thead><tr><th>Market in ' + here + '</th><th>Price</th><th>You have</th><th></th></tr></thead><tbody>' +
      GOODS.map(([n]) => { const p = prices[n], have = st.have[n] || 0; if (!p && !have) return ''; const canBuy = p ? Math.min(Math.floor(st.cash / p), sp) : 0;
        return '<tr><td>' + n + '</td><td>' + (p ? money(p) : '<span class="dim">nobody buying</span>') + '</td><td>' + (have ? have + (st.paid[n] ? ' <span class="dim">(paid ' + money(st.paid[n]) + ')</span>' : '') : '') + '</td><td><div class="drb">' +
          (p ? '<button class="btn gh" data-buy="' + n + '" data-q="1"' + (canBuy ? '' : ' disabled') + '>Buy 1</button><button class="btn gh" data-buy="' + n + '" data-q="' + canBuy + '"' + (canBuy ? '' : ' disabled') + '>Buy max (' + canBuy + ')</button>' +
            '<button class="btn gh" data-sell="' + n + '" data-q="' + have + '"' + (have ? '' : ' disabled') + '>Sell all</button>' : '') + '</div></td></tr>'; }).join('') + '</tbody></table>';
    if (home && !st.over) h += '<div class="drhome"><b>The Docks: Vinnie and the bank</b><div><button class="btn gh" data-d="pay"' + (st.debt && st.cash ? '' : ' disabled') + '>Pay Vinnie ' + money(Math.min(st.debt, st.cash)) + '</button><button class="btn gh" data-d="dep"' + (st.cash ? '' : ' disabled') + '>Bank all cash</button><button class="btn gh" data-d="wd"' + (st.bank ? '' : ' disabled') + '>Withdraw all</button></div></div>';
    h += '<div class="drtravel"><b>' + (st.over ? 'Game over' : 'Travel (one day)') + '</b><div>' + (st.over ? '<button class="btn or" data-d="again">Play again</button>' : PLACES.map((p, i) => '<button class="btn ' + (i === st.at ? 'gh" disabled' : 'gh"') + ' data-go="' + i + '">' + p + '</button>').join('')) + '</div></div>';
    h += '<div class="drlog" role="log">' + st.log.slice(0, 6).map(l => '<p' + (l.day === Math.min(st.day, 30) ? ' class="now"' : '') + '><span>Day ' + l.day + '</span>' + l.t + '</p>').join('') + '</div></div>';
    el.innerHTML = h; g.score = Math.round(st.cash + st.bank - st.debt);
  };
  g.click = (b, el) => {
    if (b.dataset.buy) trade(b.dataset.buy, Number(b.dataset.q));
    else if (b.dataset.sell) trade(b.dataset.sell, -Number(b.dataset.q));
    else if (b.dataset.go) travel(Number(b.dataset.go));
    else { const d = b.dataset.d;
      if (d === 'run' || d === 'bribe' || d === 'dump') run(d);
      else if (d === 'coat') { if (st.cash >= offer.price) { st.cash -= offer.price; st.room += 20; news('New coat. More pockets. Very stylish.'); } else news("You can't afford the coat."); offer = null; }
      else if (d === 'nocoat') offer = null;
      else if (d === 'pay') { const p = Math.min(st.debt, st.cash); st.debt -= p; st.cash -= p; news(st.debt ? 'Vinnie takes ' + money(p) + '. He wants the rest.' : 'Debt paid. Vinnie almost smiles.'); }
      else if (d === 'dep') { st.bank += st.cash; st.cash = 0; } else if (d === 'wd') { st.cash += st.bank; st.bank = 0; }
      else if (d === 'again') { st = fresh(); offer = null; chase = null; g.over = false; g.newBest = false; roll(); }
    }
    g.render(el);
  };
  g.update = () => {}; g.draw = () => {}; g.key = () => {};
  g._st = () => st; g._prices = () => prices;
  return g;
}

const GAMES = [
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
  ov.innerHTML = '<div class="gbar"><h2>Waiting games</h2><span class="gnote" id="gNote" role="status"></span><button class="btn gh" id="gMenu" hidden>All games</button><button class="btn gh" id="gClose">Close (Esc)</button></div>' +
    '<div class="glist" id="gList"></div>' +
    '<div class="gplay" id="gPlay" hidden><div class="gdom" id="gDom" hidden></div><canvas id="gCanvas" width="' + W + '" height="' + H + '" tabindex="0"></canvas>' +
    '<div class="gkeys" id="gKeys" aria-label="Controls"></div><div class="gwait" id="gWait" hidden role="alert"><b id="gWho"></b><span id="gWhat"></span><div><button class="btn or" id="gAnswer">Answer now</button><button class="btn gh" id="gKeep">Keep playing</button></div></div></div>';
  document.body.appendChild(ov);
  cv = $('gCanvas'); cx = cv.getContext('2d');
  $('gClose').onclick = close; $('gMenu').onclick = menu;
  $('gKeep').onclick = () => { $('gWait').hidden = true; pending = null; paused = false; cv.focus(); };
  $('gAnswer').onclick = () => { const id = pending && pending.id; close(); if (id && window.fleetGo) window.fleetGo(id, 'reply'); };
  $('gDom').addEventListener('click', e => { const b = e.target.closest('button'); if (b && game && game.click && !b.disabled) game.click(b, $('gDom')); });
  $('gList').addEventListener('click', e => { const b = e.target.closest('[data-game]'); if (b) play(b.dataset.game); });
  cv.addEventListener('pointermove', e => { if (game && game.pointer) { const r = cv.getBoundingClientRect(); game.pointer((e.clientX - r.left) * W / r.width); } });
  $('gPlay').addEventListener('pointerdown', () => cv.focus());
  cv.addEventListener('pointerdown', () => { if (paused && $('gWait').hidden) { paused = false; return; } if (!game) return; if (game.ready || game.over) start(); else game.key('action', true); });
}
const KEYOF = { '↑': 'up', '↓': 'down', '←': 'left', '→': 'right', W: 'up', Space: 'action', Z: 'left', '/': 'right' };
function keysUI() {
  const el = $('gKeys'); if (!el || !game) return;
  el.innerHTML = (game.controls || []).map(([ks, what]) => '<span class="gk">' + ks.map(k => '<kbd' + (KEYOF[k] ? ' data-k="' + KEYOF[k] + '"' : '') + '>' + k + '</kbd>').join('') + '<em>' + what + '</em></span>').join('');
}
function keysLit() { const el = $('gKeys'); if (el) el.querySelectorAll('kbd[data-k]').forEach(k => k.classList.toggle('on', !!keys[k.dataset.k])); }
function menu() {
  stop(); game = null; $('gPlay').hidden = true; $('gList').hidden = false; $('gMenu').hidden = true;
  $('gList').innerHTML = GAMES.map(x => '<button class="gcard" data-game="' + x.id + '"><b>' + x.name + '</b><span>' + x.pitch + '</span><em>Best: ' + (best[x.id] || 0) + '</em></button>').join('');
  const first = $('gList').querySelector('button'); if (first) first.focus();
}
function play(id) {
  const G = GAMES.find(x => x.id === id); if (!G) return;
  P = palette(); game = G.make(); $('gList').hidden = true; $('gPlay').hidden = false; $('gMenu').hidden = false; $('gWait').hidden = true; paused = false;
  cv.hidden = !!game.dom; $('gDom').hidden = !game.dom;
  if (game.dom) { stop(); game.render($('gDom')); keysUI(); const f = $('gDom').querySelector('button:not([disabled])'); if (f) f.focus(); return; }
  cv.setAttribute('aria-label', G.name + '. ' + game.howto + '. Space to start, P to pause, Esc to close.');
  keysUI(); cv.focus(); loop();
}
function start() { if (!game) return; const id = game.id; if (game.over) { if (performance.now() - (game.overAt || 0) < 900) return; game = GAMES.find(x => x.id === id).make(); keysUI(); } game.ready = false; if (game.onStart) game.onStart(); }
function stop() { cancelAnimationFrame(raf); raf = 0; }
function loop() {
  stop(); last = performance.now();
  const f = t => {
    raf = requestAnimationFrame(f);
    const dt = Math.min(.05, (t - last) / 1000); last = t;
    if (!game || document.hidden) return;
    if (!paused) { game.update(dt); stepFx(game, dt); if (game.msgT > 0) game.msgT -= dt; }
    cx.save(); if (game.shake) cx.translate(rnd(-game.shake, game.shake), rnd(-game.shake, game.shake)); game.draw(); cx.restore();
    if (paused && $('gWait').hidden) { cx.fillStyle = P.bg; cx.globalAlpha = .6; cx.fillRect(0, 0, W, H); cx.globalAlpha = 1; text('PAUSED · P to carry on', W / 2, H / 2, 28, P.ink); }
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
const KEYMAP = { ArrowUp: 'up', w: 'up', W: 'up', ArrowDown: 'down', s: 'down', S: 'down', ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right', z: 'left', Z: 'left', '/': 'right', ' ': 'action', Enter: 'action' };
addEventListener('keydown', e => {
  if (!ov || ov.hidden) return;
  if (e.key === 'Escape') { e.preventDefault(); return close(); }
  if (!game || game.dom || !$('gWait').hidden) return;
  const ae = document.activeElement; if (ae && ae !== cv && /^(BUTTON|INPUT|TEXTAREA|SELECT|A)$/.test(ae.tagName)) return;
  if (e.key === 'p' || e.key === 'P') { paused = !paused; return; }
  const k = KEYMAP[e.key]; if (!k) return; e.preventDefault();
  if (k === 'action' && (game.ready || game.over)) return start();
  if (!keys[k] && !paused) game.key(k, true);
  keys[k] = true; keysLit();
});
addEventListener('keyup', e => { const k = KEYMAP[e.key]; if (k) { keys[k] = false; keysLit(); } });
addEventListener('blur', () => { for (const k of Object.keys(keys)) keys[k] = false; keysLit(); if (game && !game.ready && !game.over) paused = true; });
window.FleetGames = { open, close, watch, _step: dt => game && game.update(dt), _level: makeLevel, state: () => ({ open: !!(ov && !ov.hidden), game: game && game.id, paused, score: game ? game.score : 0, over: !!(game && game.over), ready: !!(game && game.ready) }), _game: () => game };
})();
