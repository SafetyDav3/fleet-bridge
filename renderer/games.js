// Fleet's waiting games: six small originals to play while Claude works. Forklift Crossing (drive the pallet to the
// shipping dock), Flappy Gusset (a sheet-metal pigeon through the I-beams), Inbox Asteroids (clear the inbox),
// Backlog Breaker (smash the to-do list), Night Shift Pinball and Steel Toe Sam (run to the punch clock).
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
function end(g, overText) {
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
  g.reset = () => { g.px = 6; g.py = ROWS - 1; g.fx = g.px * CW; g.top = ROWS - 1; g.time = 30; g.dead = 0; };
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
  };
  const die = q => { g.lives--; g.dead = 1.1; say(g, q); if (g.lives <= 0) end(g, 'KEYS, PLEASE'); };
  g.update = dt => {
    if (g.ready || g.over) return;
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
      g.filled.push(col); g.score += 50 + Math.ceil(g.time) * 2; say(g, pick(['Delivered. The truck driver nods.', 'Pallet on the truck.', 'Shipping thanks you.', 'Not a scratch on it. Mostly.']));
      if (g.filled.length === DESKS.length) { g.level++; g.score += 200; g.filled = []; g.build(); say(g, 'Level ' + g.level + ': rush hour on the shop floor.', 2.6); }
      g.reset();
    }
  };
  g.draw = () => {
    const y = r => TOP + r * CH;
    cx.fillStyle = P.card; cx.fillRect(0, TOP, W, H - TOP);
    // the office desks, the belts' pit, the floor, the break room
    cx.fillStyle = P.pn; cx.fillRect(0, y(0), W, CH);
    cx.fillStyle = P.ln; cx.fillRect(0, y(0), W, CH);
    for (const c of DESKS) { cx.fillStyle = P.bg; cx.fillRect(c * CW + 4, y(0) + 4, CW - 8, CH - 4); cx.strokeStyle = P.sk; cx.lineWidth = 2; for (let k = 1; k < 4; k++) { cx.beginPath(); cx.moveTo(c * CW + 6, y(0) + k * 12); cx.lineTo(c * CW + CW - 6, y(0) + k * 12); cx.stroke(); } if (g.filled.includes(c)) box(c * CW + CW / 2, y(0) + CH / 2 + 4); }
    text('SHIPPING DOCK', 6, y(0) + 10, 11, P.mut, 'left');
    cx.fillStyle = P.bg; cx.fillRect(0, y(1), W, CH * 3);
    for (let r = 1; r <= 3; r++) { cx.strokeStyle = P.ln; cx.setLineDash([8, 10]); cx.beginPath(); cx.moveTo(0, y(r) + CH / 2); cx.lineTo(W, y(r) + CH / 2); cx.stroke(); cx.setLineDash([]); }
    text('CONVEYORS: ride the pallets. The scrap pit is below.', W - 8, y(1) + 8, 11, P.mut, 'right');
    cx.fillStyle = P.pn; cx.fillRect(0, y(4), W, CH); text('SAFE WALKWAY', W / 2, y(4) + CH / 2, 14, P.mut);
    for (let r = 5; r <= 8; r++) { cx.strokeStyle = P.or; cx.globalAlpha = .35; cx.setLineDash([16, 14]); cx.beginPath(); cx.moveTo(0, y(r)); cx.lineTo(W, y(r)); cx.stroke(); cx.setLineDash([]); cx.globalAlpha = 1; }
    cx.fillStyle = P.pn; cx.fillRect(0, y(9), W, CH); text('WAREHOUSE', 6, y(9) + 10, 11, P.mut, 'left');
    for (const L of g.lanes) for (const x of L.items) L.belt ? pallet(x, y(L.row), L.len) : vehicle(L.kind, x, y(L.row), L.len, L.dir);
    if (!(g.dead > 0 && Math.floor(g.dead * 10) % 2)) lift(g.fx + CW / 2, y(g.py) + CH / 2);
    hud(g);
    // the coffee's warmth: a bar that drains
    cx.fillStyle = P.ln; cx.fillRect(W - 230, 10, 120, 14); cx.fillStyle = g.time > 10 ? P.or : P.rd; cx.fillRect(W - 230, 10, 120 * Math.max(0, g.time) / 30, 14); text('SHIFT', W - 236, 17, 12, P.mut, 'right');
    drawMsg(g);
  };
  function lift(x, y) {
    cx.save(); cx.translate(x, y);
    cx.fillStyle = P.mut; cx.fillRect(-9, -26, 4, 16); cx.fillRect(5, -26, 4, 16);              // the forks
    box(0, -22);
    cx.fillStyle = '#ffd23f'; cx.fillRect(-14, -10, 28, 30);                                    // the body, forklift yellow
    cx.fillStyle = P.bg; cx.fillRect(-10, -6, 20, 12); cx.fillStyle = '#ffd23f'; cx.fillRect(-10, -8, 20, 3);   // the cab and its roof bar
    cx.fillStyle = '#2b2b2b'; for (const [wx, wy] of [[-17, -6], [13, -6], [-17, 10], [13, 10]]) cx.fillRect(wx, wy, 4, 9);   // wheels
    cx.fillStyle = P.rd; cx.fillRect(-3, 16, 6, 3);                                             // the beeping light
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
    cx.fillStyle = '#8a5a2b'; cx.fillRect(x + 3, y + 10, len * CW - 6, CH - 20);
    cx.fillStyle = '#5e3c1a'; for (let i = 0; i < len * 3; i++) cx.fillRect(x + 8 + i * (len * CW - 16) / (len * 3), y + 12, 4, CH - 24);
  }
  function vehicle(kind, x, y, len, dir) {
    if (kind === 'roomba') { cx.fillStyle = P.mut; cx.beginPath(); cx.arc(x + CW / 2, y + CH / 2, 16, 0, 7); cx.fill(); cx.fillStyle = P.gn; cx.beginPath(); cx.arc(x + CW / 2 + (dir > 0 ? 8 : -8), y + CH / 2, 3, 0, 7); cx.fill(); return; }
    const w = len * CW - 8, c = kind === 'fork' ? P.or : kind === 'cart' ? P.sk : kind === 'lift' ? P.li : P.gn;
    cx.save(); cx.translate(x + 4 + (dir < 0 ? w : 0), y + 8); cx.scale(dir < 0 ? -1 : 1, 1);
    cx.fillStyle = c; cx.fillRect(0, 10, w * .75, CH - 26);
    cx.fillStyle = P.bg; for (const wx of [8, w * .6]) { cx.beginPath(); cx.arc(wx, CH - 16, 7, 0, 7); cx.fill(); }
    if (kind === 'fork') { cx.fillStyle = P.mut; cx.fillRect(w * .75, 0, 5, CH - 16); cx.fillRect(w * .75, CH - 22, w * .25, 4); }
    if (kind === 'lift') { cx.strokeStyle = P.mut; cx.lineWidth = 2; cx.beginPath(); for (let i = 0; i < 3; i++) { cx.moveTo(4, 8 - i * 4); cx.lineTo(w * .7, 2 - i * 4); } cx.stroke(); }
    cx.restore();
    if (kind === 'cart') text('GOLF CART', x + w / 2 + 4, y + CH / 2 + 2, 10, P.bg);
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
    g.vy += 1450 * dt; g.y += g.vy * dt; g.flap = Math.max(0, g.flap - dt);
    for (const b of g.beams) { b.x -= speed * dt; if (!b.scored && b.x + 70 < 200) { b.scored = true; g.score++; if (g.score % 10 === 0) say(g, pick(['QC passed.', 'Certified pigeon.', 'Ten for ten. Nice welds.']), 1.4); } }
    g.beams = g.beams.filter(b => b.x > -100);
    const hit = g.y > H - 40 - 14 || g.y < 40 || g.beams.some(b => 200 + 16 > b.x && 200 - 16 < b.x + 70 && (g.y - 14 < b.gy || g.y + 14 > b.gy + b.gap));
    if (hit) { say(g, pick(GUSSET_QUIPS), 3); end(g, 'GUSSET CRASHED'); }
  };
  g.draw = () => {
    cx.fillStyle = P.card; cx.fillRect(0, 34, W, H - 34);
    for (const b of g.beams) { beam(b.x, 34, b.gy - 34); beam(b.x, b.gy + b.gap, H - 40 - b.gy - b.gap); }
    cx.fillStyle = P.pn; cx.fillRect(0, H - 40, W, 40); cx.strokeStyle = P.or; cx.lineWidth = 3;
    for (let x = -g.ground; x < W + 40; x += 40) { cx.beginPath(); cx.moveTo(x, H); cx.lineTo(x + 20, H - 40); cx.stroke(); }
    // Gusset: a triangle of plate with two bolt holes, a flapping wing and an unimpressed eye
    cx.save(); cx.translate(200, g.y); cx.rotate(Math.max(-.5, Math.min(1.1, g.vy / 600)));
    cx.fillStyle = P.mut; cx.beginPath(); cx.moveTo(-18, 14); cx.lineTo(18, 14); cx.lineTo(-18, -14); cx.closePath(); cx.fill();
    cx.fillStyle = P.card; for (const [hx, hy] of [[-10, 7], [2, 7]]) { cx.beginPath(); cx.arc(hx, hy, 3, 0, 7); cx.fill(); }
    cx.fillStyle = P.ink; cx.beginPath(); cx.moveTo(-6, 2); cx.lineTo(8, g.flap > 0 ? -18 : 10); cx.lineTo(14, 2); cx.closePath(); cx.fill();
    cx.fillStyle = P.or; cx.beginPath(); cx.moveTo(18, 6); cx.lineTo(27, 9); cx.lineTo(18, 12); cx.fill();
    cx.fillStyle = P.bg; cx.fillRect(9, 4, 5, 2); cx.restore();
    hud(g); drawMsg(g);
  };
  function beam(x, y, h) { if (h <= 0) return; cx.fillStyle = P.sk; cx.fillRect(x, y, 70, h); cx.fillStyle = P.card; cx.fillRect(x + 10, y + 8, 50, Math.max(0, h - 16)); cx.fillStyle = P.sk; cx.fillRect(x + 31, y, 8, h); }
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
  const rock = (x, y, size, label) => { const sp = rnd(40, 90) * (4 - size) * .6 + 20 * g.wave; const a = rnd(0, Math.PI * 2);
    return { x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, size, r: [0, 16, 30, 52][size], label: label || pick([0, MAIL_SMALL, MAIL_MID, MAIL_BIG][size]) }; };
  g.next = () => { g.wave++; for (let i = 0; i < 3 + g.wave; i++) { const edge = Math.random() < .5; g.rocks.push(rock(edge ? rnd(0, W) : pick([0, W]), edge ? pick([40, H]) : rnd(40, H), 3)); } };
  g.next();
  g.key = (k, down) => { if (k === 'action' && down && !g.ready && !g.over && g.cool <= 0 && g.shots.length < 6 && g.s) { const s = g.s; g.shots.push({ x: s.x + Math.cos(s.a) * 18, y: s.y + Math.sin(s.a) * 18, vx: s.vx + Math.cos(s.a) * 540, vy: s.vy + Math.sin(s.a) * 540, life: .9 }); g.cool = .17; } };
  const wrap = o => { o.x = (o.x + W) % W; o.y = 34 + ((o.y - 34 + (H - 34)) % (H - 34)); };
  g.update = dt => {
    if (g.ready || g.over) return;
    g.cool -= dt; const s = g.s;
    if (s) {
      if (keys.left) s.a -= 4 * dt; if (keys.right) s.a += 4 * dt;
      if (keys.up) { s.vx += Math.cos(s.a) * 300 * dt; s.vy += Math.sin(s.a) * 300 * dt; }
      const v = Math.hypot(s.vx, s.vy); if (v > 380) { s.vx *= 380 / v; s.vy *= 380 / v; }
      s.vx *= Math.pow(.6, dt); s.vy *= Math.pow(.6, dt); s.x += s.vx * dt; s.y += s.vy * dt; wrap(s); s.safe -= dt;
      if (keys.action) g.key('action', true);
    } else if ((g.respawn -= dt) <= 0 && g.lives > 0) g.s = ship();
    for (const o of g.shots) { o.x += o.vx * dt; o.y += o.vy * dt; o.life -= dt; wrap(o); }
    for (const r of g.rocks) { r.x += r.vx * dt; r.y += r.vy * dt; wrap(r); }
    for (const b of g.boom) b.t -= dt; g.boom = g.boom.filter(b => b.t > 0);
    const born = [];
    for (const r of g.rocks) for (const o of g.shots) if (o.life > 0 && !r.dead && Math.hypot(o.x - r.x, o.y - r.y) < r.r) {
      o.life = 0; r.dead = true; g.score += [0, 100, 50, 20][r.size]; g.boom.push({ x: r.x, y: r.y, t: .4, r: r.r });
      if (r.size > 1) for (let i = 0; i < (r.label === 'Reply-all' ? 3 : 2); i++) born.push(rock(r.x, r.y, r.size - 1));
      if (r.label === 'Reply-all') say(g, 'Reply-all multiplies. Of course it does.', 1.8);
    }
    g.rocks = g.rocks.filter(r => !r.dead).concat(born); g.shots = g.shots.filter(o => o.life > 0);
    if (s && s.safe <= 0 && g.rocks.some(r => Math.hypot(r.x - s.x, r.y - s.y) < r.r + 10)) {
      g.boom.push({ x: s.x, y: s.y, t: .8, r: 40 }); g.s = null; g.respawn = 1.6; g.lives--; say(g, pick(SHIP_QUIPS));
      if (g.lives <= 0) end(g, 'BURIED IN EMAIL');
    }
    if (!g.rocks.length) { g.score += 500; say(g, 'Inbox zero! (For now.)', 2.4); g.next(); }
  };
  g.draw = () => {
    cx.fillStyle = P.card; cx.fillRect(0, 34, W, H - 34);
    for (const r of g.rocks) {
      const w = r.r * 1.9, h = r.r * 1.25;
      cx.strokeStyle = r.label === 'URGENT!!!' || r.label === 'Reply-all' ? P.rd : P.sk; cx.lineWidth = 2;
      cx.strokeRect(r.x - w / 2, r.y - h / 2, w, h); cx.beginPath(); cx.moveTo(r.x - w / 2, r.y - h / 2); cx.lineTo(r.x, r.y + h * .05); cx.lineTo(r.x + w / 2, r.y - h / 2); cx.stroke();
      fit(r.label, r.x, r.y + h * .25, w - 8, r.size === 3 ? 13 : r.size === 2 ? 12 : 11, P.ink);
    }
    cx.fillStyle = P.or; for (const o of g.shots) { cx.beginPath(); cx.arc(o.x, o.y, 3, 0, 7); cx.fill(); }
    for (const b of g.boom) { cx.strokeStyle = P.or; cx.globalAlpha = Math.min(1, b.t * 2); cx.beginPath(); cx.arc(b.x, b.y, b.r * (1.3 - b.t), 0, 7); cx.stroke(); cx.globalAlpha = 1; }
    const s = g.s;
    if (s && !(s.safe > 0 && Math.floor(s.safe * 10) % 2)) {
      cx.save(); cx.translate(s.x, s.y); cx.rotate(s.a); cx.strokeStyle = P.ink; cx.lineWidth = 2.5;
      cx.beginPath(); cx.moveTo(18, 0); cx.lineTo(-12, -11); cx.lineTo(-6, 0); cx.lineTo(-12, 11); cx.closePath(); cx.stroke();
      if (keys.up) { cx.strokeStyle = P.or; cx.beginPath(); cx.moveTo(-8, -5); cx.lineTo(-20 - Math.random() * 8, 0); cx.lineTo(-8, 5); cx.stroke(); }
      cx.restore();
    }
    hud(g); text('WAVE ' + g.wave, W / 2 + 120, 18, 14, P.mut); drawMsg(g);
  };
  return g;
}


// ===================================================== Backlog Breaker
const TICKETS = ['Fix the printer', 'TPS report', 'Update QuickBooks', 'Reply to Bob', 'Clean the break room', 'Order steel', 'Safety meeting', 'Expense report', 'Password reset', 'Label the bins', 'Sweep bay 3', 'Inventory count', 'Call the vendor', 'New hire forms', 'Calibrate the scale', 'Find the tape measure'];
function breaker() {
  const g = { id: 'backlog', title: 'BACKLOG BREAKER', howto: 'Left/Right or the mouse to move, Space to launch', score: 0, lives: 3, level: 1, ready: true,
    controls: [[['←', '→', 'mouse'], 'move'], [['Space'], 'launch'], [['P'], 'pause'], [['Esc'], 'close']] };
  const COLS = 8, BW = (W - 40) / COLS, BH = 30;
  g.pw = 120; g.px = W / 2; g.balls = []; g.drops = []; g.wide = 0;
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
        if (b.vy > 0 && b.y > H - 58 && b.y < H - 40 && Math.abs(b.x - g.px) < g.pw / 2 + 8) { const t = (b.x - g.px) / (g.pw / 2), sp = Math.min(720, Math.hypot(b.vx, b.vy) * 1.015); b.vx = sp * Math.sin(t * 1.05); b.vy = -sp * Math.cos(t * 1.05); }
        for (const k of g.bricks) if (!k.gone && b.x > k.x - 7 && b.x < k.x + BW - 4 + 7 && b.y > k.y - 7 && b.y < k.y + BH + 7) {
          const ox = Math.min(b.x - (k.x - 7), k.x + BW + 3 - b.x), oy = Math.min(b.y - (k.y - 7), k.y + BH + 7 - b.y);
          if (ox < oy) b.vx = -b.vx; else b.vy = -b.vy;
          if (--k.hp <= 0) { k.gone = true; g.score += 25; if (Math.random() < .14) g.drops.push({ x: k.x + BW / 2, y: k.y, kind: pick(['overtime', 'hands', 'hands', 'meeting']) }); }
          break;
        }
      }
    }
    for (const b of g.balls) if (!b.stuck) {
      let sp = Math.hypot(b.vx, b.vy); if (sp < 300) { b.vx *= 300 / sp; b.vy *= 300 / sp; sp = 300; }
      if (Math.abs(b.vy) < sp * .3) { const sgn = b.vy < 0 ? -1 : 1; b.vy = sgn * sp * .3; b.vx = Math.sign(b.vx || 1) * Math.sqrt(sp * sp - b.vy * b.vy); }
    }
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
    if (!g.balls.length) { g.lives--; say(g, pick(['Dropped the ball. Literally.', "That one's going in the backlog.", 'Missed it. Like the deadline.'])); if (g.lives <= 0) end(g, 'THE BACKLOG WON'); else g.serve(); }
    if (g.bricks.every(k => k.gone)) { g.level++; g.score += 300; say(g, 'Backlog cleared. Just kidding, here is more.', 2.6); g.wall(); g.serve(); }
  };
  g.draw = () => {
    cx.fillStyle = P.card; cx.fillRect(0, 34, W, H - 34);
    for (const k of g.bricks) if (!k.gone) {
      cx.fillStyle = k.hp > 1 ? P.rd : P.pn; cx.strokeStyle = k.hp > 1 ? P.rd : P.sk; cx.lineWidth = 2;
      cx.fillRect(k.x + 2, k.y, BW - 6, BH); cx.strokeRect(k.x + 2, k.y, BW - 6, BH);
      fit(k.label, k.x + BW / 2, k.y + BH / 2 + 1, BW - 14, 13, k.hp > 1 ? P.bg : P.ink);
    }
    for (const d of g.drops) { cx.fillStyle = d.kind === 'meeting' ? P.mut : P.gn; cx.fillRect(d.x - 34, d.y - 10, 68, 20); text(d.kind === 'overtime' ? 'OVERTIME' : d.kind === 'hands' ? 'HANDS' : 'MEETING', d.x, d.y, 11, P.bg); }
    cx.fillStyle = P.or; cx.fillRect(g.px - g.pw / 2, H - 52, g.pw, 12); text('ME', g.px, H - 46, 10, P.bg);
    cx.fillStyle = P.ink; for (const b of g.balls) { cx.beginPath(); cx.arc(b.x, b.y, 7, 0, 7); cx.fill(); }
    hud(g); text('LEVEL ' + g.level, W / 2 + 120, 18, 14, P.mut); drawMsg(g);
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
      for (const u of bumpers) { const dx = b.x - u.x, dy = b.y - u.y, d = Math.hypot(dx, dy); if (d < u.r + R) { const nx = dx / d, ny = dy / d; b.x = u.x + nx * (u.r + R); b.y = u.y + ny * (u.r + R); const sp = Math.max(520, Math.hypot(b.vx, b.vy)); b.vx = nx * sp; b.vy = ny * sp; g.score += u.pts; g.flash.push({ u, t: .25 }); if (Math.random() < .08) say(g, pick(['The ' + u.label.toLowerCase() + ' says hi.', 'Ding. Overtime pay.', 'Nice hit. Do it again.']), 1.2); } }
      for (const f of fl) {
        const ex = f.x + Math.cos(f.a) * f.len * f.side, ey = f.y + Math.sin(f.a) * f.len;
        const dist = Math.hypot(b.x - f.x, b.y - f.y), sp = f.w * dist * f.side;   // the flipper's speed where it meets the ball
        hitSeg(b, f.x, f.y, ex, ey, .35, Math.abs(f.w) > 1 ? { n: Math.abs(sp) * .9, tx: 0, ty: 0 } : null);
      }
      const v = Math.hypot(b.vx, b.vy); if (v > 1400) { b.vx *= 1400 / v; b.vy *= 1400 / v; }
    }
    for (const x of g.flash) x.t -= dt; g.flash = g.flash.filter(x => x.t > 0);
    g.save = Math.max(0, g.save - dt);
    if (b.vy > 0 && b.x > 680 && b.y > 540) { b.inLane = true; b.vx = b.vy = 0; b.x = 700; return; }   // back in the lane: onto the plunger, no ball lost
    if (b.y > H + 20 && g.save > 0) { g.saveUsed = true; say(g, 'Ball saved. Lucky.', 1.6); const keep = g.score; g.serve(); g.score = keep; return; }
    if (b.y > H + 20 || (b.x > 680 && b.y > 590)) { g.lives--; say(g, pick(['Drain. The forklift will get it.', 'Lost it in the scrap bin.', 'That ball clocked out early.', 'TILT? We do not do that here.']), 2.2); if (g.lives <= 0) end(g, 'LAST CALL'); else { g.serve(); g.saveUsed = false; } }
  };
  g.draw = () => {
    cx.fillStyle = P.card; cx.fillRect(0, 34, W, H - 34);
    cx.strokeStyle = P.sk; cx.lineWidth = 4; cx.lineCap = 'round'; for (const s2 of segs) { cx.beginPath(); cx.moveTo(s2[0], s2[1]); cx.lineTo(s2[2], s2[3]); cx.stroke(); }
    for (const u of bumpers) { const lit = g.flash.some(x => x.u === u); cx.fillStyle = lit ? P.or : P.pn; cx.strokeStyle = P.or; cx.lineWidth = 3; cx.beginPath(); cx.arc(u.x, u.y, u.r, 0, 7); cx.fill(); cx.stroke(); fit(u.label, u.x, u.y, u.r * 1.8, 11, lit ? P.bg : P.ink, 800); }
    cx.strokeStyle = P.gn; cx.lineWidth = 12; for (const f of fl) { cx.beginPath(); cx.moveTo(f.x, f.y); cx.lineTo(f.x + Math.cos(f.a) * f.len * f.side, f.y + Math.sin(f.a) * f.len); cx.stroke(); }
    cx.fillStyle = P.mut; cx.fillRect(686, 572 + g.pull * 20, 28, 12);
    text('NIGHT SHIFT', 340, 110, 26, P.li, 'center', 800); text('LAUNCH', 700, 160, 10, P.mut);
    cx.fillStyle = P.ink; cx.beginPath(); cx.arc(g.ball.x, g.ball.y, R, 0, 7); cx.fill();
    hud(g); drawMsg(g);
    cx.lineCap = 'butt';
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
  g.spawn = () => { g.p = { x: 2 * T, y: g.L.startY - 40, vx: 0, vy: 0, w: 24, h: 36, ground: false, coyote: 0, buf: 0, face: 1, hat: g.p ? g.p.hat : false, hurt: 0, run: 0 }; g.cam = 0; g.dead = 0; };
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
    g.lives--; g.dead = 1.4; say(g, why || pick(SAM_HURT), 2); if (g.lives <= 0) end(g, 'SENT HOME EARLY');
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
    if (p.buf > 0 && p.coyote > 0) { p.vy = -760; p.buf = 0; p.coyote = 0; p.ground = false; }
    p.vy += (p.vy < 0 && jumpHeld ? 1350 : 2300) * dt; p.vy = Math.min(p.vy, 900);
    p.x += p.vx * dt; hit(p, 'x'); if (p.x < 0) { p.x = 0; p.vx = 0; }
    p.y += p.vy * dt; const h2 = hit(p, 'y'); p.ground = h2 === 'down';
    if (h2 && h2.up && tile(h2.tx, h2.ty) === '?') {                      // a crate hit from below: a bolt, a hard hat or a coffee
      g.L.g[h2.ty][h2.tx] = 'x'; const roll = Math.random();
      g.pops.push({ x: h2.tx * T + 8, y: h2.ty * T - 30, vy: -260, kind: roll < .2 && !p.hat ? 'hat' : roll < .35 ? 'coffee' : 'bolt', t: 0 });
    }
    p.run += Math.abs(p.vx) * dt;
    // bolts, spikes and the punch clock, from the tiles Sam overlaps
    for (let ty = Math.floor(p.y / T); ty <= Math.floor((p.y + p.h - 1) / T); ty++) for (let tx = Math.floor(p.x / T); tx <= Math.floor((p.x + p.w - 1) / T); tx++) {
      const c = tile(tx, ty);
      if (c === 'o') { g.L.g[ty][tx] = '.'; g.score += 10; if (++g.bolts % 100 === 0) { g.lives++; say(g, '100 bolts. Extra life. Do not ask how.', 1.6); } }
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
        if (p.vy > 60 && p.y + p.h - m.y < 22) { m.alive = false; p.vy = jumpHeld ? -720 : -460; g.score += 100; if (Math.random() < .3) say(g, pick(['Shop vac: emptied.', 'Screw: tightened.', 'Stomped. Very professional.']), 1.2); }
        else hurt(m.t === 'vac' ? 'Sucked up by the shop vac.' : 'Tripped on a loose screw.');
      }
    }
    g.cam = Math.max(0, Math.min(g.L.cols * T - W, p.x - W * .4));
  };
  g.draw = () => {
    const cam = g.cam, y0 = 34 - 0;
    cx.fillStyle = P.card; cx.fillRect(0, 34, W, H - 34);
    cx.save(); cx.beginPath(); cx.rect(0, 34, W, H - 34); cx.clip();
    // far away: shelving, moving slower than the floor
    cx.fillStyle = P.pn; for (let i = -1; i < 8; i++) { const sx = i * 160 - (cam * .3) % 160; cx.fillRect(sx, 150, 110, 300); cx.fillStyle = P.ln; for (let k = 0; k < 4; k++) cx.fillRect(sx, 170 + k * 70, 110, 6); cx.fillStyle = P.pn; }
    const t0 = Math.floor(cam / T), t1 = t0 + Math.ceil(W / T) + 1;
    for (let ty = 0; ty < ROWS_S; ty++) for (let tx = t0; tx <= t1; tx++) {
      const c = tile(tx, ty), X = tx * T - cam, Y = ty * T + y0 - 34 + 0;
      if (c === '#') { cx.fillStyle = P.ln; cx.fillRect(X, Y, T, T); if (tile(tx, ty - 1) !== '#') { cx.fillStyle = P.sk; cx.fillRect(X, Y, T, 5); } }
      else if (c === '=') { cx.fillStyle = P.sk; cx.fillRect(X, Y, T, 7); cx.fillRect(X, Y + T - 7, T, 7); cx.fillRect(X + T / 2 - 3, Y, 6, T); }
      else if (c === '?' || c === 'x') { cx.fillStyle = c === '?' ? P.or : P.ln; cx.fillRect(X + 2, Y + 2, T - 4, T - 4); if (c === '?') text('PO', X + T / 2, Y + T / 2 + 1, 15, P.bg, 'center', 900); }
      else if (c === 'o') { cx.strokeStyle = P.or; cx.lineWidth = 3; cx.beginPath(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; cx.lineTo(X + 20 + Math.cos(a) * 9, Y + 20 + Math.sin(a) * 9); } cx.closePath(); cx.stroke(); }
      else if (c === '^') { cx.fillStyle = P.mut; for (let k = 0; k < 3; k++) { cx.beginPath(); cx.moveTo(X + k * 13 + 1, Y + T); cx.lineTo(X + k * 13 + 7, Y + 14); cx.lineTo(X + k * 13 + 13, Y + T); cx.fill(); } }
      else if (c === 'F') { cx.fillStyle = P.li; cx.fillRect(X + 6, Y - 40, 28, 80); cx.fillStyle = P.bg; cx.beginPath(); cx.arc(X + 20, Y - 20, 10, 0, 7); cx.fill(); cx.strokeStyle = P.li; cx.lineWidth = 2; cx.beginPath(); cx.moveTo(X + 20, Y - 20); cx.lineTo(X + 20, Y - 27); cx.moveTo(X + 20, Y - 20); cx.lineTo(X + 25, Y - 20); cx.stroke(); text('PUNCH OUT', X + 20, Y - 52, 12, P.li, 'center', 800); }
    }
    for (const o of g.pops) { const X = o.x - cam; if (o.kind === 'bolt') { cx.strokeStyle = P.or; cx.lineWidth = 3; cx.beginPath(); cx.arc(X + 12, o.y + 12, 8, 0, 7); cx.stroke(); } else if (o.kind === 'hat') { cx.fillStyle = '#ffd23f'; cx.beginPath(); cx.arc(X + 12, o.y + 18, 12, Math.PI, 0); cx.fill(); cx.fillRect(X - 2, o.y + 17, 28, 4); } else { cx.fillStyle = P.ink; cx.fillRect(X + 3, o.y + 4, 16, 20); cx.strokeStyle = P.ink; cx.lineWidth = 3; cx.beginPath(); cx.arc(X + 20, o.y + 14, 5, -1.5, 1.5); cx.stroke(); } }
    for (const m of g.mobs) {
      if (!m.alive) continue; const X = m.x - cam;
      if (m.t === 'vac') { cx.fillStyle = P.rd; cx.fillRect(X, m.y + 6, m.w, m.h - 6); cx.fillStyle = P.bg; cx.fillRect(X + 6, m.y + 12, 8, 6); cx.fillRect(X + 20, m.y + 12, 8, 6); cx.strokeStyle = P.mut; cx.lineWidth = 4; cx.beginPath(); cx.moveTo(X + m.w / 2, m.y + 6); cx.quadraticCurveTo(X + m.w / 2 + 20 * Math.sign(m.vx), m.y - 14, X + m.w / 2 + 26 * Math.sign(m.vx), m.y + 4); cx.stroke(); }
      else { cx.save(); cx.translate(X + 13, m.y + 13); cx.rotate(m.x / 13); cx.fillStyle = P.mut; cx.beginPath(); cx.arc(0, 0, 13, 0, 7); cx.fill(); cx.fillStyle = P.bg; cx.fillRect(-10, -2, 20, 4); cx.restore(); }
    }
    const p = g.p;
    if (!(p.hurt > 0 && Math.floor(p.hurt * 12) % 2) && !(g.dead > 0 && Math.floor(g.dead * 10) % 2)) {
      const X = p.x - cam, Y = p.y, leg = p.ground ? Math.sin(p.run / 9) * 6 : 4;
      cx.fillStyle = P.ink; cx.fillRect(X + 4, Y + 28, 6, 8 + leg * .3); cx.fillRect(X + 14, Y + 28, 6, 8 - leg * .3);        // legs
      cx.fillStyle = '#2b2b2b'; cx.fillRect(X + 2 + leg * .4, Y + 34, 10, 4); cx.fillRect(X + 12 - leg * .4, Y + 34, 10, 4);  // steel toes
      cx.fillStyle = p.coffee > 0 ? P.gn : P.or; cx.fillRect(X + 2, Y + 12, 20, 17);                                          // the vest
      cx.fillStyle = '#e9c39b'; cx.fillRect(X + 5, Y + 2, 14, 11);                                                              // face
      cx.fillStyle = P.bg; cx.fillRect(X + (p.face > 0 ? 14 : 7), Y + 5, 3, 3);
      if (p.hat) { cx.fillStyle = '#ffd23f'; cx.beginPath(); cx.arc(X + 12, Y + 4, 10, Math.PI, 0); cx.fill(); cx.fillRect(X, Y + 3, 24, 3); }
    }
    cx.restore();
    hud(g); text('LEVEL ' + g.level + '  ·  BOLTS ' + g.bolts + '  ·  QUITTING TIME ' + Math.max(0, Math.ceil(g.time)), W / 2 + 150, 18, 13, P.mut);
    drawMsg(g);
  };
  return g;
}

const GAMES = [
  { id: 'sam', make: sam, name: 'Steel Toe Sam', pitch: 'Run, jump and stomp across the shop to the punch clock before quitting time. Shop vacs bite. PO crates hide coffee and hard hats.' },
  { id: 'forklift', make: forklift, name: 'Forklift Crossing', pitch: 'Drive a forklift and its pallet to the shipping dock, past golf carts, pallet jacks, other forklifts and a Roomba with a grudge. Ride the conveyors.' },
  { id: 'gusset', make: gusset, name: 'Flappy Gusset', pitch: 'A pigeon cut from 1/4" plate flaps through the I-beams. Every tenth beam passes QC.' },
  { id: 'inbox', make: asteroids, name: 'Inbox Asteroids', pitch: 'Blast "Quick question?" emails out of the sky. Reply-alls split into three. Inbox zero lasts about four seconds.' },
  { id: 'backlog', make: breaker, name: 'Backlog Breaker', pitch: 'Smash the to-do list one ticket at a time. Catch Overtime for more balls; avoid the Meeting, which slows everything down.' },
  { id: 'pinball', make: pinball, name: 'Night Shift Pinball', pitch: 'Flippers, a spring launcher and bumpers named after the machines. Drain it and the forklift will get it.' },
];

// ===================================================== the window around the games
function build() {
  ov = document.createElement('div'); ov.id = 'games'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Waiting games');
  ov.innerHTML = '<div class="gbar"><h2>Waiting games</h2><span class="gnote" id="gNote" role="status"></span><button class="btn gh" id="gMenu" hidden>All games</button><button class="btn gh" id="gClose">Close (Esc)</button></div>' +
    '<div class="glist" id="gList"></div>' +
    '<div class="gplay" id="gPlay" hidden><canvas id="gCanvas" width="' + W + '" height="' + H + '" tabindex="0"></canvas>' +
    '<div class="gkeys" id="gKeys" aria-label="Controls"></div><div class="gwait" id="gWait" hidden role="alert"><b id="gWho"></b><span id="gWhat"></span><div><button class="btn or" id="gAnswer">Answer now</button><button class="btn gh" id="gKeep">Keep playing</button></div></div></div>';
  document.body.appendChild(ov);
  cv = $('gCanvas'); cx = cv.getContext('2d');
  $('gClose').onclick = close; $('gMenu').onclick = menu;
  $('gKeep').onclick = () => { $('gWait').hidden = true; pending = null; paused = false; cv.focus(); };
  $('gAnswer').onclick = () => { const id = pending && pending.id; close(); if (id && window.fleetGo) window.fleetGo(id, 'reply'); };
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
    if (!paused) { game.update(dt); if (game.msgT > 0) game.msgT -= dt; }
    game.draw();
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
  if (!game || !$('gWait').hidden) return;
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
