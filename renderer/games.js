// Fleet's waiting games: five small originals to play while Claude works. Forklift Crossing (get the coffee across
// the shop floor), Flappy Gusset (a sheet-metal pigeon through the I-beams), Inbox Asteroids (clear the inbox),
// Backlog Breaker (smash the to-do list) and Night Shift Pinball.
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
  g.over = true; g.overText = overText;
  if (g.score > (best[g.id] || 0)) { best[g.id] = g.score; g.newBest = true; store.set(best); }
}

// ===================================================== Forklift Crossing
const COLS = 13, CW = W / COLS, ROWS = 10, CH = (H - 40) / ROWS, TOP = 40;
const DESKS = [1, 4, 6, 8, 11];
const FORK_QUIPS = ['OSHA would like a word.', 'Forklift 1, Coffee 0.', "That's a write-up.", 'Somebody get a mop.', 'Look both ways. Then look again.', 'Safety glasses would not have helped.'];
const BELT_QUIPS = ['Into the scrap bin.', 'The coffee is now a part.', "That belt doesn't stop for anybody.", 'Swimming in hydraulic fluid. Gross.'];
function forklift() {
  const g = { id: 'forklift', title: 'FORKLIFT CROSSING', howto: 'Arrows or WASD: get the coffee to a desk', score: 0, lives: 3, level: 1, ready: true };
  g.reset = () => { g.px = 6; g.py = ROWS - 1; g.fx = g.px * CW; g.top = ROWS - 1; g.time = 30; g.dead = 0; };
  g.build = () => {
    const sp = 1 + .18 * (g.level - 1);
    g.lanes = [
      { row: 1, belt: true, dir: 1, v: 70 * sp, len: 3, gap: 5.5 }, { row: 2, belt: true, dir: -1, v: 95 * sp, len: 2, gap: 4 }, { row: 3, belt: true, dir: 1, v: 55 * sp, len: 4, gap: 6.5 },
      { row: 5, dir: -1, v: 110 * sp, len: 2, gap: 5, kind: 'fork' }, { row: 6, dir: 1, v: 70 * sp, len: 1, gap: 3.5, kind: 'jack' }, { row: 7, dir: -1, v: 140 * sp, len: 2, gap: 6, kind: 'cart' },
      { row: 8, dir: 1, v: 90 * sp, len: 3, gap: 7, kind: 'lift' }];
    for (const L of g.lanes) { L.items = []; for (let x = rnd(0, L.gap) * CW; x < W + CW * 6; x += (L.len + rnd(L.gap * .6, L.gap * 1.3)) * CW) L.items.push(x); }
  };
  g.filled = []; g.build(); g.reset();
  g.key = k => {
    if (g.ready || g.over || g.dead > 0) return;
    const m = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[k]; if (!m) return;
    g.px = Math.max(0, Math.min(COLS - 1, Math.round(g.fx / CW) + m[0])); g.fx = g.px * CW; g.py = Math.max(0, Math.min(ROWS - 1, g.py + m[1]));
    if (g.py < g.top) { g.top = g.py; g.score += 10; }
  };
  const die = q => { g.lives--; g.dead = 1.1; say(g, q); if (g.lives <= 0) end(g, 'THE COFFEE NEVER MADE IT'); };
  g.update = dt => {
    if (g.ready || g.over) return;
    for (const L of g.lanes) { const span = W + CW * 12; L.items = L.items.map(x => { let n = x + L.dir * L.v * dt; if (L.dir > 0 && n > W + CW * 2) n -= span; if (L.dir < 0 && n < -CW * (L.len + 2)) n += span; return n; }); }
    if (g.dead > 0) { g.dead -= dt; if (g.dead <= 0 && !g.over) g.reset(); return; }
    g.time -= dt; if (g.time <= 0) return die('The coffee went cold.');
    const L = g.lanes.find(l => l.row === g.py), x0 = g.fx + 10, x1 = g.fx + CW - 10;
    if (L && L.belt) {
      const on = L.items.some(x => x1 > x && x0 < x + L.len * CW);
      if (!on) return die(pick(BELT_QUIPS));
      g.fx += L.dir * L.v * dt; if (g.fx < -CW / 2 || g.fx > W - CW / 2) return die('Rode the belt right out of the building.');
    } else if (L) { if (L.items.some(x => x1 > x + 6 && x0 < x + L.len * CW - 6)) return die(pick(FORK_QUIPS)); }
    if (g.py === 0) {
      const col = Math.round(g.fx / CW);
      if (!DESKS.includes(col) || g.filled.includes(col)) return die(DESKS.includes(col) ? 'That desk already has a coffee.' : "That's the boss's chair.");
      g.filled.push(col); g.score += 50 + Math.ceil(g.time) * 2; say(g, pick(['Delivered. Hot, mostly.', 'Coffee secured.', 'Productivity +1.', 'The office thanks you.']));
      if (g.filled.length === DESKS.length) { g.level++; g.score += 200; g.filled = []; g.build(); say(g, 'Level ' + g.level + ': the forklifts heard about you.', 2.6); }
      g.reset();
    }
  };
  g.draw = () => {
    const y = r => TOP + r * CH;
    cx.fillStyle = P.card; cx.fillRect(0, TOP, W, H - TOP);
    // the office desks, the belts' pit, the floor, the break room
    cx.fillStyle = P.pn; cx.fillRect(0, y(0), W, CH);
    for (const c of DESKS) { cx.fillStyle = P.ln; cx.fillRect(c * CW + 4, y(0) + 6, CW - 8, CH - 12); cx.fillStyle = P.sk; cx.fillRect(c * CW + CW / 2 - 10, y(0) + 12, 20, 14); if (g.filled.includes(c)) mug(c * CW + CW / 2, y(0) + CH / 2 + 6, .7); }
    text('OFFICE', 6, y(0) + 10, 11, P.mut, 'left');
    cx.fillStyle = P.bg; cx.fillRect(0, y(1), W, CH * 3);
    for (let r = 1; r <= 3; r++) { cx.strokeStyle = P.ln; cx.setLineDash([8, 10]); cx.beginPath(); cx.moveTo(0, y(r) + CH / 2); cx.lineTo(W, y(r) + CH / 2); cx.stroke(); cx.setLineDash([]); }
    text('SCRAP BIN (do not fall in)', W - 8, y(1) + 8, 11, P.mut, 'right');
    cx.fillStyle = P.pn; cx.fillRect(0, y(4), W, CH); text('SAFE WALKWAY', W / 2, y(4) + CH / 2, 14, P.mut);
    for (let r = 5; r <= 8; r++) { cx.strokeStyle = P.or; cx.globalAlpha = .35; cx.setLineDash([16, 14]); cx.beginPath(); cx.moveTo(0, y(r)); cx.lineTo(W, y(r)); cx.stroke(); cx.setLineDash([]); cx.globalAlpha = 1; }
    cx.fillStyle = P.pn; cx.fillRect(0, y(9), W, CH); text('BREAK ROOM', 6, y(9) + 10, 11, P.mut, 'left');
    for (const L of g.lanes) for (const x of L.items) L.belt ? pallet(x, y(L.row), L.len) : vehicle(L.kind, x, y(L.row), L.len, L.dir);
    if (!(g.dead > 0 && Math.floor(g.dead * 10) % 2)) mug(g.fx + CW / 2, y(g.py) + CH / 2, 1);
    hud(g);
    // the coffee's warmth: a bar that drains
    cx.fillStyle = P.ln; cx.fillRect(W - 230, 10, 120, 14); cx.fillStyle = g.time > 10 ? P.or : P.rd; cx.fillRect(W - 230, 10, 120 * Math.max(0, g.time) / 30, 14); text('WARMTH', W - 236, 17, 12, P.mut, 'right');
    drawMsg(g);
  };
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
  const g = { id: 'gusset', title: 'FLAPPY GUSSET', howto: 'Space, Up or click to flap between the I-beams', score: 0, ready: true };
  g.y = H / 2; g.vy = 0; g.beams = []; g.t = 0; g.flap = 0; g.ground = 0;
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
  const g = { id: 'inbox', title: 'INBOX ASTEROIDS', howto: 'Left/Right to turn, Up to thrust, Space to reply (fire)', score: 0, lives: 3, wave: 0, ready: true };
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
  const g = { id: 'backlog', title: 'BACKLOG BREAKER', howto: 'Left/Right or the mouse to move, Space to launch', score: 0, lives: 3, level: 1, ready: true };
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
  const g = { id: 'pinball', title: 'NIGHT SHIFT PINBALL', howto: 'Left/Right (or Z and /) for the flippers, hold Space to pull the plunger', score: 0, lives: 3, ready: true };
  const R = 10, GR = 900;
  // the table: walls as line segments; a launch lane on the right
  const segs = [[40, 560, 40, 120], [40, 120, 120, 50], [120, 50, 640, 50], [640, 50, 720, 120], [720, 120, 720, 580], [680, 580, 680, 180], [680, 180, 640, 140],
    [40, 470, 200, 540], [640, 470, 480, 540], [110, 380, 110, 440], [110, 440, 190, 480], [570, 380, 570, 440], [570, 440, 490, 480]];
  const bumpers = [{ x: 260, y: 200, r: 30, label: 'LASER', pts: 100 }, { x: 420, y: 200, r: 30, label: 'WELDER', pts: 100 }, { x: 340, y: 300, r: 30, label: 'PRESS BRAKE', pts: 150 }, { x: 180, y: 290, r: 22, label: 'SAW', pts: 50 }, { x: 500, y: 290, r: 22, label: 'DRILL', pts: 50 }];
  const fl = [{ x: 200, y: 540, len: 110, side: 1, a: .5, rest: .5, up: -.45, w: 0 }, { x: 480, y: 540, len: 110, side: -1, a: .5, rest: .5, up: -.45, w: 0 }];
  g.serve = () => { g.ball = { x: 700, y: 560, vx: 0, vy: 0, inLane: true }; g.pull = 0; };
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
    if (b.inLane) { if (keys.action) g.pull = Math.min(1, g.pull + dt * 1.2); else if (g.pull > 0) { b.vy = -(600 + g.pull * 700); b.inLane = false; g.pull = 0; } b.y = 560 + g.pull * 20; return; }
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
    if (b.x < 670) b.left = true;
    if (!b.left && b.vy > 0 && b.x > 680 && b.y > 540) { b.inLane = true; b.vx = b.vy = 0; b.x = 700; return; }   // a weak launch rolls back: try again, no ball lost
    if (b.y > H + 20 || (b.x > 680 && b.y > 590)) { g.lives--; say(g, pick(['Drain. The forklift will get it.', 'Lost it in the scrap bin.', 'That ball clocked out early.', 'TILT? We do not do that here.']), 2.2); if (g.lives <= 0) end(g, 'LAST CALL'); else g.serve(); }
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

const GAMES = [
  { id: 'forklift', make: forklift, name: 'Forklift Crossing', pitch: 'Get a hot coffee from the break room to a desk, past forklifts, the golf cart and a conveyor belt that does not care.' },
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
    '<div class="gwait" id="gWait" hidden role="alert"><b id="gWho"></b><span id="gWhat"></span><div><button class="btn or" id="gAnswer">Answer now</button><button class="btn gh" id="gKeep">Keep playing</button></div></div></div>';
  document.body.appendChild(ov);
  cv = $('gCanvas'); cx = cv.getContext('2d');
  $('gClose').onclick = close; $('gMenu').onclick = menu;
  $('gKeep').onclick = () => { $('gWait').hidden = true; pending = null; paused = false; cv.focus(); };
  $('gAnswer').onclick = () => { const id = pending && pending.id; close(); if (id && window.fleetGo) window.fleetGo(id, 'reply'); };
  $('gList').addEventListener('click', e => { const b = e.target.closest('[data-game]'); if (b) play(b.dataset.game); });
  cv.addEventListener('pointermove', e => { if (game && game.pointer) { const r = cv.getBoundingClientRect(); game.pointer((e.clientX - r.left) * W / r.width); } });
  cv.addEventListener('pointerdown', () => { if (!game) return; if (game.ready || game.over) start(); else game.key('action', true); });
}
function menu() {
  stop(); game = null; $('gPlay').hidden = true; $('gList').hidden = false; $('gMenu').hidden = true;
  $('gList').innerHTML = GAMES.map(x => '<button class="gcard" data-game="' + x.id + '"><b>' + x.name + '</b><span>' + x.pitch + '</span><em>Best: ' + (best[x.id] || 0) + '</em></button>').join('');
  const first = $('gList').querySelector('button'); if (first) first.focus();
}
function play(id) {
  const G = GAMES.find(x => x.id === id); if (!G) return;
  P = palette(); game = G.make(); $('gList').hidden = true; $('gPlay').hidden = false; $('gMenu').hidden = false; $('gWait').hidden = true; paused = false;
  cv.setAttribute('aria-label', G.name + '. ' + game.howto + '. Space to start, P to pause, Esc to close.');
  cv.focus(); loop();
}
function start() { if (!game) return; const id = game.id; if (game.over) { game = GAMES.find(x => x.id === id).make(); } game.ready = false; }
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
  if (!game || !$('gWait').hidden || document.activeElement !== cv) return;
  if (e.key === 'p' || e.key === 'P') { paused = !paused; return; }
  const k = KEYMAP[e.key]; if (!k) return; e.preventDefault();
  if (k === 'action' && (game.ready || game.over)) return start();
  if (!keys[k] && !paused) game.key(k, true);
  keys[k] = true;
});
addEventListener('keyup', e => { const k = KEYMAP[e.key]; if (k) keys[k] = false; });
window.FleetGames = { open, close, watch, state: () => ({ open: !!(ov && !ov.hidden), game: game && game.id, paused, score: game ? game.score : 0, over: !!(game && game.over), ready: !!(game && game.ready) }), _game: () => game };
})();
