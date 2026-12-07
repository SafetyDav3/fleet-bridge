// Fleet on your phone: the projects your Claude sessions report, the questions waiting on you, and one tap to answer.
// It reads and writes the same status repo as the desktop app, straight from the phone to api.github.com. Nothing else
// is contacted (the page's content policy allows only that host). The GitHub token is kept on this phone only, in the
// browser's own storage, encrypted with a key the page can use but never read out.
(() => {
'use strict';
const VERSION = '2.0.0';
const core = window.FleetCore;
const $ = id => document.getElementById(id);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STALE = 45 * 60000, DOWN = 120 * 60000, FADE = 20 * 60000, POLL = 20000, UNDO = 5000;

// ---------- storage: IndexedDB, the token encrypted with a key that cannot be exported ----------
let dbp = null;
const db = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('fleet-phone', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
const kv = (mode, fn) => db().then(d => new Promise((res, rej) => { const q = fn(d.transaction('kv', mode).objectStore('kv')); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }));
const kvGet = k => kv('readonly', s => s.get(k)), kvSet = (k, v) => kv('readwrite', s => s.put(v, k)), kvDel = k => kv('readwrite', s => s.delete(k));
async function cryptoKey() {
  let k = await kvGet('key');
  if (!k) { k = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); await kvSet('key', k); }
  return k;
}
async function saveToken(t) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await cryptoKey(), new TextEncoder().encode(t));
  await kvSet('tok', { iv, ct });
}
async function loadToken() {
  const v = await kvGet('tok'); if (!v) return '';
  try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: v.iv }, await cryptoKey(), v.ct)); } catch { return ''; }
}

// ---------- GitHub ----------
let token = '', repo = '', sent = {}, drafts = {}, pend = {}, showDone = false;
let projects = [], shas = {}, docs = {}, feed = { ok: false, error: '', at: 0 }, polling = null, lastHTML = '';
async function gh(path, o = {}, tok = token, rp = repo) {
  const r = await fetch('https://api.github.com/repos/' + rp + '/' + path, {
    method: o.method || 'GET', cache: 'no-cache', referrerPolicy: 'no-referrer',
    headers: { Authorization: 'Bearer ' + tok, Accept: o.raw ? 'application/vnd.github.raw' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(o.body ? { 'Content-Type': 'application/json' } : {}) },
    body: o.body ? JSON.stringify(o.body) : undefined,
  });
  if (!r.ok) { const e = new Error('GitHub answered ' + r.status); e.status = r.status; throw e; }
  return o.raw ? r.text() : r.json();
}
const why = e => e.status === 401 ? 'GitHub refused the sign-in. Make a new token in Settings.' : e.status === 403 ? 'GitHub refused: the token cannot read this repo, or it is rate-limited.'
  : e.status === 404 ? 'Status repo not found, or the token cannot see it.' : 'Cannot reach GitHub right now.';
async function poll() {
  if (!token || !repo) return render();
  if (polling) return polling;
  polling = (async () => {
    try {
      const list = (await gh('contents/status?ref=main')).filter(f => /\.json$/i.test(f.name));
      const next = {};
      const out = await Promise.all(list.map(async f => {
        next[f.name] = f.sha;
        if (docs[f.name] && shas[f.name] === f.sha) return docs[f.name];
        try {
          const d = JSON.parse(await gh('contents/status/' + encodeURIComponent(f.name) + '?ref=main', { raw: true }));
          if (!d || typeof d !== 'object') return null;
          d.id = String(d.id || f.name.replace(/\.json$/i, '')); docs[f.name] = d; return d;
        } catch { return docs[f.name] || null; }
      }));
      shas = next; projects = out.filter(Boolean); feed = { ok: true, error: '', at: Date.now() };
    } catch (e) { feed = { ok: false, error: why(e), at: feed.at }; }
    polling = null; render();
  })();
  return polling;
}
async function sendReply(p, text, key) {
  let opt = null;
  if (key) { const d = core.cleanDecision(p.decision); opt = d && d.options.find(o => o.key === key); if (!opt) throw new Error('That choice is no longer on offer: the question has changed.'); }
  if (!/^[a-z0-9-]{1,60}$/.test(p.id)) throw new Error('This project\'s id has characters Fleet cannot reply to.');
  const msg = { text: opt ? core.choiceText(opt) + (text ? '. ' + text : '') : text, at: new Date().toISOString(), ...(opt ? { choice: opt.key } : {}) };
  const where = 'contents/replies/' + p.id + '.json';
  for (let attempt = 0; ; attempt++) {
    let cur = null; try { cur = await gh(where + '?ref=main'); } catch (e) { if (e.status !== 404) throw new Error(why(e)); }
    let prev = null; try { prev = cur && cur.content ? JSON.parse(core.fromBase64(cur.content)) : null; } catch {}
    const rec = core.replyRecord(prev, p, msg, 'Fleet phone');
    try {
      await gh(where, { method: 'PUT', body: { message: 'reply: ' + p.id + ' (from Fleet phone)', content: core.toBase64(JSON.stringify(rec, null, 2) + '\n'), branch: 'main', ...(cur && cur.sha ? { sha: cur.sha } : {}) } });
      break;
    } catch (e) { if (attempt || ![409, 422].includes(e.status)) throw new Error(why(e)); }   // changed under us: read again once
  }
  (sent[p.id] = sent[p.id] || []).push(msg); sent[p.id] = sent[p.id].slice(-10);
  kvSet('sent', sent).catch(() => {});
  return msg;
}

// ---------- helpers ----------
const hm = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const ago = ms => { const m = Math.round(ms / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min ago'; };
const isWaiting = p => !!(p.waiting && String(p.waiting).trim());
const isDone = p => p.done === true;
const link = p => { const t = Date.parse(p.updated); if (!t) return 'd'; const a = Date.now() - t; return a > DOWN ? 'd' : a > STALE ? 's' : ''; };
const chatOf = p => (typeof p.chat === 'string' && /^https:\/\/claude\.ai\//.test(p.chat) ? p.chat : '');
const route = () => { let h = ''; try { h = decodeURIComponent(location.hash.slice(1)); } catch {} return h; };
const go = h => { location.hash = h ? encodeURIComponent(h).replace(/%3D/g, '=').replace(/%2F/g, '/') : ''; };
function lastChoice(p) {
  const seen = Date.parse(p.reply_seen) || 0, l = (sent[p.id] || []).filter(x => x.choice).pop();
  return l ? { key: l.choice, read: seen >= Date.parse(l.at) } : null;
}
function etaHTML(p) {
  const e = Date.parse(p.eta); if (!e || isDone(p)) return '';
  return '<span class="eta" data-eta="' + e + '"></span>';
}
function toast(t) { const old = document.querySelector('.toast'); if (old) old.remove(); const d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 3500); }

// ---------- views ----------
function decisionHTML(p, big) {
  const d = core.cleanDecision(p.decision); if (!d) return '';
  const pd = pend[p.id], lc = lastChoice(p);
  if (pd) return '<div class="pend" data-dec="' + esc(p.id) + '" role="status"><span>Sending <b>' + esc(pd.key + ': ' + pd.label) + '</b> in <i data-cd="' + pd.until + '">5</i> s</span><button class="btn gh" data-undo>Undo</button></div>';
  return '<div class="opts" data-dec="' + esc(p.id) + '" role="group" aria-label="' + esc(d.q || 'Choose one') + '">' +
    d.options.map(o => '<button class="opt' + (o.recommended ? ' rec' : '') + (lc && lc.key === o.key ? ' picked' : '') + '" data-opt="' + esc(o.key) + '"' + (lc && lc.key === o.key ? ' aria-pressed="true"' : '') + '><b>' + esc(o.key) + '</b><span>' + esc(o.label) +
      (o.recommended ? '<em>Recommended</em>' : '') + (big && o.detail ? '<small>' + esc(o.detail) + '</small>' : '') + '</span></button>').join('') + '</div>' +
    (lc ? '<p class="sub">' + (lc.read ? '<span class="ok">✓ Claude has your choice: ' + esc(lc.key) + '.</span>' : 'Sent: ' + esc(lc.key) + '. Tap another to change it.') + '</p>' : '');
}
function waitCard(p) {
  const d = core.cleanDecision(p.decision);
  return '<div class="card w"><h3>' + esc(p.name || p.id) + '</h3><div class="q">' + esc((d && d.q) || p.waiting) + '</div>' +
    (d && d.q && d.q !== p.waiting ? '<div class="sub">' + esc(p.waiting) + '</div>' : '') +
    decisionHTML(p, false) +
    '<div class="row"><button class="btn gh" data-open="' + esc(p.id) + '">' + (d ? 'Details or a note' : 'Reply') + '</button><span class="sub">' + esc(p.listening ? 'Claude checks for your answer' + (Date.parse(p.next_check) ? ' at ' + hm(Date.parse(p.next_check)) : '') + '.' : 'Asked ' + ago(Date.now() - (Date.parse(p.updated) || Date.now())) + '.') + '</span></div></div>';
}
function item(p) {
  const l = link(p), pct = Math.max(0, Math.min(100, Number(p.pct) || 0));
  return '<button class="it" data-open="' + esc(p.id) + '"><i class="dot' + (l ? ' ' + l : '') + '" aria-hidden="true"></i><span class="nm"><b>' + esc(p.name || p.id) + '</b><span>' +
    esc(l === 'd' ? 'No report for over 2 hours' : l === 's' ? 'No report for a while · ' + (p.step || '') : p.step || 'Standing by') + '</span>' +
    (isDone(p) ? '' : '<span class="bar"><i style="width:' + pct + '%"></i></span>') + '</span>' + (isDone(p) ? '<span class="sub">Done</span>' : etaHTML(p)) + '</button>';
}
function home() {
  if (!token || !repo) return setupHTML(true);
  let h = '';
  return h + feedNote() + lists();
}
// when GitHub cannot be read: say why, with the two ways out, on every screen
function feedNote() {
  return !feed.ok && feed.error ? '<div class="note"><b>Fleet cannot see your projects right now.</b>' + esc(feed.error) + (feed.at ? ' Showing the reports from ' + hm(feed.at) + '.' : '') + '<div class="row"><button class="btn" data-retry>Try again</button><button class="btn gh" data-go="settings">Settings</button></div></div>' : '';
}
function lists() {
  let h = '';
  const now = Date.now();
  const live = projects.filter(p => !(isDone(p) && now - (Date.parse(p.updated) || 0) > FADE) || showDone);
  const wait = live.filter(isWaiting), work = live.filter(p => !isWaiting(p) && !isDone(p)), done = projects.filter(isDone);
  const byName = (a, b) => String(a.name || a.id).localeCompare(String(b.name || b.id));
  h += '<h2>Waiting on you' + (wait.length ? ' (' + wait.length + ')' : '') + '</h2>' + (wait.length ? wait.sort(byName).map(waitCard).join('') : '<p class="empty">Nothing is waiting on you.</p>');
  h += '<h2>Working</h2>' + (work.length ? '<div class="list">' + work.sort(byName).map(item).join('') + '</div>' : '<p class="empty">' + (feed.at ? 'No project is working right now.' : 'Checking…') + '</p>');
  if (done.length) h += '<h2>Finished</h2><button class="btn gh" data-done>' + (showDone ? 'Hide' : 'Show') + ' ' + done.length + ' finished</button>' + (showDone ? '<div class="list">' + done.sort(byName).map(item).join('') + '</div>' : '');
  return h;
}
function detail(id) {
  const p = projects.find(x => x.id === id);
  if (!p) return '<p class="empty">' + (feed.at ? 'No project called ' + esc(id) + ' is reporting.' : 'Checking…') + '</p><button class="btn gh" data-go="">All projects</button>';
  const w = isWaiting(p), d = w && core.cleanDecision(p.decision), seen = Date.parse(p.reply_seen) || 0, mine = (sent[p.id] || []).slice().reverse(), chat = chatOf(p);
  const st = Array.isArray(p.stages) ? p.stages : [];
  return '<button class="btn gh" data-go="">← All projects</button>' + feedNote() +
    '<div class="card' + (w ? ' w' : '') + '"><h2 class="ch">' + esc(p.name || p.id) + (p.building ? ' · ' + esc(p.building) : '') + '</h2><div class="q">' + esc(p.step || 'Standing by') + '</div>' +
    '<div class="sub">' + (isDone(p) ? 'Finished' : (Number(p.pct) || 0) + '% · ' + (Date.parse(p.eta) ? 'ETA ' + hm(Date.parse(p.eta)) + ' (' + etaHTML(p) + ')' : 'No ETA')) + ' · last report ' + esc(ago(Date.now() - (Date.parse(p.updated) || Date.now()))) + '</div>' +
    (w ? '<div class="q" style="margin-top:12px">⏸ ' + esc((d && d.q) || p.waiting) + '</div>' + (d && d.q !== p.waiting ? '<div class="sub">' + esc(p.waiting) + '</div>' : '') + decisionHTML(p, true) : '') +
    '<textarea id="rtxt" placeholder="' + (d ? 'Or answer in your own words' : 'Your answer or new instructions for Claude') + '" aria-label="Message to Claude"></textarea>' +
    '<div class="row"><button class="btn or" data-send>Send to Claude</button>' + (chat ? '<a class="btn gh" style="display:inline-flex;align-items:center;text-decoration:none" href="' + esc(chat) + '" rel="noreferrer">Open the chat</a>' : '') + '</div>' +
    '<p class="sub">' + (w ? (p.listening ? 'Claude is waiting and checks for your answer' + (Date.parse(p.next_check) ? ' next at ' + hm(Date.parse(p.next_check)) : '') + '.' : 'Claude has stopped and is not checking for replies: send it, then open the chat.') : isDone(p) ? 'This work is finished.' : 'Claude is working and reads your message at its next step.') + '</p></div>' +
    (mine.length ? '<h2>Sent from this phone</h2><ul class="sent">' + mine.map(m => '<li><span>' + esc(hm(Date.parse(m.at))) + '</span>' + esc(m.text) + (seen >= Date.parse(m.at) ? ' <b class="ok">✓ Claude has it</b>' : '') + '</li>').join('') + '</ul>' : '') +
    '<h2>Log</h2><div class="log">' + esc(p.log || 'No entries.') + '</div>' + (p.next ? '<p><b>Next:</b> ' + esc(p.next) + '</p>' : '') +
    (st.length ? '<h2>Stages</h2><ol class="stg">' + st.map(s => '<li class="' + (s.state === 'done' ? 'dn' : s.state === 'now' ? 'nw' : '') + '">' + esc(s.name) + '</li>').join('') + '</ol>' : '');
}
function setupHTML(first) {
  const pre = (route().match(/^setup=(.+)$/) || [])[1] || repo;
  return (first ? '<h2>Welcome to Fleet</h2><p>See your Claude projects and answer their questions from your phone. Fleet needs to know where your projects report, and a GitHub token that can read and write there.</p>' : '<button class="btn gh" data-go="">← All projects</button><h2>Settings</h2>') +
    '<label for="repo">Status repo<small>owner/name, the same as in Fleet\'s Options on your PC</small></label><input type="text" id="repo" autocomplete="off" autocapitalize="off" spellcheck="false" value="' + esc(pre) + '" placeholder="owner/name">' +
    '<label for="tok">GitHub token' + (token ? ' (saved; paste a new one to replace it)' : '') + '<small>A fine-grained token for that one repo, with Contents: Read and write. ' +
    '<a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">Make one on GitHub</a>: Repository access: Only select repositories, pick the status repo; Permissions: Contents, Read and write.</small></label>' +
    '<input type="password" id="tok" autocomplete="off" spellcheck="false" placeholder="github_pat_…">' +
    '<div class="row"><button class="btn or" data-save>Save and check</button>' + (token ? '<button class="btn gh" data-forget>Forget the token</button>' : '') + '</div><p class="sub" id="setMsg" role="status"></p>' +
    '<p class="sub">The token stays on this phone, encrypted in this browser\'s storage, and goes only to api.github.com. Use a token that can reach only the status repo.</p>';
}
function render() {
  const r = route();
  $('sub').textContent = !token ? 'Set up' : feed.ok ? (projects.filter(isWaiting).length ? projects.filter(isWaiting).length + ' waiting on you' : 'All quiet') + ' · checked ' + hm(feed.at) : feed.at ? 'Link down' : 'Checking…';
  document.title = (projects.filter(isWaiting).length ? '(' + projects.filter(isWaiting).length + ') ' : '') + 'Fleet';
  const html = r === 'settings' || /^setup=/.test(r) ? setupHTML(!token) : r ? detail(r) : home();
  if (html === lastHTML) return tick();
  const ta = $('rtxt'), had = ta && document.activeElement === ta, pos = ta && [ta.selectionStart, ta.selectionEnd];
  const inSetup = document.activeElement && ['repo', 'tok'].includes(document.activeElement.id);
  if (inSetup) return;   // never redraw under someone typing their token
  lastHTML = html; $('main').innerHTML = html;
  const nt = $('rtxt'); if (nt) { nt.value = drafts[r] || ''; if (had) { nt.focus(); nt.setSelectionRange(pos[0], pos[1]); } }
  tick();
}
function tick() {
  document.querySelectorAll('[data-cd]').forEach(e => { e.textContent = String(Math.max(0, Math.ceil((Number(e.dataset.cd) - Date.now()) / 1000))); });
  document.querySelectorAll('.eta[data-eta]').forEach(e => {
    let x = Math.round((Number(e.dataset.eta) - Date.now()) / 60000); const late = x < 0; x = Math.abs(x);
    e.textContent = (late ? 'Late ' : '') + (x >= 60 ? Math.floor(x / 60) + ' h ' + (x % 60) + ' m' : x + ' min'); e.classList.toggle('late', late);
  });
}

// ---------- actions ----------
function choose(id, key) {
  const p = projects.find(x => x.id === id), d = p && core.cleanDecision(p.decision), o = d && d.options.find(x => x.key === key); if (!o) return;
  if (pend[id]) clearTimeout(pend[id].timer);
  pend[id] = { key: o.key, label: o.label, until: Date.now() + UNDO, timer: setTimeout(() => commit(id), UNDO) };
  if (navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(15);
  render();
}
async function commit(id) {
  const pd = pend[id]; if (!pd) return; delete pend[id];
  const p = projects.find(x => x.id === id);
  try { await sendReply(p, '', pd.key); toast('Sent ' + pd.key + ': ' + pd.label + '. Claude picks it up at its next check.'); }
  catch (e) { toast('Not sent: ' + e.message); }
  render();
}
document.addEventListener('click', async e => {
  const b = e.target.closest('button,[data-go]'); if (!b) return;
  const box = b.closest('[data-dec]');
  if (box && b.hasAttribute('data-opt')) return choose(box.dataset.dec, b.dataset.opt);
  if (box && b.hasAttribute('data-undo')) { const pd = pend[box.dataset.dec]; if (pd) { clearTimeout(pd.timer); delete pend[box.dataset.dec]; render(); } return; }
  if (b.dataset.open) return go(b.dataset.open);
  if (b.hasAttribute('data-go')) return go(b.dataset.go);
  if (b.hasAttribute('data-retry')) return poll();
  if (b.hasAttribute('data-done')) { showDone = !showDone; return render(); }
  if (b.hasAttribute('data-send')) {
    const id = route(), p = projects.find(x => x.id === id), t = ($('rtxt').value || '').trim().slice(0, 4000);
    if (!p) return; if (!t) { toast('Type a message first.'); return $('rtxt').focus(); }
    b.disabled = true; b.textContent = 'Sending…';
    try { await sendReply(p, t); drafts[id] = ''; $('rtxt').value = ''; toast('Sent. Claude reads it at its next check.'); } catch (err) { toast('Not sent: ' + err.message); }
    b.disabled = false; b.textContent = 'Send to Claude'; lastHTML = ''; render(); return;
  }
  if (b.hasAttribute('data-save')) {
    const rp = $('repo').value.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/+$/, ''), t = $('tok').value.trim() || token, msg = $('setMsg');
    if (!/^[\w.-]+\/[\w.-]+$/.test(rp)) { msg.textContent = 'The status repo looks like owner/name.'; return; }
    if (!/^(gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,}$/.test(t)) { msg.textContent = 'That does not look like a GitHub token.'; return; }
    msg.textContent = 'Checking with GitHub…';
    try { await gh('contents/status?ref=main', {}, t, rp); } catch (err) { msg.textContent = why(err); return; }
    try { await saveToken(t); await kvSet('cfg', { repo: rp }); } catch { msg.textContent = 'This browser would not store it. Private browsing?'; return; }
    token = t; repo = rp; $('tok').value = ''; docs = {}; shas = {}; projects = []; document.activeElement.blur();
    toast('Signed in. Fleet is watching ' + rp + '.'); go(''); return poll();
  }
  if (b.hasAttribute('data-forget')) { await kvDel('tok'); token = ''; projects = []; feed = { ok: false, error: '', at: 0 }; toast('The token is gone from this phone.'); lastHTML = ''; return render(); }
});
document.addEventListener('input', e => { if (e.target.id === 'rtxt') drafts[route()] = e.target.value; });
$('refresh').onclick = () => { poll(); toast('Checking…'); };
$('setBtn').onclick = () => go('settings');
addEventListener('hashchange', () => { lastHTML = ''; render(); scrollTo(0, 0); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
setInterval(() => { if (!document.hidden) poll(); }, POLL);
setInterval(tick, 1000);
$('foot').textContent = 'Fleet phone ' + VERSION + ' · your token stays on this phone';

(async () => {
  try { const c = await kvGet('cfg'); repo = (c && c.repo) || ''; token = await loadToken(); sent = (await kvGet('sent')) || {}; } catch {}
  render(); poll();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
})();
