// Fleet bridge status: a Windows tray app that shows live status of every running Claude project.
// Status comes from status/*.json in a private GitHub repo, and from the Google Drive folder "Fleet status" synced to this PC.
const { app, BrowserWindow, Tray, Menu, Notification, ipcMain, nativeImage, shell, safeStorage, net, screen, clipboard } = require('electron');
const { execFile, spawn } = require('child_process');
const crypto = require('crypto');
const os = require('os');
const path = require('path');
const fs = require('fs');
// The reply and decision rules live in docs/fleet-core.js, shared with the phone app, so the two always agree.
const core = require('./docs/fleet-core.js');

const DEFAULTS = {
  repo: '',            // your status repo, owner/name (private is fine); set it in Options
  driveFolder: '',      // '' = find "<drive>:\\My Drive\\Fleet status" automatically
  closeToTray: true,
  startWithWindows: true,
  startHidden: false,
  alwaysOnTop: false,
  notifications: true,
  sound: true,          // play an alert sound when a project starts waiting on you
  soundName: 'console', // console | hail | sensor
  volume: 50,           // 0-100
  remindMinutes: 10,    // sound again while an alert is still open; 0 = once only
  quietOn: false,       // no alert sound between quietFrom and quietTo (notifications still show, silently)
  quietFrom: '21:00',
  quietTo: '06:00',
  doneChime: false,     // a softer sound and a notification when a project finishes
  pushTopic: '',        // ntfy topic for phone alerts; '' = off
  pushServer: 'https://ntfy.sh',
  pushAfterMinutes: 10, // send to the phone once an alert has been open this long
  pushDetail: false,    // include the request text and chat link in the phone alert
  pushOpens: 'phone',   // a tap on a phone alert opens: 'phone' = the Fleet phone app at that project, 'chat' = the chat
  phoneUrl: 'https://safetydav3.github.io/fleet-bridge/',   // the phone app (docs/ in this repo, on GitHub Pages)
  checkUpdates: true,   // look for a newer installer in the repo's releases
  autoCheck: true,      // ask a project's Claude once for a fresh status when the project goes stale
  phoneCopy: true,
  pushAnswer: true,
  lightUrl: '',         // an andon light on the desk: Fleet calls this address with {state} (red, yellow, green, blue, off) when it changes
  speak: false,         // read alerts aloud in the theme's voice     // the phone notification for a decision carries its choices as buttons      // copy Fleet Link posts to the status repo so the phone app sees them
  summaryOn: true,      // a short summary of the day at summaryAt: what finished, what waits on you, what is still at work
  summaryAt: '17:00',
  openChatIn: 'app',    // 'app' = the Claude desktop app when it is installed, 'browser' = the default browser
  pollSeconds: 20,
  staleMinutes: 45,
  downMinutes: 120,
  fadeMinutes: 20,
  theme: 'bridge',       // bridge | cockpit | mission | andon | minimal
  color: 'classic',     // one of the theme's colours (THEMES)
  view: 'consoles',
  dense: false,         // Compact: one line per console
  motion: true,
};
// Five themes, each its own layout, each with its own colours; the first colour is the theme's default.
const THEMES = { bridge: ['classic', 'deep', 'redalert', 'daylight'], cockpit: ['rosso', 'blue', 'green', 'amber'], mission: ['green', 'amber', 'white'], andon: ['dark', 'light'], minimal: ['dark', 'light'] };
const OLD_THEMES = { deep: ['bridge', 'deep'], daylight: ['bridge', 'daylight'], supercar: ['cockpit', 'rosso'], minimal: ['minimal', 'dark'] };   // before 2.1
function fixTheme(t) {
  if (OLD_THEMES[t.theme] && !(t.theme === 'minimal' && THEMES.minimal.includes(t.color))) [t.theme, t.color] = OLD_THEMES[t.theme];
  if (!THEMES[t.theme]) t.theme = 'bridge';
  if (!THEMES[t.theme].includes(t.color)) t.color = THEMES[t.theme][0];
  return t;
}
let acked = {};       // id -> the waiting text that was acknowledged (alert X'd)
let snoozed = {};     // id -> { text, until }: an alert hidden for a while; it comes back as a new alert
let history = {};     // id -> the last 20 reports (time, step, pct, waiting, live)
let bounds = null;    // the main window's last size and position
let power = null;     // { until, since, source }: Claude usage ran out; the fleet holds until `until` (ms)
let powerHintSeen = ''; // the quiet spell the user already answered "not now" to
let marked = {};      // id -> the `updated` value you marked complete on this PC; a newer report clears it
let pinned = {};      // id -> true: kept at the top, under anything waiting on you
let summarySent = ''; // the day (YYYY-MM-DD, local) the daily summary last went out
let summary = null;   // { day, at, text, finished, waiting, running }: the last summary, shown in the Today view
let dismissed = {};   // id -> the `updated` value that was dismissed; shows again on a newer report
let BUILD = { version: '', build: 'dev', commit: '', date: '' };

let win = null, optWin = null, tray = null, quitting = false;
let settings = { ...DEFAULTS };
let projects = [];          // latest parsed status docs
let shas = {};              // file name -> sha, to fetch only what changed
let replyShas = {};         // reply file name -> sha already merged into Fleet Link
let feed = { ok: false, error: 'Connecting…', at: 0 };
let seenWaiting = null;
let lastChime = 0;          // when the alert sound last played
const SOUNDS = ['console', 'hail', 'sensor'];
const ZERO_OK = ['volume', 'remindMinutes'];   // numbers where 0 is a real choice, not "use the default"
let pollTimer = null, polling = false;
let notes = new Set();      // live notifications: kept so Windows can still call their click handler
let firstSeen = {}, pushed = {};   // alert key -> when it was first seen / whether it went to the phone
let seenDone = null;
let justUpdated = null;   // { from, to } for one start after an update: the window says so once
let update = null, lastUpdateCheck = 0, lastSent = '', trayState = '';
const isClock = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v));

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
let replies = {};
function loadSettings() {
  let raw = {};
  try { raw = JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch {}
  dismissed = raw.dismissed && typeof raw.dismissed === 'object' ? raw.dismissed : {};
  marked = raw.marked && typeof raw.marked === 'object' ? raw.marked : {};
  pinned = raw.pinned && typeof raw.pinned === 'object' ? raw.pinned : {};
  summarySent = String(raw.summarySent || ''); summary = raw.summary && typeof raw.summary === 'object' ? raw.summary : null;
  acked = raw.acked && typeof raw.acked === 'object' ? raw.acked : {};
  snoozed = raw.snoozed && typeof raw.snoozed === 'object' ? raw.snoozed : {};
  replies = raw.replies && typeof raw.replies === 'object' ? raw.replies : {};
  bounds = raw.bounds && typeof raw.bounds === 'object' ? raw.bounds : null;
  power = raw.power && Number(raw.power.until) > Date.now() ? raw.power : null;
  powerHintSeen = String(raw.powerHintSeen || '');
  delete raw.dismissed; delete raw.marked; delete raw.pinned; delete raw.summarySent; delete raw.summary; delete raw.replies; delete raw.acked; delete raw.snoozed; delete raw.bounds; delete raw.power; delete raw.powerHintSeen;
  try { history = JSON.parse(fs.readFileSync(historyFile(), 'utf8')) || {}; } catch { history = {}; }
  settings = fixTheme({ ...DEFAULTS, ...raw });
  if (!SOUNDS.includes(settings.soundName)) settings.soundName = DEFAULTS.soundName;
  try { BUILD = { ...BUILD, ...JSON.parse(fs.readFileSync(path.join(__dirname, 'build.json'), 'utf8')) }; } catch {}
  BUILD.version = app.getVersion();
}
// Write the whole file next to the old one, then swap it in: a crash half-way through leaves the old file whole,
// instead of an empty settings file that would forget the status repo and every closed alert.
function writeSafe(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  try { fs.writeFileSync(tmp, text); fs.renameSync(tmp, file); }
  catch { try { fs.unlinkSync(tmp); } catch {} fs.writeFileSync(file, text); }   // a locked file (antivirus): write in place
}
function saveSettings() {
  writeSafe(settingsFile(), JSON.stringify({ ...settings, dismissed, marked, pinned, acked, snoozed, replies, bounds, power, powerHintSeen, summarySent, summary }, null, 2));
}
const historyFile = () => path.join(app.getPath('userData'), 'history.json');
let historyTimer = null;
function saveHistory() { clearTimeout(historyTimer); historyTimer = setTimeout(() => { try { writeSafe(historyFile(), JSON.stringify(history)); } catch {} }, 2000); }
// ---------- ETAs you can trust: the book of what each project promised and when it really finished ----------
const etaFile = () => path.join(app.getPath('userData'), 'etabook.json');
let etaBook = core.etaNewBook(), etaTimer = null, etaSeeded = false;
try { const b = JSON.parse(fs.readFileSync(etaFile(), 'utf8')); if (b && Array.isArray(b.done)) etaBook = { open: b.open || {}, done: b.done }; } catch {}
function saveEta() { clearTimeout(etaTimer); etaTimer = setTimeout(() => { try { writeSafe(etaFile(), JSON.stringify(etaBook)); } catch {} }, 2000); }
// Jobs finished before this PC kept a book: the status repo can carry them (etabook.json at its root), read once a run.
function seedEta(remote) {
  let n = 0;
  for (const d of (remote && Array.isArray(remote.done) ? remote.done : [])) {
    if (!d || !d.id || !(d.ratio > 0) || !d.end) continue;
    if (etaBook.done.some(x => x.id === d.id && x.end === d.end)) continue;
    etaBook.done.push({ id: String(d.id), key: String(d.key || ''), start: Number(d.start) || 0, end: Number(d.end), ratio: Math.min(20, Math.max(0.05, Number(d.ratio))), n: Number(d.n) || 1, promised: Number(d.promised) || 0, took: Number(d.took) || 0 }); n++;
  }
  if (n) { etaBook.done.sort((a, b) => a.end - b.end); saveEta(); }
  return n;
}
// What the window needs per project: how its ETAs usually land, and when the ETA it shows now was first given.
function etaInfo() {
  const out = {};
  for (const p of projects) {
    const st = core.etaStats(etaBook, p.id); if (!st) continue;
    const o = etaBook.open[p.id], eta = Date.parse(p.eta);
    const pr = o && o.promises.slice().reverse().find(x => x[1] === eta);
    out[p.id] = { ...st, given: pr ? pr[0] : Date.parse(p.updated) || 0, jobs: etaBook.done.filter(d => d.id === p.id).slice(-8) };
  }
  return out;
}
function recordHistory() {
  let changed = false;
  for (const p of projects) {
    const h = history[p.id] || (history[p.id] = []), last = h[h.length - 1];
    if (!p.updated || (last && last.at === p.updated)) continue;
    try { if (core.etaTrack(etaBook, p) || true) saveEta(); } catch {}
    h.push({ at: p.updated, step: String(p.step || '').slice(0, 160), pct: p.pct == null ? null : Number(p.pct) || 0, ...(p.eta ? { eta: String(p.eta).slice(0, 40) } : {}),
      waiting: String(p.waiting || '').slice(0, 160), live: String(p.live || '').slice(0, 60), ...(p.done === true ? { done: true } : {}) });
    if (h.length > 80) h.splice(0, h.length - 80);   // enough for a busy day in the Today view, still a few KB
    changed = true;
  }
  for (const id of Object.keys(history)) if (!projects.some(p => p.id === id) && !(history[id] || []).some(e => Date.now() - Date.parse(e.at) < 7 * 864e5)) { delete history[id]; changed = true; }
  if (changed) saveHistory();
}
function prune() {
  if (!feed.ok) return;
  const ids = new Set(projects.map(p => p.id)); let n = 0;
  for (const m of [acked, dismissed, snoozed, marked]) for (const id of Object.keys(m)) if (!ids.has(id)) { delete m[id]; n++; }
  if (n) saveSettings();
}
function applySettings() {
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: !!settings.startWithWindows, args: ['--hidden'] });
  if (win) win.setAlwaysOnTop(!!settings.alwaysOnTop);
  restartPolling();
  sendStatus();
}

// ---------- GitHub feed via gh ----------
// gh.exe may not be on the PATH this app inherited (per-user installs add PATH later), so look in the usual places.
function ghPath() {
  const env = process.env, cands = [
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs', 'GitHub CLI', 'gh.exe'),
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs', 'GitHub CLI', 'bin', 'gh.exe'),
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links', 'gh.exe'),
    env.ProgramFiles && path.join(env.ProgramFiles, 'GitHub CLI', 'gh.exe'),
    env['ProgramFiles(x86)'] && path.join(env['ProgramFiles(x86)'], 'GitHub CLI', 'gh.exe'),
  ].filter(Boolean);
  for (const c of cands) { try { if (fs.existsSync(c)) return c; } catch {} }
  return 'gh';
}
function gh(args) {
  return new Promise((resolve, reject) => {
    execFile(ghPath(), args, { windowsHide: true, maxBuffer: 8 * 1024 * 1024, timeout: 30000 }, (err, out, errOut) => {
      if (err) reject(new Error((errOut || err.message || '').trim().split('\n')[0]));
      else resolve(out);
    });
  });
}

// ---------- GitHub token: read once from gh, keep it encrypted with Windows DPAPI ----------
let token = '', signIn = '';
const tokenFile = () => path.join(app.getPath('userData'), 'gh-token.bin');
async function getToken(force) {
  if (token && !force) return token;
  if (!force) {
    try {
      if (await encryptionOK()) { const b = fs.readFileSync(tokenFile()); token = String(safeStorage.decryptStringAsync ? (await safeStorage.decryptStringAsync(b)).result : safeStorage.decryptString(b)).trim(); signIn = signIn || 'saved sign-in'; }
    } catch { token = ''; }
    if (token) return token;
  }
  try { token = (await gh(['auth', 'token', '-h', 'github.com'])).trim(); signIn = 'GitHub CLI'; }
  catch (e) { token = ''; throw new Error(/ENOENT/.test(String(e.message)) ? 'Not signed in to GitHub: paste a token in Options > GitHub sign-in.' : String(e.message || e)); }
  if (token && await encryptionOK()) {
    try { fs.mkdirSync(path.dirname(tokenFile()), { recursive: true }); fs.writeFileSync(tokenFile(), safeStorage.encryptStringAsync ? await safeStorage.encryptStringAsync(token) : safeStorage.encryptString(token)); } catch {}
  }
  return token;
}
// Electron 45 deprecates the synchronous check; use the async one where it exists
async function encryptionOK() { try { return safeStorage.isAsyncEncryptionAvailable ? await safeStorage.isAsyncEncryptionAvailable() : safeStorage.isEncryptionAvailable(); } catch { return false; } }
const etags = {}, cache = {};
async function api(urlPath, { raw = false, method = 'GET', body } = {}) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const t = await getToken(attempt > 0);
    const url = 'https://api.github.com/' + urlPath;
    const headers = { Authorization: 'Bearer ' + t, 'User-Agent': 'fleet-bridge-status', 'X-GitHub-Api-Version': '2022-11-28',
      Accept: raw ? 'application/vnd.github.raw' : 'application/vnd.github+json' };
    if (method === 'GET' && etags[url + raw]) headers['If-None-Match'] = etags[url + raw];
    if (body) headers['Content-Type'] = 'application/json';
    // a request that never answers must not hold up the feed: give up after 15 s
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 15000);
    let r;
    try { r = await net.fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store', signal: ctl.signal }); }
    catch (e) { throw new Error(ctl.signal.aborted ? 'GitHub did not answer within 15 s' : String(e.message || e)); }
    finally { clearTimeout(timer); }
    // refused: try a fresh sign-in from the GitHub CLI. The saved token stays until a new one replaces it, so a
    // GitHub hiccup or a missing CLI never throws away a token pasted in Options.
    if (r.status === 401 && attempt === 0) { token = ''; continue; }
    if (r.status === 304) return cache[url + raw];
    if (!r.ok) throw new Error('GitHub answered ' + r.status + ' for ' + urlPath.split('?')[0]);
    const out = raw ? await r.text() : await r.json();
    if (method === 'GET') { const e = r.headers.get('etag'); if (e) { etags[url + raw] = e; cache[url + raw] = out; } }
    return out;
  }
  throw new Error('GitHub sign-in was refused.');
}

// ---------- Google Drive feed (a folder Drive for desktop syncs to this PC) ----------
// Projects that cannot reach GitHub post <id>.json into the Drive folder "Fleet status".
// Drive keeps duplicates side by side ("bench (1).json"), so the newest `updated` per id wins
// and the older copies are deleted locally (Drive moves them to its trash).
function driveDir() {
  if (settings.driveFolder) return fs.existsSync(settings.driveFolder) ? settings.driveFolder : '';
  const cands = [];
  if (process.platform === 'win32') for (const L of 'GHIJKLMNOPQRSTUVWXYZDEF') cands.push(`${L}:\\My Drive\\Fleet status`, `${L}:\\Meine Ablage\\Fleet status`);
  const home = require('os').homedir();
  cands.push(path.join(home, 'My Drive', 'Fleet status'), path.join(home, 'Google Drive', 'My Drive', 'Fleet status'));
  for (const c of cands) { try { if (fs.statSync(c).isDirectory()) return c; } catch {} }
  // A folder shared from another Google account and added as a shortcut syncs as "Fleet status.lnk";
  // its files live under <drive>:\.shortcut-targets-by-id\<folder id>\Fleet status.
  if (process.platform === 'win32') for (const L of 'GHIJKLMNOPQRSTUVWXYZDEF') {
    const root = `${L}:\\.shortcut-targets-by-id`;
    let ids = []; try { ids = fs.readdirSync(root); } catch { continue; }
    for (const id of ids) { const c = path.join(root, id, 'Fleet status'); try { if (fs.statSync(c).isDirectory()) return c; } catch {} }
  }
  return '';
}
const stamp = d => { const t = Date.parse(d && d.updated); return isNaN(t) ? 0 : t; };
// ---------- Fleet Link: Claude sessions on this PC post straight into a local folder (the fleet-link connector) ----------
// Fleet watches it, so a post shows at once; replies go into the same folder and fleet_wait hands them over the moment
// they land. Fleet copies local posts up to GitHub for the phone and brings phone replies down. No network needed.
const LINK_DIR = process.env.FLEET_LINK_DIR || path.join(process.env.LOCALAPPDATA || app.getPath('appData'), 'FleetLink');
const LINK_STATUS = path.join(LINK_DIR, 'status'), LINK_REPLIES = path.join(LINK_DIR, 'replies');
function localDocs() {
  let names = []; try { names = fs.readdirSync(LINK_STATUS); } catch { return []; }
  const out = [];
  for (const name of names) {
    if (!/^[a-z0-9-]{1,60}\.json$/.test(name)) continue;
    const full = path.join(LINK_STATUS, name);
    let d; try { d = JSON.parse(fs.readFileSync(full, 'utf8')); } catch { continue; }
    if (d && typeof d === 'object') out.push({ ...d, id: name.slice(0, -5), _local: full, _source: 'local' });
  }
  return out;
}
const hasLocal = id => { try { return fs.statSync(path.join(LINK_STATUS, id + '.json')).isFile(); } catch { return false; } };
function saveReplyLocal(p, msg) {
  const file = path.join(LINK_REPLIES, p.id + '.json');
  fs.mkdirSync(LINK_REPLIES, { recursive: true });
  const rec = replyRecord(readJSON(file), p, msg);
  writeSafe(file, JSON.stringify(rec, null, 2));
  return rec;
}
// A reply the phone saved on GitHub, merged into the local reply file so a Claude on Fleet Link gets it too.
function mergeReplyLocal(id, remote) {
  const file = path.join(LINK_REPLIES, id + '.json'), cur = readJSON(file) || { id, messages: [] };
  const list = m => Array.isArray(m && m.messages) ? m.messages : m && m.text && m.at ? [{ text: m.text, at: m.at }] : [];
  const have = new Set(list(cur).map(m => m.at + '|' + m.text));
  const add = list(remote).filter(m => m && m.at && typeof m.text === 'string' && !have.has(m.at + '|' + m.text));
  if (!add.length) return false;
  const messages = [...list(cur), ...add].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(-20);
  fs.mkdirSync(LINK_REPLIES, { recursive: true });
  writeSafe(file, JSON.stringify({ id, text: messages.map(m => m.text).join('\n\n'), at: messages[messages.length - 1].at, from: 'Fleet', messages }, null, 2));
  return true;
}
let lastDrive = [], linkWatch = null, linkTimer = null;
function watchLink() {
  if (linkWatch) return;
  try { fs.mkdirSync(LINK_STATUS, { recursive: true }); fs.mkdirSync(LINK_REPLIES, { recursive: true }); } catch { return; }
  try {
    linkWatch = fs.watch(LINK_STATUS, () => { clearTimeout(linkTimer); linkTimer = setTimeout(linkChanged, 120); });
    linkWatch.on('error', () => { try { linkWatch.close(); } catch {} linkWatch = null; });
  } catch { linkWatch = null; }
}
function linkChanged() {
  projects = mergeDocs([...localDocs(), ...ghCache, ...lastDrive]);
  recordHistory(); sendStatus(); mirrorSoon();
}
// newest report per id wins; a local post comes first, so it wins a tie with its own copy on GitHub
function mergeDocs(list) {
  const merged = {};
  for (const d of list) if (!merged[d.id] || stamp(d) > stamp(merged[d.id])) {
    const prev = merged[d.id];
    merged[d.id] = { ...d, _file: d._file || (prev && prev._file), _drive: d._drive || (prev && prev._drive), _local: d._local || (prev && prev._local) };
  } else { const m = merged[d.id]; m._file = m._file || d._file; m._drive = m._drive || d._drive; m._local = m._local || d._local; }
  return Object.values(merged);
}
// Copy local posts up to the status repo, so the phone (and any other PC) sees them: at most one write per project
// every 20 s, and only when what the phone would see has changed.
const MIRROR_KEYS = ['updated', 'reply_seen', 'listening', 'next_check', 'waiting', 'done'];
let mirrorTimer = null, mirrorBusy = false, mirrored = {};
function mirrorSoon() { if (!settings.phoneCopy || !/^[\w.-]+\/[\w.-]+$/.test(String(settings.repo || ''))) return; clearTimeout(mirrorTimer); mirrorTimer = setTimeout(() => mirror().catch(() => {}), 20000); }
async function mirror() {
  if (mirrorBusy) return mirrorSoon(); mirrorBusy = true;
  try {
    for (const d of localDocs()) {
      const gh = ghCache.find(x => x.id === d.id), sig = JSON.stringify(MIRROR_KEYS.map(k => d[k]));
      if (mirrored[d.id] === sig || (gh && JSON.stringify(MIRROR_KEYS.map(k => gh[k])) === sig)) { mirrored[d.id] = sig; continue; }
      if (gh && stamp(gh) > stamp(d)) continue;   // GitHub has a newer report (posted another way): never overwrite it with an older one
      const body = Object.fromEntries(Object.entries(d).filter(([k]) => !k.startsWith('_')));
      const name = d.id + '.json', where = `repos/${settings.repo}/contents/status/${name}`;
      try {
        await api(where, { method: 'PUT', body: { message: `status: ${d.id} (from Fleet Link)`, content: core.toBase64(JSON.stringify(body, null, 2) + '\n'), branch: 'main', ...(shas[name] ? { sha: shas[name] } : {}) } });
        mirrored[d.id] = sig;
      } catch (e) { if (/ 409 | 422 /.test(String(e.message) + ' ')) delete shas[name]; }   // the file moved under us: the next poll reads its sha again
    }
  } finally { mirrorBusy = false; }
}

function driveDocs() {
  const dir = driveDir();
  if (!dir) return { dir: '', docs: [] };
  const best = {}, all = [];
  for (const name of fs.readdirSync(dir)) {
    if (!/\.json$/i.test(name) || /\.reply(\s*\(\d+\))?\.json$/i.test(name)) continue;
    const full = path.join(dir, name);
    let d; try { d = JSON.parse(fs.readFileSync(full, 'utf8')); } catch { continue; }
    if (!d || typeof d !== 'object') continue;
    const id = String(d.id || name.replace(/\s*\(\d+\)\s*\.json$/i, '').replace(/\.json$/i, ''));
    const doc = { ...d, id, _drive: full, _source: 'drive' };
    all.push(doc);
    if (!best[id] || stamp(doc) > stamp(best[id])) best[id] = doc;
  }
  // Only Drive's own duplicate copies are tidied up: "woodbench (1).json" beside a newer "woodbench.json". Two different
  // files that report the same id are both kept (one is shown). Nothing is deleted in a folder set by hand in Options,
  // or in a folder shared from another account (a shortcut target), where deleting would remove it for its owner too.
  const shared = /[\\/]\.shortcut-targets-by-id[\\/]/.test(dir);
  if (!shared && !settings.driveFolder) for (const d of all) {
    const b = best[d.id];
    if (b !== d && stamp(d) <= stamp(b) && sameCopy(d._drive, b._drive)) { try { fs.unlinkSync(d._drive); } catch {} }
  }
  return { dir, docs: Object.values(best) };
}
const copyBase = f => path.basename(f).replace(/\.json$/i, '').replace(/\s*\(\d+\)$/, '').toLowerCase();
const sameCopy = (a, b) => path.dirname(a) === path.dirname(b) && copyBase(a) === copyBase(b);

async function githubDocs() {
  if (!/^[\w.-]+\/[\w.-]+$/.test(String(settings.repo || ''))) throw new Error('No status repo set. Add one in Options (owner/name), or post through the Drive folder.');
  const list = (await api(`repos/${settings.repo}/contents/status?ref=main`)).filter(f => f.name.endsWith('.json')).map(f => ({ name: f.name, sha: f.sha }));
  const next = {};
  const docs = [];
  for (const f of list) {
    next[f.name] = f.sha;
    const old = ghCache.find(p => p._file === f.name);
    if (old && shas[f.name] === f.sha) { docs.push(old); continue; }
    try {
      const raw = await api(`repos/${settings.repo}/contents/status/${encodeURIComponent(f.name)}?ref=main`, { raw: true });
      const d = JSON.parse(raw);
      if (d && typeof d === 'object') docs.push({ ...d, id: d.id || f.name.replace(/\.json$/, ''), _file: f.name, _source: 'github' });
    } catch (e) { if (old) docs.push(old); }
  }
  shas = next;
  ghCache = docs;
  if (!etaSeeded) { etaSeeded = true; try { seedEta(JSON.parse(await api(`repos/${settings.repo}/contents/etabook.json?ref=main`, { raw: true }))); } catch {} }
  // replies the phone saved on GitHub reach a Claude on Fleet Link too (one more cached listing per poll)
  try {
    const rl = (await api(`repos/${settings.repo}/contents/replies?ref=main`)).filter(f => /^[a-z0-9-]{1,60}\.json$/.test(f.name));
    for (const f of rl) {
      const id = f.name.slice(0, -5);
      if (!hasLocal(id) || replyShas[f.name] === f.sha) continue;
      // only what the Claude has not had yet: a message older than its GitHub reply_seen was read before it moved to Fleet Link
      const seen = Date.parse((docs.find(d => d.id === id) || {}).reply_seen) || 0;
      try { const r = JSON.parse(await api(`repos/${settings.repo}/contents/replies/${f.name}?ref=main`, { raw: true })); if (Array.isArray(r.messages)) r.messages = r.messages.filter(m => (Date.parse(m.at) || 0) > seen); mergeReplyLocal(id, r); replyShas[f.name] = f.sha; } catch {}
    }
  } catch {}
  return docs;
}
let ghCache = [];
let updateP = null;   // the update check a poll started, so Check now can wait for its answer

let pollP = null;
function poll() {
  if (pollP) return pollP;   // a poll is still waiting on the network: share it instead of starting another
  polling = true;
  pollP = pollOnce().finally(() => { polling = false; pollP = null; });
  return pollP;
}
// GitHub is only needed for sessions that post there, and for the phone. When every project still at work posts through
// Fleet Link, Fleet looks at GitHub every 5 minutes instead of every 20 seconds (nothing goes online for local posts).
let lastGh = 0, forceGh = false;
function ghDue(now = Date.now()) {
  if (forceGh || !lastGh || now - lastGh >= 5 * 60000) return true;
  const recent = p => p.done !== true && now - stamp(p) < 2 * 36e5;
  if (projects.some(p => recent(p) && !p._local)) return true;                          // a session posting through GitHub or Drive
  if (settings.phoneCopy && projects.some(p => p._local && recent(p) && isWaiting(p))) return true;   // its answer may come from the phone
  return false;
}
async function pollOnce() {
  let gh = null, ghErr = '', dr = { dir: '', docs: [] }, drErr = '';
  const useGh = ghDue(); forceGh = false;
  if (useGh) try { gh = await githubDocs(); lastGh = Date.now(); } catch (e) {
    const msg = String(e.message || e);
    ghErr = /ENOENT|not recognized|not found/i.test(msg) && !/HTTP/.test(msg)
      ? 'GitHub sign-in not found on this PC (GitHub CLI missing).' : /auth login|not logged/i.test(msg) ? 'Not signed in to GitHub on this PC.' : 'Cannot reach the status repo: ' + msg;
  }
  try { dr = driveDocs(); } catch (e) { drErr = 'Cannot read the Drive folder: ' + String(e.message || e); }
  lastDrive = dr.docs; watchLink();
  projects = mergeDocs([...localDocs(), ...(gh || ghCache), ...dr.docs]);
  const ok = !!gh || (!useGh && lastGh > 0 && !!ghCache.length) || !!dr.dir || projects.some(p => p._local);
  feed = { ok, at: ok ? Date.now() : feed.at, error: ok ? '' : (ghErr || drErr || 'No status source found.'),
    warn: ok && !gh && ghErr && String(settings.repo || '').trim() ? ghErr : '',   // Drive only on purpose (no repo set) is not a problem
    sources: { github: gh ? 'ok' : ghErr, drive: dr.dir ? dr.dir : (drErr || 'Drive folder "Fleet status" not found on this PC') } };
  // Tidy up closed alerts and marks only once GitHub has answered: right after a start the network may not be up yet,
  // and pruning against the Drive projects alone would forget everything you closed on the GitHub ones.
  recordHistory(); if (gh || !String(settings.repo || '').trim()) prune();
  if (gh && settings.checkUpdates && Date.now() - lastUpdateCheck > 30 * 60000) { lastUpdateCheck = Date.now(); updateP = checkForUpdate().catch(() => {}); }
  sendStatus();
  if (ok) autoCheckIn().catch(() => {});
  pollAnswers().catch(() => {});
  mirrorSoon();
  if (ok) { try { maybeSummary(); } catch {} }
}
function restartPolling() {
  clearInterval(pollTimer);
  pollTimer = setInterval(poll, Math.max(10, Number(settings.pollSeconds) || 20) * 1000);
}

// ---------- status out to UI, tray, notifications ----------
const isWaiting = p => !!(p.waiting && String(p.waiting).trim());
const isSnoozed = (p, now = Date.now()) => { const z = snoozed[p.id]; return !!(z && z.text === String(p.waiting) && z.until > now); };
const mins = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
function inQuiet(d = new Date()) {
  if (!settings.quietOn || !isClock(settings.quietFrom) || !isClock(settings.quietTo)) return false;
  const n = d.getHours() * 60 + d.getMinutes(), a = mins(settings.quietFrom), b = mins(settings.quietTo);
  return a <= b ? n >= a && n < b : n >= a || n < b;   // 21:00-06:00 runs past midnight
}
const chatOf = p => (typeof p.chat === 'string' && /^https:\/\/claude\.ai\//.test(p.chat) ? p.chat : '');
function notify(title, body, p) {
  if (!settings.notifications || !Notification.isSupported()) return;
  // silent when the app plays its own sound (one sound, not two) or during quiet hours
  const n = new Notification({ title, body: String(body || '').slice(0, 250), icon: icon('icon.png'), silent: (settings.sound && settings.volume > 0) || inQuiet() });
  notes.add(n);
  const done = () => notes.delete(n);
  // a click on a "waiting" alert goes straight to that chat (in the Claude app when it is there); others show Fleet
  const url = p && isWaiting(p) ? chatOf(p) : '';
  n.on('click', () => { done(); if (url) openChat(url); else showMain(); });
  n.on('close', done); n.on('failed', done);
  n.show();
}
// ---------- out of Claude usage ("warp core offline") ----------
// Fleet cannot read Claude usage. It learns of it three ways: a report says so (usage: "out", usage_resets: time),
// you set it with the reset time Claude showed you, or every running project goes quiet at once and Fleet asks.
function powerState(now) {
  const rep = projects.find(p => p.usage === 'out' && Date.parse(p.usage_resets) > now);
  if (rep && (!power || power.source !== 'manual')) { const until = Date.parse(rep.usage_resets); if (!power || power.until !== until) { power = { until, since: now, source: 'report' }; saveSettings(); } }
  if (power && now >= power.until) {
    power = null; saveSettings();
    notify('⚡ Claude usage is back', 'Your projects can pick up where they stopped.');
    if (settings.sound && settings.volume > 0 && !inQuiet()) chime('hail');
  }
  // every running project went quiet within the same 20 minutes: probably the usage limit
  let hint = null;
  if (!power) {
    // projects still running in the last 6 hours; one waiting on you is quiet because of you, not the usage limit
    const live = projects.filter(p => p.done !== true && Date.parse(p.updated) && now - Date.parse(p.updated) < 6 * 36e5);
    if (live.some(isWaiting)) return null;
    const quiet = live.filter(p => now - Date.parse(p.updated) > Number(settings.staleMinutes || 45) * 60000);
    if (live.length >= 2 && quiet.length === live.length) {
      const t = live.map(p => Date.parse(p.updated)), last = Math.max(...t);
      if (last - Math.min(...t) <= 20 * 60000 && String(last) !== powerHintSeen) hint = { since: last };
    }
  }
  return hint;
}
// ---------- the andon light: one state for the whole fleet, sent to a light on the desk when it changes ----------
// red: something waits on you; yellow: something has gone quiet or stopped answering; green: work under way;
// blue: a release just went live (for a minute); off: nothing running. Also written to FleetLink/light.json.
let lightState = '', lightLive = {}, lightBlueUntil = 0;
function fleetLight(now = Date.now()) {
  const live = projects.filter(p => now - stamp(p) < 24 * 36e5);
  for (const p of live) { const was = lightLive[p.id]; if (was !== undefined && p.live && p.live !== was) lightBlueUntil = now + 60000; lightLive[p.id] = p.live || ''; }
  if (live.some(p => isWaiting(p) && p.done !== true && !(snoozed[p.id] && snoozed[p.id].until > now))) return 'red';
  if (now < lightBlueUntil) return 'blue';
  if (live.some(p => p.done !== true && !isWaiting(p) && isStale(p, now))) return 'yellow';
  if (live.some(p => p.done !== true)) return 'green';
  return 'off';
}
async function sendLight(state) {
  try { fs.mkdirSync(LINK_DIR, { recursive: true }); writeSafe(path.join(LINK_DIR, 'light.json'), JSON.stringify({ state, at: new Date().toISOString() })); } catch {}
  const url = String(settings.lightUrl || '').trim();
  if (!/^https?:\/\/[^\s]+$/.test(url)) return;
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 5000);
  try { await net.fetch(url.includes('{state}') ? url.replace('{state}', state) : url + (url.includes('?') ? '&' : '?') + 'state=' + state, { signal: ctl.signal, cache: 'no-store' }); } catch {} finally { clearTimeout(t); }
}
function updateLight() { const s2 = fleetLight(); if (s2 !== lightState) { lightState = s2; sendLight(s2).catch(() => {}); } }
// ---------- New mission: a project that starts reporting before its Claude does ----------
ipcOn('open-url', (_e, u) => { if (/^https:\/\/github\.com\/SafetyDav3\/fleet-bridge\//.test(String(u))) shell.openExternal(String(u)); });
ipcHandle('new-mission', (_e, m) => {
  const name = String(m && m.name || '').trim().slice(0, 80), task = String(m && m.task || '').trim().slice(0, 4000), where = m && m.where === 'chat' ? 'chat' : 'code';
  if (!name || !task) return { ok: false, error: 'Give it a name and say what to do.' };
  const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'mission';
  const prompt = task + '\n\nReport to my Fleet status app from the start and all the way through: /fleet. Use the project id "' + id + '" and the name "' + name + '".';
  try { fs.mkdirSync(LINK_STATUS, { recursive: true }); writeSafe(path.join(LINK_STATUS, id + '.json'), JSON.stringify({ id, name, kind: where, step: 'Starting: waiting for its Claude to pick it up', pct: 0, updated: new Date().toISOString(), log: task.slice(0, 300) }, null, 2)); } catch {}
  clipboard.writeText(prompt);
  shell.openExternal(where === 'chat' ? 'https://claude.ai/new?q=' + encodeURIComponent(prompt) : 'https://claude.ai/code');
  setTimeout(linkChanged, 200);
  return { ok: true, id, where };
});
function sendStatus(force) {
  const now = Date.now();
  try { updateLight(); } catch {}
  const powerHint = powerState(now);
  for (const id of Object.keys(snoozed)) if (snoozed[id].until <= now) delete snoozed[id];
  const payload = { etas: etaInfo(), projects, feed, settings, dismissed, marked, pinned, acked, snoozed, replies, history, update, power, powerHint, justUpdated, summary, build: BUILD };
  // Only send when something changed: a redraw throws away focus and any click that is half-way through.
  const sig = JSON.stringify({ ...payload, feed: { ...feed, at: feed.ok ? 0 : feed.at } });   // the poll time alone is not a change
  if (win && !win.isDestroyed() && (force || sig !== lastSent)) { lastSent = sig; win.webContents.send('status', payload); }

  const w = projects.filter(p => isWaiting(p) && acked[p.id] !== String(p.waiting) && !isSnoozed(p, now));
  if (tray && trayState !== String(w.length)) {   // only touch the icons when the count changes
    trayState = String(w.length);
    tray.setImage(icon(w.length ? 'tray-alert.png' : 'tray.png'));
    if (win && !win.isDestroyed()) win.setOverlayIcon(w.length ? icon('tray-alert.png') : null, w.length ? w.length + ' waiting' : '');
  }
  if (tray) {
    tray.setToolTip(('Fleet bridge status — ' + (w.length ? w.length + ' waiting on you: ' + w.map(p => p.name || p.id).join(', ') : feed.ok ? 'all systems nominal' : 'link down')).slice(0, 127));
  }
  const key = p => p.id + '\u0000' + String(p.waiting);   // a changed request counts as a new one
  const fresh = seenWaiting ? w.filter(p => !seenWaiting.includes(key(p))) : [];
  for (const p of fresh) notify('⏸ Waiting on you: ' + (p.name || p.id), p.waiting, p);
  // Sound: once when something new starts waiting (or a snooze runs out), then every remindMinutes until it is
  // answered, X'd or snoozed. Quiet hours keep it silent; the notification and the red console still show.
  const ours = settings.sound && settings.volume > 0 && !inQuiet();
  const remind = Number(settings.remindMinutes) * 60000;
  if (ours && (fresh.length || (w.length && remind > 0 && now - lastChime >= remind))) chime();
  if (!w.length) lastChime = 0;
  // Phone: once an alert has been open pushAfterMinutes, send it to the phone (once per request).
  const keys = new Set(w.map(key));
  for (const k of Object.keys(firstSeen)) if (!keys.has(k)) { delete firstSeen[k]; delete pushed[k]; }
  for (const p of w) {
    const k = key(p); firstSeen[k] = firstSeen[k] || now;
    if (settings.pushTopic && !pushed[k] && now - firstSeen[k] >= Math.max(1, Number(settings.pushAfterMinutes) || 10) * 60000) { pushed[k] = true; pushToPhone(p).catch(() => { pushed[k] = false; }); }
  }
  // Finished work: an optional, softer sound and a notification.
  const doneIds = projects.filter(p => p.done === true).map(p => p.id);
  if (seenDone && settings.doneChime) for (const p of projects.filter(p => p.done === true && !seenDone.includes(p.id))) {
    notify('✓ Finished: ' + (p.name || p.id), p.step || p.live || 'Mission complete.', p);
    if (settings.sound && settings.volume > 0 && !inQuiet()) chime('sensor', Math.round(settings.volume * .6));
  }
  if (feed.ok) { seenWaiting = w.map(key); seenDone = doneIds; }
}
const ICONS = {};
const icon = f => ICONS[f] || (ICONS[f] = nativeImage.createFromPath(path.join(__dirname, 'build', f)));
function chime(name, volume) {
  if (!name) lastChime = Date.now();
  if (!win || win.isDestroyed()) createMain(true);   // the hidden window plays it; nothing pops up
  const send = () => win.webContents.send('chime', { name: name || settings.soundName, volume: volume == null ? settings.volume : volume });
  if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send); else send();
}

// ---------- Open chat: in the Claude desktop app when it is installed ----------
// Claude Desktop answers claude:// links: claude://claude.ai/chat/<id> opens that chat, claude://claude.ai/project/<id>
// that project. Other claude.ai pages (a Claude Code session) are handed over the same way; the app opens what it can.
// The check runs on every click (it takes a few ms) so a Claude app installed or started after Fleet is found; only a
// yes is remembered, for 10 minutes. Windows is asked who answers claude:// links (this also finds the Store/MSIX
// install, which the registry keys alone miss); failing that, a running claude.exe counts.
let claudeSeen = 0, claudeHow = '';
const regHas = key => new Promise(res => execFile('reg', ['query', key], { windowsHide: true, timeout: 4000 }, (err, out) => res(!err && /claude/i.test(out))));
const claudeRunning = () => new Promise(res => execFile('tasklist', ['/FI', 'IMAGENAME eq claude.exe', '/NH', '/FO', 'CSV'], { windowsHide: true, timeout: 4000 }, (err, out) => res(!err && /"claude\.exe"/i.test(out))));
async function hasClaudeApp() {
  if (process.platform !== 'win32' && process.platform !== 'darwin') return false;
  if (Date.now() - claudeSeen < 10 * 60000) return true;
  let how = '';
  try { const n = app.getApplicationNameForProtocol('claude://'); if (n) how = n; } catch {}
  if (!how && process.platform === 'win32') {
    if (await regHas('HKCU\\Software\\Classes\\claude\\shell\\open\\command') || await regHas('HKCR\\claude\\shell\\open\\command')) how = 'Claude';
    else if (await claudeRunning()) how = 'Claude (running)';
  }
  claudeHow = how; if (how) claudeSeen = Date.now();
  return !!how;
}
const appLink = url => url.replace(/^https:\/\/claude\.ai\//, 'claude://claude.ai/');
async function openChat(url) {
  if (settings.openChatIn !== 'browser' && await hasClaudeApp()) { try { await shell.openExternal(appLink(url)); return; } catch {} }
  shell.openExternal(url);
}

// ---------- phone alerts through ntfy (optional) ----------
// The topic name is the only key to the feed, so it should be long and random. Without pushDetail the phone gets
// only the project name: the request text and the chat link stay on this PC.
// A short fingerprint of the question a project is asking, so a tap on an old notification cannot answer a new question.
const qHash = p => require('crypto').createHash('sha1').update(String(p.waiting || '') + '|' + JSON.stringify((core.cleanDecision(p.decision) || {}).options || [])).digest('hex').slice(0, 10);
// Taps from the lock screen arrive on the reply topic. Fleet reads it each poll while phone alerts are on.
let answerSince = '10m';
async function pollAnswers() {
  if (!settings.pushTopic || settings.pushAnswer === false) return 0;
  const server = /^https:\/\/[^/\s]+$/.test(String(settings.pushServer)) ? settings.pushServer : DEFAULTS.pushServer;
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 10000);
  let text = '';
  try { const r = await net.fetch(server + '/' + encodeURIComponent(settings.pushTopic + '-answer') + '/json?poll=1&since=' + encodeURIComponent(answerSince), { signal: ctl.signal, cache: 'no-store' }); if (!r.ok) return 0; text = await r.text(); }
  catch { return 0; } finally { clearTimeout(t); }
  let n = 0;
  for (const line of text.split('\n')) {
    let m; try { m = JSON.parse(line); } catch { continue; }
    if (!m || m.event !== 'message') continue;
    answerSince = m.id || answerSince;
    const [id, key, q] = String(m.message || '').split('|');
    const p = projects.find(x => x.id === id);
    if (!p || !isWaiting(p) || qHash(p) !== q) continue;              // that question is gone or changed
    if ((replies[id] || []).some(r => r.choice === key && Date.parse(r.at) > Date.parse(p.updated))) continue;   // already answered
    const r = await sendReply(id, '', 'auto', key);
    if (r && r.ok) { n++; notify('Answered from your phone', (p.name || id) + ': ' + key); }
  }
  return n;
}
async function pushToPhone(p) {
  const server = /^https:\/\/[^/\s]+$/.test(String(settings.pushServer)) ? settings.pushServer : DEFAULTS.pushServer;
  const headers = { Title: (p.title || 'Fleet: ' + (p.name || p.id) + ' is waiting on you').replace(/[^\x20-\x7e]/g, ''), Priority: p.title ? 'default' : 'high', Tags: p.title ? 'iphone' : 'pause_button' };
  const phone = /^https:\/\/[^\s]+\/$/.test(String(settings.phoneUrl)) ? settings.phoneUrl : DEFAULTS.phoneUrl;
  // the phone link carries only the project's id; the chat link only with pushDetail on
  if (p.link) headers.Click = p.link;
  else if (settings.pushOpens !== 'chat' && /^[a-z0-9-]{1,60}$/.test(String(p.id))) headers.Click = phone + '#' + p.id;
  else if (settings.pushDetail && chatOf(p)) headers.Click = chatOf(p);
  const d = core.cleanDecision(p.decision);
  const body = p.body || (settings.pushDetail ? String(p.waiting).slice(0, 500) + (d ? '\n' + d.options.map(core.choiceText).join(' · ') : '')
    : d ? 'A decision is waiting: tap to choose.' : 'Open Fleet or the chat to answer.');
  // Answer from the lock screen: up to three of the choices as buttons. A tap posts "id|key|question" to a reply topic
  // that Fleet listens to, and Fleet answers exactly as if you had tapped it on the bridge (if the question still stands).
  if (d && settings.pushAnswer !== false && /^[a-z0-9-]{1,60}$/.test(String(p.id))) {
    const q = qHash(p), opts = d.options.length > 3 ? d.options.slice(0, 2) : d.options;
    const acts = opts.map(o => 'http, ' + JSON.stringify((o.key + ': ' + o.label).replace(/[^\x20-\x7e]/g, '').slice(0, 40)) + ', ' + server + '/' + encodeURIComponent(settings.pushTopic + '-answer') + ', method=POST, body=' + p.id + '|' + o.key + '|' + q + ', clear=true');
    if (d.options.length > 3 && headers.Click) acts.push('view, "More choices", ' + headers.Click);
    headers.Actions = acts.join('; ');
  }
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await net.fetch(server + '/' + encodeURIComponent(settings.pushTopic), { method: 'POST', headers, body, signal: ctl.signal });
    if (!r.ok) throw new Error('ntfy answered ' + r.status);
  } finally { clearTimeout(t); }
}

// ---------- updates: the newest installer from the repo's GitHub releases ----------
const newer = (a, b) => { const x = String(a).replace(/^v/, '').split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
// The app is open source: installers are released from the public repo (APP_REPO) and need no sign-in. Until that
// repo has a release, the private status repo's releases are used, with the sign-in.
const APP_REPO = 'SafetyDav3/fleet-bridge';
async function latestRelease() {
  try {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 15000);
    const r = await net.fetch(`https://api.github.com/repos/${APP_REPO}/releases/latest`, { headers: { 'User-Agent': 'fleet-bridge-status', Accept: 'application/vnd.github+json' }, cache: 'no-store', signal: ctl.signal }).finally(() => clearTimeout(timer));
    if (r.ok) { const rel = await r.json(); if (rel && rel.tag_name) return { ...rel, pub: true }; }
  } catch {}
  return api(`repos/${settings.repo}/releases/latest`);
}
async function checkForUpdate() {
  const rel = await latestRelease();
  const asset = (rel.assets || []).find(a => /Setup.*\.exe$/i.test(a.name));
  if (!asset || !newer(rel.tag_name, app.getVersion())) { if (update && update.state !== 'downloading') update = null; return; }
  if (update && update.version === rel.tag_name.replace(/^v/, '') && update.state !== 'error') return;
  update = { state: 'ready', version: rel.tag_name.replace(/^v/, ''), notes: String(rel.body || '').split('\n')[0].replace(/\s+/g, ' ').trim().slice(0, 160),
    tag: rel.tag_name, asset: asset.name, assetId: asset.id, size: asset.size, digest: asset.digest || '', url: rel.pub ? asset.browser_download_url : '' };
  sendStatus();
}
// Download a release file from the private repo with the GitHub sign-in Fleet already holds. GitHub answers with a
// redirect to a signed storage link; that link is fetched without the sign-in (it must not travel to another host).
// Electron's own network stack is used, so the PC's proxy settings apply. No GitHub CLI needed.
function fetchTo(url, headers, file, hops = 0) {
  return new Promise((resolve, reject) => {
    if (hops > 5) return reject(new Error('too many redirects'));
    const req = net.request({ url, redirect: 'manual' });
    let moved = false;   // after a redirect this request is aborted; its abort must not fail the download
    for (const [k, v] of Object.entries(headers)) req.setHeader(k, v);
    const timer = setTimeout(() => { req.abort(); reject(new Error('the download stalled')); }, 10 * 60000);
    req.on('redirect', (_status, _method, next) => { moved = true; clearTimeout(timer); req.abort(); fetchTo(next, { 'User-Agent': 'fleet-bridge-status' }, file, hops + 1).then(resolve, reject); });
    req.on('response', res => {
      if (res.statusCode !== 200) { clearTimeout(timer); return reject(new Error('GitHub answered ' + res.statusCode)); }
      const out = fs.createWriteStream(file);
      res.on('data', d => out.write(d));
      res.on('end', () => out.end(() => { clearTimeout(timer); resolve(); }));
      res.on('error', e => { clearTimeout(timer); out.destroy(); reject(e); });
    });
    req.on('error', e => { if (moved) return; clearTimeout(timer); reject(e); });
    req.end();
  });
}
async function downloadAsset(id, file, url) {
  if (url && /^https:\/\/github\.com\//.test(url)) return fetchTo(url, { 'User-Agent': 'fleet-bridge-status' }, file);   // public release: no sign-in
  const t = await getToken();
  await fetchTo(`https://api.github.com/repos/${settings.repo}/releases/assets/${id}`,
    { Authorization: 'Bearer ' + t, Accept: 'application/octet-stream', 'User-Agent': 'fleet-bridge-status', 'X-GitHub-Api-Version': '2022-11-28' }, file);
}
// An installer runs only if it is a Windows program of a sensible size and its sha256 matches the one GitHub
// gives for the release file.
function checkInstaller(buf, digest) {
  if (!/^sha256:[0-9a-f]{64}$/i.test(String(digest || ''))) throw new Error('the release has no checksum, so Fleet did not install it');
  if (buf.length < 1e6 || buf.slice(0, 2).toString() !== 'MZ') throw new Error('the download is not an installer');
  if ('sha256:' + crypto.createHash('sha256').update(buf).digest('hex') !== String(digest).toLowerCase()) throw new Error('the download does not match the release');
}
async function installUpdate() {
  if (!update || update.state === 'downloading') return;
  const u = update; u.state = 'downloading'; sendStatus();
  try {
    // no checksum on the release, no install: checked before the download, so nothing is fetched for nothing
    if (!/^sha256:[0-9a-f]{64}$/i.test(String(u.digest || ''))) throw new Error('the release has no checksum, so Fleet did not install it');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fleet-update-'));
    const file = path.join(dir, path.basename(String(u.asset)));
    await downloadAsset(u.assetId, file, u.url);
    checkInstaller(fs.readFileSync(file), u.digest);
    spawn(file, [], { detached: true, stdio: 'ignore', windowsHide: false }).unref();
    quitting = true; setTimeout(() => app.quit(), 500);   // the installer replaces this copy and starts the new one
  } catch (e) { u.state = 'error'; u.error = String(e.message || e).slice(0, 160); sendStatus(); }
}

// ---------- windows ----------
function createMain(hidden) {
  trayState = '';   // a new window needs its taskbar badge set again
  // reopen where it was, if that spot is still on a connected screen
  const b = bounds && screen.getAllDisplays().some(d => { const a = d.workArea; return bounds.x < a.x + a.width - 80 && bounds.x + bounds.width > a.x + 80 && bounds.y >= a.y - 20 && bounds.y < a.y + a.height - 80; }) ? bounds : null;
  win = new BrowserWindow({
    width: b ? b.width : 1280, height: b ? b.height : 860, ...(b ? { x: b.x, y: b.y } : {}), minWidth: 420, minHeight: 360, show: !hidden,
    backgroundColor: '#05060c', title: 'Fleet bridge status', icon: icon('icon.png'),
    autoHideMenuBar: true, alwaysOnTop: !!settings.alwaysOnTop,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.on('did-finish-load', () => sendStatus(true));
  if (b && b.maximized) win.maximize();
  let bt = null;
  const keep = () => { clearTimeout(bt); bt = setTimeout(() => { if (!win || win.isDestroyed() || win.isMinimized()) return; bounds = { ...(win.isMaximized() ? (bounds || win.getNormalBounds()) : win.getBounds()), maximized: win.isMaximized() }; saveSettings(); }, 800); };
  win.on('resize', keep); win.on('move', keep);
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  // X hides Fleet to the tray (it keeps watching); Quit is on the tray icon's menu
  win.on('close', e => {
    if (quitting) return;
    e.preventDefault(); win.hide();
    if (!settings.trayTipShown) { settings.trayTipShown = true; saveSettings(); notify('Fleet is still on watch', 'It is in the hidden icons by the clock. Quit from its menu there.'); }
  });
  win.on('closed', () => { win = null; });
}
function showMain() {
  if (!win) createMain(false);
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
}
function openOptions() {
  if (optWin) { optWin.show(); optWin.focus(); return; }
  optWin = new BrowserWindow({
    width: 540, height: 820, resizable: true, minimizable: false, maximizable: false,
    parent: win && win.isVisible() ? win : undefined, backgroundColor: '#05060c', title: 'Fleet status options', icon: icon('icon.png'),
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  optWin.removeMenu();
  optWin.loadFile(path.join(__dirname, 'renderer', 'options.html'));
  optWin.on('closed', () => { optWin = null; });
}
function buildTray() {
  tray = new Tray(icon('tray.png'));
  tray.setToolTip('Fleet bridge status');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show Fleet status', click: showMain },
    { label: 'Refresh now', click: poll },
    { label: 'Options…', click: openOptions },
    { type: 'separator' },
    { label: 'Quit Fleet status', click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on('click', () => (win && win.isVisible() && win.isFocused() ? win.hide() : showMain()));
}

// ---------- IPC ----------
// Only Fleet's own two pages may use the bridge. Nothing else can load in its windows (navigation is blocked below),
// but a message from anywhere else is ignored all the same.
const ownPage = url => { try { const u = new URL(String(url)); return u.protocol === 'file:' && /\/renderer\/(index|options)\.html$/i.test(decodeURIComponent(u.pathname)); } catch { return false; } };
const fromFleet = e => { try { return !!(e && e.senderFrame && ownPage(e.senderFrame.url)); } catch { return false; } };
function ipcHandle(ch, fn) { ipcMain.handle(ch, (e, ...a) => (fromFleet(e) ? fn(e, ...a) : Promise.reject(new Error('Refused: not a Fleet page.')))); }
function ipcOn(ch, fn) { ipcMain.on(ch, (e, ...a) => { if (fromFleet(e)) fn(e, ...a); }); }
ipcHandle('get-settings', () => ({ link: { dir: LINK_DIR, posting: localDocs().filter(d => Date.now() - stamp(d) < 7 * 864e5).length, download: 'https://github.com/' + APP_REPO + '/releases/latest/download/fleet-link.zip' }, settings, themes: THEMES, defaults: DEFAULTS, version: app.getVersion(), build: BUILD }));
ipcHandle('set-settings', (_e, s) => {
  const clean = {};
  for (const k of Object.keys(DEFAULTS)) if (k in s) clean[k] = typeof DEFAULTS[k] === 'number' ? (ZERO_OK.includes(k) && Number.isFinite(Number(s[k])) && String(s[k]).trim() !== '' ? Number(s[k]) : Number(s[k]) || DEFAULTS[k]) : typeof DEFAULTS[k] === 'boolean' ? !!s[k] : String(s[k]).trim() || DEFAULTS[k];
  if (!['consoles', 'tiles', 'list', 'today', 'inbox'].includes(clean.view)) delete clean.view;
  if (!SOUNDS.includes(clean.soundName)) delete clean.soundName;
  if ('openChatIn' in clean && !['app', 'browser'].includes(clean.openChatIn)) delete clean.openChatIn;
  if ('pushOpens' in clean && !['phone', 'chat'].includes(clean.pushOpens)) delete clean.pushOpens;
  if ('phoneUrl' in clean && !/^https:\/\/[^\s]+\/$/.test(clean.phoneUrl)) delete clean.phoneUrl;
  if ('volume' in clean) clean.volume = Math.max(0, Math.min(100, Math.round(clean.volume)));
  if ('remindMinutes' in clean) clean.remindMinutes = Math.max(0, Math.min(240, Math.round(clean.remindMinutes)));
  if ('pushAfterMinutes' in clean) clean.pushAfterMinutes = Math.max(1, Math.min(240, Math.round(clean.pushAfterMinutes)));
  for (const k of ['quietFrom', 'quietTo', 'summaryAt']) if (k in clean && !isClock(clean[k])) delete clean[k];
  if ('lightUrl' in clean) { clean.lightUrl = String(clean.lightUrl || '').trim().slice(0, 300); if (clean.lightUrl && !/^https?:\/\/[^\s]+$/.test(clean.lightUrl)) delete clean.lightUrl; }
  if ('pushTopic' in clean && clean.pushTopic && !/^[A-Za-z0-9_-]{6,64}$/.test(clean.pushTopic)) delete clean.pushTopic;
  if ('pushServer' in clean && !/^https:\/\/[^/\s]+$/.test(clean.pushServer)) delete clean.pushServer;
  settings = fixTheme({ ...settings, ...clean });
  saveSettings(); applySettings(); poll();
  return settings;
});
ipcOn('open-options', openOptions);
ipcOn('ack', (_e, id, text) => { if (id) acked[String(id)] = String(text || ''); else for (const p of projects.filter(isWaiting)) acked[p.id] = String(p.waiting); saveSettings(); sendStatus(); });
ipcOn('dismiss', (_e, id, updated) => { dismissed[String(id)] = String(updated || ''); saveSettings(); sendStatus(); });
ipcOn('mark-done', (_e, id, updated) => { if (updated === null) delete marked[String(id)]; else marked[String(id)] = String(updated || ''); saveSettings(); sendStatus(); });
ipcOn('pin', (_e, id, on) => { id = String(id || ''); if (!id) return; if (on) pinned[id] = true; else delete pinned[id]; saveSettings(); sendStatus(); });
ipcOn('restore', (_e, id) => { if (id) delete dismissed[String(id)]; else dismissed = {}; saveSettings(); sendStatus(); });
ipcOn('set-view', (_e, patch) => {
  if (patch && THEMES[patch.theme] && patch.theme !== settings.theme) { settings.theme = patch.theme; settings.color = THEMES[patch.theme].includes(patch.color) ? patch.color : THEMES[patch.theme][0]; }
  else if (patch && THEMES[settings.theme].includes(patch.color)) settings.color = patch.color;
  if (patch && ['consoles', 'tiles', 'list', 'today', 'inbox'].includes(patch.view)) settings.view = patch.view;
  if (patch && typeof patch.motion === 'boolean') settings.motion = patch.motion;
  if (patch && typeof patch.dense === 'boolean') settings.dense = patch.dense;
  saveSettings(); sendStatus();
});
ipcHandle('remove-project', async (_e, id) => {
  const p = projects.find(x => x.id === id);
  if (!p) return { ok: false, error: 'Not found.' };
  try {
    if (p._drive) { const dir = path.dirname(p._drive); for (const n of fs.readdirSync(dir)) { if (!/\.json$/i.test(n)) continue; try { const d = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')); if (String(d.id || n.replace(/\s*\(\d+\)\s*\.json$/i, '').replace(/\.json$/i, '')) === id) fs.unlinkSync(path.join(dir, n)); } catch {} } }
    if (p._local) { try { fs.unlinkSync(p._local); } catch {} }
    if (p._file && shas[p._file]) await api(`repos/${settings.repo}/contents/status/${encodeURIComponent(p._file)}`, { method: 'DELETE', body: { message: `status: remove ${p._file} (from Fleet status app)`, sha: shas[p._file] } });
    delete dismissed[id]; saveSettings(); await poll(); return { ok: true };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
});
// Refresh: check both feeds and for an update now, and say what came of it (the window shows it on the button).
ipcHandle('refresh', async () => {
  const before = new Map(projects.map(p => [p.id, String(p.updated)]));
  lastUpdateCheck = 0; forceGh = true;
  await poll();
  if (updateP) { await updateP; updateP = null; }   // Check now said "Up to date" while the update check was still on its way (2.11.0)
  const changed = projects.filter(p => before.get(p.id) !== String(p.updated)).length;
  return { ok: feed.ok, error: feed.error, changed, update: update && update.state === 'ready' ? update.version : '', at: Date.now() };
});
// ---------- a reply from you to a project's Claude, without leaving Fleet ----------
// Saved as replies/<id>.json in the status repo (or <id>.reply.json in the Drive folder when GitHub will not take it).
// A Claude that is working reads it at its next step; one that is waiting on you books check-ins and reads it then
// (it says so with `listening` and `next_check`). For one that cannot (a plain chat), Fleet copies the text and opens
// the chat so it can be pasted.
function listening(p, now = Date.now()) { const t = Date.parse(p.next_check); return !!p.listening && !(t && t < now - 10 * 60000); }
const replyRecord = core.replyRecord;
const readJSON = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
async function saveReplyGitHub(p, msg) {
  const where = `repos/${settings.repo}/contents/replies/${p.id}.json`;
  for (let attempt = 0; ; attempt++) {
    let cur = null; try { cur = await api(where + '?ref=main'); } catch {}
    let prev = null; try { prev = cur && cur.content ? JSON.parse(core.fromBase64(cur.content)) : null; } catch {}
    const rec = replyRecord(prev, p, msg);
    try {
      await api(where, { method: 'PUT', body: { message: `reply: ${p.id} (from Fleet)`, content: core.toBase64(JSON.stringify(rec, null, 2) + '\n'), branch: 'main', ...(cur && cur.sha ? { sha: cur.sha } : {}) } });
      return rec;
    } catch (e) { if (attempt || !/ 409 | 422 /.test(String(e.message) + ' ')) throw e; }   // the file changed under us: read it again once
  }
}
function saveReplyDrive(dir, p, msg) {
  const file = path.join(dir, p.id + '.reply.json');
  const rec = replyRecord(readJSON(file), p, msg);
  writeSafe(file, JSON.stringify(rec, null, 2));
  return rec;
}
// ---------- the daily summary ----------
// Once a day at summaryAt (local time): what finished today, what waits on you, what is still at work. A Windows
// notification, a phone push when phone alerts are set up, and the Today view keeps it. Worked out from the reports
// Fleet already holds; nothing is sent anywhere else.
const dayOf = (t = Date.now()) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const nameOf = p => String(p.name || p.id);
function buildSummary(now = Date.now()) {
  const day = dayOf(now), today = t => dayOf(Date.parse(t) || 0) === day;
  const finished = projects.filter(p => (p.done === true || marked[p.id] === String(p.updated)) && today(p.updated)).map(nameOf);
  const waiting = projects.filter(p => isWaiting(p) && p.done !== true).map(nameOf);
  const running = projects.filter(p => p.done !== true && !isWaiting(p) && today(p.updated)).map(nameOf);
  const quiet = running.filter(n => { const p = projects.find(x => nameOf(x) === n); return isStale(p, now); });
  const list = a => a.length > 4 ? a.slice(0, 4).join(', ') + ' and ' + (a.length - 4) + ' more' : a.join(', ');
  const parts = [];
  if (finished.length) parts.push(finished.length + ' finished: ' + list(finished) + '.');
  if (waiting.length) parts.push(waiting.length + ' waiting on you: ' + list(waiting) + '.');
  if (running.length) parts.push(running.length + ' still at work' + (quiet.length ? ' (' + quiet.length + ' quiet)' : '') + ': ' + list(running) + '.');
  return { day, at: new Date(now).toISOString(), text: parts.join(' ') || 'Nothing reported today.', finished, waiting, running, quiet };
}
function maybeSummary(now = Date.now()) {
  if (!settings.summaryOn || !isClock(settings.summaryAt) || summarySent === dayOf(now)) return null;
  const [h, m] = settings.summaryAt.split(':').map(Number), d = new Date(now);
  if (d.getHours() * 60 + d.getMinutes() < h * 60 + m) return null;
  summary = buildSummary(now); summarySent = summary.day; saveSettings();
  notify('Fleet: your day', summary.text);
  if (settings.pushTopic) pushToPhone({ id: 'summary', title: 'Fleet: your day', body: summary.text, link: /^https:\/\/[^\s]+\/$/.test(String(settings.phoneUrl)) ? settings.phoneUrl : DEFAULTS.phoneUrl }).catch(() => {});
  sendStatus();
  return summary;
}
ipcHandle('summary-now', () => { summary = buildSummary(); saveSettings(); sendStatus(); return summary; });

// ---------- check in: ask a quiet project's Claude for a fresh status ----------
// A check-in is a reply like any other, so a Claude that is still working (it reads its reply file before every
// post) or listening (its booked check-ins read it) answers with a status post. A session that has stopped cannot
// hear it: after a few minutes with no answer the console offers its chat instead. It never opens a chat by itself.
const CHECK_TEXT = 'Fleet check-in: Dave wants a fresh status. Post a fresh status now (step, progress, an honest ETA), then carry on with the work. If you are finished, post done.';
const isStale = (p, now = Date.now()) => p.done !== true && !isWaiting(p) && now - (Date.parse(p.updated) || 0) > (Number(settings.staleMinutes) || 45) * 60000;
const lastCheck = id => { const r = (replies[id] || []).filter(x => x.ping); return r.length ? Date.parse(r[r.length - 1].at) || 0 : 0; };
async function checkIn(p, auto) {
  if (!/^[a-z0-9-]{1,60}$/.test(p.id)) return { ok: false, error: 'id' };
  const msg = { text: CHECK_TEXT, at: new Date().toISOString() };
  let saved = '', error = '';
  if (hasLocal(p.id)) { try { saveReplyLocal(p, msg); saved = 'local'; } catch {} }
  try {
    if (!/^[\w.-]+\/[\w.-]+$/.test(String(settings.repo || ''))) throw new Error('no status repo set');
    await saveReplyGitHub(p, msg); saved = saved || 'github';
  } catch (e) {
    const dir = driveDir();
    if (dir && !saved) { try { saveReplyDrive(dir, p, msg); saved = 'drive'; } catch {} }
    if (!saved) error = String(e.message || e);
  }
  if (!saved) return { ok: false, error };
  (replies[p.id] = replies[p.id] || []).push({ text: msg.text, at: msg.at, via: saved, ping: true, ...(auto ? { auto: true } : {}) });
  replies[p.id] = replies[p.id].slice(-10);
  return { ok: true, at: msg.at };
}
ipcHandle('check-in', async (_e, ids) => {
  const now = Date.now(), want = Array.isArray(ids) && ids.length ? new Set(ids.map(String)) : null;
  const list = projects.filter(p => (want ? want.has(p.id) : isStale(p, now)) && p.done !== true);
  if (!list.length) return { ok: true, sent: 0, failed: 0 };
  let sent = 0, failed = 0, error = '';
  for (const p of list) { const r = await checkIn(p, false); if (r.ok) sent++; else { failed++; error = r.error; } }
  saveSettings(); sendStatus();
  return { ok: sent > 0, sent, failed, error };
});
// Once per quiet spell: a project that went stale in the last day and has not been asked since its last report.
// Not while Claude usage is out (nobody can answer) and never for one that is waiting on you.
let autoBusy = false;
async function autoCheckIn() {
  if (!settings.autoCheck || autoBusy || (power && Date.now() < power.until)) return;
  const now = Date.now();
  const due = projects.filter(p => isStale(p, now) && now - (Date.parse(p.updated) || 0) < 24 * 36e5 && lastCheck(p.id) < (Date.parse(p.updated) || 0));
  if (!due.length) return;
  autoBusy = true;
  try { let any = false; for (const p of due) if ((await checkIn(p, true)).ok) any = true; if (any) { saveSettings(); sendStatus(); } }
  finally { autoBusy = false; }
}

// A reply is typed words, or a tap on one of a decision's options (`choice` = its key), with optional words after it.
async function sendReply(id, text, how, choice) {
  id = String(id || ''); text = String(text || '').trim().slice(0, 4000);
  const p = projects.find(x => x.id === id);
  if (!p) return { ok: false, error: 'That project is not reporting.' };
  if (!/^[a-z0-9-]{1,60}$/.test(id)) return { ok: false, error: `This project's id ("${id.slice(0, 60)}") has characters Fleet cannot reply to. Ask its Claude to use only a-z, 0-9 and - in its id. Copy and open chat still works.` };
  let opt = null;
  if (choice != null && choice !== '') {
    const d = core.cleanDecision(p.decision);
    opt = d && d.options.find(o => o.key === String(choice));
    if (!opt) return { ok: false, error: 'That choice is no longer on offer: the question has changed.' };
  }
  if (!text && !opt) return { ok: false, error: 'Type a message first.' };
  const msg = { text: opt ? core.choiceText(opt) + (text ? '. ' + text : '') : text, at: new Date().toISOString(), ...(opt ? { choice: opt.key } : {}) };
  const out = { ok: true, saved: '', handed: '', at: msg.at };
  let local = false;
  if (how !== 'paste' && hasLocal(p.id)) { try { saveReplyLocal(p, msg); local = true; } catch {} }
  if (how !== 'paste') {
    try {
      if (!/^[\w.-]+\/[\w.-]+$/.test(String(settings.repo || ''))) throw new Error('no status repo set');
      await saveReplyGitHub(p, msg);
      out.saved = 'github';
    } catch (e) {
      const dir = driveDir();
      if (dir) { try { saveReplyDrive(dir, p, msg); out.saved = 'drive'; } catch {} }
      if (!out.saved) out.error = String(e.message || e);
    }
    if (local) { out.saved = 'local'; delete out.error; }
  }
  const active = !isWaiting(p) && p.done !== true && Date.now() - (Date.parse(p.updated) || 0) < (Number(settings.staleMinutes) || 45) * 60000;
  if (how === 'paste' || (how !== 'auto' && (!out.saved || (!active && !listening(p))))) {   // 'auto': a tap from the phone never opens a chat on this PC
    const url = chatOf(p);
    if (url) { clipboard.writeText(msg.text); openChat(url); out.handed = 'chat'; }
    else if (!out.saved) return { ok: false, error: 'Could not save it (' + (out.error || 'no GitHub or Drive') + ') and this project has no chat link.' };
  }
  (replies[id] = replies[id] || []).push({ text: msg.text, at: msg.at, via: out.handed || out.saved, ...(opt ? { choice: opt.key } : {}) });
  replies[id] = replies[id].slice(-10);
  saveSettings(); sendStatus();
  return out;
}
ipcHandle('send-reply', (_e, id, text, how, choice) => sendReply(id, text, how, choice));
ipcOn('open-chat', (_e, id) => { const p = projects.find(x => x.id === id), url = p && chatOf(p); if (url) openChat(url); });
ipcOn('snooze', (_e, id, text, minutes) => {
  const m = [15, 60].includes(Number(minutes)) ? Number(minutes) : 15;
  snoozed[String(id)] = { text: String(text || ''), until: Date.now() + m * 60000 };
  saveSettings(); sendStatus();
});
ipcOn('install-update', installUpdate);
ipcOn('seen-updated', () => { justUpdated = null; sendStatus(); });
ipcOn('set-mute', (_e, on) => { settings.sound = !on; saveSettings(); sendStatus(true); });
ipcOn('set-power', (_e, until) => {
  const t = Number(until), now = Date.now();
  if (!until) power = null;
  else if (t > now && t < now + 8 * 864e5) power = { until: t, since: now, source: 'manual' };
  saveSettings(); sendStatus();
});
ipcOn('power-hint-no', (_e, since) => { powerHintSeen = String(since || ''); saveSettings(); sendStatus(); });
// GitHub sign-in from Options: check the token can read the status repo, then keep it encrypted (Windows DPAPI).
ipcHandle('set-token', async (_e, t) => {
  t = String(t || '').trim();
  if (!/^(gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,}$/.test(t)) return { ok: false, error: 'That does not look like a GitHub token.' };
  const r = await net.fetch(`https://api.github.com/repos/${settings.repo}/contents/status?ref=main`, { headers: { Authorization: 'Bearer ' + t, 'User-Agent': 'fleet-bridge-status' } }).catch(e => ({ ok: false, status: String(e.message) }));
  if (!r.ok) return { ok: false, error: 'GitHub refused it (' + r.status + '). It needs read access to ' + settings.repo + ' (and write access for Remove from fleet).' };
  if (!(await encryptionOK())) return { ok: false, error: 'Windows could not encrypt it, so it was not saved.' };
  fs.mkdirSync(path.dirname(tokenFile()), { recursive: true });
  fs.writeFileSync(tokenFile(), safeStorage.encryptStringAsync ? await safeStorage.encryptStringAsync(t) : safeStorage.encryptString(t));
  token = t; signIn = 'token from Options'; poll();
  return { ok: true };
});
ipcHandle('chat-target', async () => { claudeSeen = 0; const ok = settings.openChatIn !== 'browser' && await hasClaudeApp(); return { app: ok, how: claudeHow, browser: settings.openChatIn === 'browser' }; });
ipcHandle('sign-in-state', async () => { try { await getToken(); return { ok: true, how: signIn || 'signed in' }; } catch (e) { return { ok: false, error: String(e.message || e) }; } });
ipcHandle('test-push', async (_e, kind) => { if (!settings.pushTopic) return { ok: false, error: 'Set a topic first.' };
  const phone = /^https:\/\/[^\s]+\/$/.test(String(settings.phoneUrl)) ? settings.phoneUrl : DEFAULTS.phoneUrl;
  const msg = kind === 'phone'
    ? { id: 'phone', name: 'Fleet phone app', title: 'Fleet on your phone', body: 'Tap to open Fleet, then Add to Home Screen and sign in.', link: phone + (/^[\w.-]+\/[\w.-]+$/.test(String(settings.repo)) ? '#setup=' + settings.repo : '') }
    : { id: 'test', name: 'Fleet test', waiting: 'This is a test alert from Fleet.' };
  try { await pushToPhone(msg); return { ok: true }; } catch (e) { return { ok: false, error: String(e.message || e) }; } });
ipcOn('hide', () => win && win.hide());
ipcOn('quit', () => { quitting = true; app.quit(); });

// ---------- app lifecycle ----------
// Chromium won't play sound before a click on the page; this app often starts hidden in the tray, so allow it.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', showMain);
  // Fleet's windows only ever show its own pages: any other navigation is stopped, and no webview can be attached.
  app.on('web-contents-created', (_e, wc) => {
    wc.on('will-navigate', (e, url) => { if (!ownPage(url)) e.preventDefault(); });
    wc.on('will-attach-webview', e => e.preventDefault());
  });
  app.setAppUserModelId('com.safetydav3.fleetstatus');
  app.whenReady().then(() => {
    loadSettings();
    if (settings.lastVersion && newer(app.getVersion(), settings.lastVersion)) justUpdated = { from: settings.lastVersion, to: app.getVersion() };
    if (settings.lastVersion !== app.getVersion()) { settings.lastVersion = app.getVersion(); saveSettings(); }
    const hidden = process.argv.includes('--hidden') || settings.startHidden;
    buildTray();
    createMain(hidden);
    applySettings();
    poll();
  });
  app.on('before-quit', () => { quitting = true; });
  app.on('window-all-closed', e => { /* stay alive in the tray */ });
}
