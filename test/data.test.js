// The parts of Fleet that keep or delete data: replies, the startup tidy-up, the Drive tidy-up, saving settings,
// the saved sign-in, the update check and who may use the bridge. Drives main.js with a stand-in for Electron,
// the GitHub CLI and a GitHub repo kept in memory. Nothing touches the network.
// Run: node test/data.test.js
const Module = require('module'), path = require('path'), fs = require('fs'), os = require('os'), assert = require('assert'), crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fleet-data-'));
const userData = path.join(tmp, 'userData'), home = path.join(tmp, 'home');
const autoDrive = path.join(home, 'My Drive', 'Fleet status');   // where Fleet finds the Drive folder by itself
fs.mkdirSync(userData, { recursive: true }); fs.mkdirSync(autoDrive, { recursive: true });
process.env.HOME = home; process.env.USERPROFILE = home;

// ---- a GitHub repo in memory ----
const repo = {};            // path -> { text, sha }
let ghDown = false, refuseAll = false;
const sha = t => crypto.createHash('sha1').update(t).digest('hex');
const put = (p, text) => { repo[p] = { text, sha: sha(text) }; };
const res = (status, body, raw) => ({ status, ok: status >= 200 && status < 300, headers: { get: () => null },
  json: async () => body, text: async () => (raw != null ? raw : JSON.stringify(body)) });
const pushes = [];
async function fakeFetch(url, o = {}) {
  if (/^https:\/\/ntfy\.sh\//.test(String(url))) { pushes.push({ url: String(url), ...o }); return res(200, {}); }
  const m = String(url).match(/^https:\/\/api\.github\.com\/repos\/o\/r\/contents\/([^?]*)/);
  if (!m) return res(404, { message: 'Not Found' });
  if (refuseAll) return res(401, { message: 'Bad credentials' });
  const p = decodeURIComponent(m[1]), method = o.method || 'GET';
  if (p === 'status') { if (ghDown) throw new Error('getaddrinfo ENOTFOUND api.github.com');
    return res(200, Object.keys(repo).filter(k => /^status\/[^/]+\.json$/.test(k)).map(k => ({ name: k.slice(7), sha: repo[k].sha }))); }
  if (method === 'GET') {
    if (!repo[p]) return res(404, { message: 'Not Found' });
    if (/raw/.test(o.headers && o.headers.Accept)) return res(200, null, repo[p].text);
    return res(200, { sha: repo[p].sha, content: Buffer.from(repo[p].text).toString('base64') });
  }
  if (method === 'PUT') {
    const b = JSON.parse(o.body);
    if (repo[p] && b.sha !== repo[p].sha) return res(409, { message: 'conflict' });
    if (!repo[p] && b.sha) return res(422, { message: 'sha given for a new file' });
    put(p, Buffer.from(b.content, 'base64').toString('utf8'));
    return res(200, {});
  }
  return res(404, {});
}

// ---- a stand-in for Electron and the GitHub CLI ----
const handlers = {}, listeners = {};
let cliWorks = true;
const electron = {
  app: { getPath: () => userData, getVersion: () => '1.10.0', isPackaged: false, setLoginItemSettings() {}, commandLine: { appendSwitch() {} },
    requestSingleInstanceLock: () => false, getApplicationNameForProtocol: () => '', on() {}, setAppUserModelId() {}, whenReady: () => ({ then() {} }), quit() {} },
  BrowserWindow: function () { return null; }, Tray: function () { return {}; }, Menu: { buildFromTemplate: () => ({}) },
  Notification: Object.assign(function () { return { on() {}, show() {} }; }, { isSupported: () => false }),
  ipcMain: { handle: (ch, f) => { handlers[ch] = f; }, on: (ch, f) => { listeners[ch] = f; } },
  nativeImage: { createFromPath: () => ({}) }, shell: { openExternal: async () => {} }, screen: { getAllDisplays: () => [] }, clipboard: { writeText() {} },
  safeStorage: { isEncryptionAvailable: () => true, encryptString: t => Buffer.from('enc:' + t), decryptString: b => String(b).slice(4) },
  net: { fetch: fakeFetch },
};
const childProcess = { ...require('child_process'),
  execFile: (cmd, args, opts, cb) => { if (/gh(\.exe)?$/.test(cmd) && args[0] === 'auth') return cliWorks ? cb(null, 'gho_fromcli\n', '') : cb(new Error('gh: not found'), '', 'gh: not found'); cb(new Error('not here'), '', ''); },
  spawn: () => ({ unref() {} }) };
const load = Module._load;
Module._load = (r, ...a) => (r === 'electron' ? electron : r === 'child_process' ? childProcess : load(r, ...a));
const src = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8') + `
module.exports = { core, fixTheme, pushToPhone, pollOnce, driveDocs, replyRecord, checkInstaller, writeSafe, ownPage, api, settings: () => settings, setProjects: p => { projects = p; },
  acked: () => acked, setAcked: a => { acked = a; }, marked: () => marked, setMarked: m => { marked = m; }, tokenFile, resetToken: () => { token = ''; } };`;
const m = new Module(path.join(ROOT, 'main.js'));
m.filename = m.id; m.paths = Module._nodeModulePaths(ROOT); m._compile(src, m.filename);
const M = m.exports, S = M.settings();
S.checkUpdates = false; S.sound = false; S.notifications = false;   // no window or sound in this test

const fleet = { senderFrame: { url: 'file:///C:/Users/x/AppData/Local/Programs/Fleet%20bridge%20status/resources/app.asar/renderer/index.html#bench/reply' } };
const stranger = { senderFrame: { url: 'https://example.com/' } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let passed = 0;
const ok = (cond, what) => { assert.ok(cond, what); passed++; };
const iso = (minsAgo = 0) => new Date(Date.now() - minsAgo * 60000).toISOString();
const json = o => JSON.stringify(o, null, 2);

(async () => {
  // ---- the bridge answers only Fleet's own pages ----
  ok(M.ownPage(fleet.senderFrame.url), 'Fleet\'s window page is its own');
  ok(M.ownPage('file:///home/x/fleet/renderer/options.html'), 'the Options page is its own');
  ok(!M.ownPage('https://example.com/renderer/index.html') && !M.ownPage('file:///C:/evil.html'), 'a web page or another file is not');
  await assert.rejects(() => handlers['send-reply'](stranger, 'bench', 'hi'), /not a Fleet page/); passed++;

  // ---- BUG-01: a second reply before Claude reads the first keeps both ----
  S.repo = 'o/r';
  const bench = { id: 'bench', name: 'Bench', updated: iso(1), reply_seen: '' };
  M.setProjects([bench]);
  let r = await handlers['send-reply'](fleet, 'bench', 'Go with option B');
  ok(r.ok && r.saved === 'github', 'first reply saved to GitHub');
  await sleep(5);
  r = await handlers['send-reply'](fleet, 'bench', 'and make the button blue');
  let rec = JSON.parse(repo['replies/bench.json'].text);
  ok(rec.messages.length === 2 && rec.messages[0].text === 'Go with option B', 'both replies are kept, oldest first');
  ok(rec.text === 'Go with option B\n\nand make the button blue' && rec.at === rec.messages[1].at, '`text` carries both, `at` is the newest');
  // Claude read the first two (reply_seen = the newest it saw): the next reply stands alone
  bench.reply_seen = rec.at; await sleep(5);
  await handlers['send-reply'](fleet, 'bench', 'Ship it');
  rec = JSON.parse(repo['replies/bench.json'].text);
  ok(rec.messages.length === 1 && rec.text === 'Ship it', 'replies Claude has read are dropped');
  // a reply file from an older Fleet (no messages list) still counts as one unread message
  put('replies/bench.json', json({ id: 'bench', text: 'Old style', at: iso(0), from: 'Fleet' })); bench.reply_seen = ''; await sleep(5);
  await handlers['send-reply'](fleet, 'bench', 'New style');
  rec = JSON.parse(repo['replies/bench.json'].text);
  ok(rec.messages.map(x => x.text).join('|') === 'Old style|New style', 'an old single reply is carried into the list');
  // GitHub not set up: the Drive folder keeps the list the same way
  S.repo = ''; bench.reply_seen = '';
  await handlers['send-reply'](fleet, 'bench', 'One'); await sleep(5);
  r = await handlers['send-reply'](fleet, 'bench', 'Two');
  rec = JSON.parse(fs.readFileSync(path.join(autoDrive, 'bench.reply.json'), 'utf8'));
  ok(r.saved === 'drive' && rec.messages.length === 2, 'Drive replies keep every unread message too');
  // an id Fleet cannot write a reply file for says why
  M.setProjects([{ id: 'Bench_2', updated: iso(1) }]);
  r = await handlers['send-reply'](fleet, 'Bench_2', 'hi');
  ok(!r.ok && /a-z, 0-9 and -/.test(r.error), 'a bad id is explained, not "not reporting"');

  // ---- decisions: a tap sends the option's key and words; an option that is no longer offered is refused ----
  S.repo = 'o/r'; delete repo['replies/pick.json'];
  const pick = { id: 'pick', updated: iso(1), waiting: 'Which?', listening: true, decision: { q: 'Which?', options: [{ key: 'A', label: 'Slider' }, { key: 'B', label: 'Button' }] } };
  M.setProjects([pick]);
  r = await handlers['send-reply'](fleet, 'pick', '', '', 'B');
  rec = JSON.parse(repo['replies/pick.json'].text);
  ok(r.ok && rec.text === 'B: Button' && rec.messages[0].choice === 'B', 'a tap on B saves "B: Button" with choice B');
  await sleep(5); r = await handlers['send-reply'](fleet, 'pick', 'but make it blue', '', 'A');
  rec = JSON.parse(repo['replies/pick.json'].text);
  ok(rec.messages[1].text === 'A: Slider. but make it blue' && rec.messages.length === 2, 'a choice can carry a note, and a change of mind is kept in order');
  r = await handlers['send-reply'](fleet, 'pick', '', '', 'C');
  ok(!r.ok && /no longer on offer/.test(r.error), 'a choice that is not offered is refused');

  // ---- phone alerts: a tap opens the phone app at that project; a decision says so without its words ----
  S.pushTopic = 'fleet-test-topic-123'; S.pushDetail = false; S.pushOpens = 'phone';
  await M.pushToPhone(pick);
  let ph = pushes.pop();
  ok(ph.headers.Click === 'https://safetydav3.github.io/fleet-bridge/#pick' && /decision is waiting/.test(ph.body) && !/Slider/.test(ph.body), 'the alert opens the phone app at the project, and keeps the options on the PC');
  S.pushDetail = true; await M.pushToPhone(pick); ph = pushes.pop();
  ok(/A: Slider · B: Button/.test(ph.body), 'with detail on, the options go along');
  S.pushOpens = 'chat'; S.pushDetail = false; await M.pushToPhone({ ...pick, chat: 'https://claude.ai/code/session_x' }); ph = pushes.pop();
  ok(!ph.headers.Click, 'set to the chat, with detail off: no link at all');
  r = await handlers['test-push'](fleet, 'phone'); ph = pushes.pop();
  ok(r.ok && ph.headers.Click === 'https://safetydav3.github.io/fleet-bridge/#setup=o/r', 'Send the link to my phone opens the phone app ready to set up');
  S.pushTopic = ''; S.pushOpens = 'phone';

  // ---- BUG-03: the Drive tidy-up removes only Drive's own duplicate copies ----
  for (const f of fs.readdirSync(autoDrive)) fs.unlinkSync(path.join(autoDrive, f));
  fs.writeFileSync(path.join(autoDrive, 'woodbench.json'), json({ id: 'woodbench', updated: iso(1) }));
  fs.writeFileSync(path.join(autoDrive, 'woodbench (1).json'), json({ id: 'woodbench', updated: iso(30) }));
  fs.writeFileSync(path.join(autoDrive, 'alpha.json'), json({ id: 'shared', updated: iso(1) }));
  fs.writeFileSync(path.join(autoDrive, 'beta.json'), json({ id: 'shared', updated: iso(20) }));
  S.driveFolder = '';
  let d = M.driveDocs();
  let left = fs.readdirSync(autoDrive).sort().join('|');
  ok(d.dir === autoDrive && left === 'alpha.json|beta.json|woodbench.json', 'only "woodbench (1).json" was tidied up (' + left + ')');
  const own = path.join(tmp, 'my-folder'); fs.mkdirSync(own);
  fs.writeFileSync(path.join(own, 'data.json'), json({ updated: iso(1) }));
  fs.writeFileSync(path.join(own, 'data (1).json'), json({ updated: iso(30) }));
  S.driveFolder = own; M.driveDocs();
  ok(fs.readdirSync(own).length === 2, 'nothing is deleted in a folder set by hand in Options');
  S.driveFolder = '';

  // ---- BUG-02: a start with GitHub down does not forget what you closed ----
  for (const f of fs.readdirSync(autoDrive)) fs.unlinkSync(path.join(autoDrive, f));
  fs.writeFileSync(path.join(autoDrive, 'drv.json'), json({ id: 'drv', updated: iso(1) }));
  put('status/gh1.json', json({ id: 'gh1', updated: iso(1), waiting: 'Pick one' }));
  S.repo = 'o/r'; M.setAcked({ gh1: 'Pick one' }); M.setMarked({ gh1: 'x' });
  ghDown = true; await M.pollOnce();
  ok(M.acked().gh1 === 'Pick one' && M.marked().gh1 === 'x', 'GitHub down at start: closed alerts and marks are kept');
  ghDown = false; await M.pollOnce();
  ok(M.acked().gh1 === 'Pick one', 'GitHub back: still kept, the project is there');
  delete repo['status/gh1.json']; await M.pollOnce();
  ok(!('gh1' in M.acked()), 'a project that is really gone is tidied up');

  // ---- CODE-03: a refused sign-in does not throw away the saved token ----
  fs.writeFileSync(M.tokenFile(), Buffer.from('enc:github_pat_saved'));
  M.resetToken(); refuseAll = true; cliWorks = false;
  await assert.rejects(() => M.api('repos/o/r/contents/status?ref=main'));
  ok(fs.existsSync(M.tokenFile()), 'the saved token is still there after a 401 with no GitHub CLI');
  refuseAll = false; cliWorks = true;

  // ---- SEC-02: an installer runs only with a matching checksum ----
  const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(1.2e6)]);
  const good = 'sha256:' + crypto.createHash('sha256').update(exe).digest('hex');
  assert.throws(() => M.checkInstaller(exe, ''), /no checksum/);
  assert.throws(() => M.checkInstaller(exe, 'sha256:' + '0'.repeat(64)), /does not match/);
  assert.throws(() => M.checkInstaller(Buffer.from('hello'), good), /not an installer/);
  M.checkInstaller(exe, good);
  passed++;

  // ---- themes: settings from before 2.1 carry over; a bad pair falls back to the theme's first colour ----
  const ft = (theme, color) => { const t = M.fixTheme({ theme, color }); return t.theme + '/' + t.color; };
  ok(ft('supercar', 'classic') === 'cockpit/rosso' && ft('deep', 'classic') === 'bridge/deep' && ft('daylight', 'x') === 'bridge/daylight' && ft('minimal', 'classic') === 'minimal/dark', 'old themes carry over');
  ok(ft('mission', 'amber') === 'mission/amber' && ft('andon', 'rosso') === 'andon/dark' && ft('nonsense', 'x') === 'bridge/classic', 'a bad theme or colour falls back');

  // ---- CODE-02: settings are swapped in whole ----
  const f = path.join(tmp, 'settings.json');
  M.writeSafe(f, '{"a":1}'); M.writeSafe(f, '{"a":2}');
  ok(JSON.parse(fs.readFileSync(f, 'utf8')).a === 2 && !fs.existsSync(f + '.tmp'), 'the new file replaces the old one and no .tmp is left');

  // ---- ETAs you can trust: the book learns how each project's ETAs land ----
  { const c = require(path.join(ROOT, 'docs', 'fleet-core.js')), b = c.etaNewBook(), T0 = Date.parse('2026-12-08T10:00:00Z'), T = m => new Date(T0 + m * 60000).toISOString();
    // a job promised in 2 h, re-promised, done in 1 h: ratio 0.5
    c.etaTrack(b, { id: 'w', updated: T(0), building: '1.2', eta: T(120) });
    c.etaTrack(b, { id: 'w', updated: T(30), building: '1.2', eta: T(120) });
    const f = c.etaTrack(b, { id: 'w', updated: T(60), live: '1.2', building: '1.3', eta: T(100) });
    ok(f && f.ratio === 0.5 && f.key === '1.2' && b.open.w && b.open.w.key === '1.3', 'a release going live finishes its job (ratio ' + (f && f.ratio) + ') and opens the next');
    c.etaTrack(b, { id: 'w', updated: T(70), building: 'something else', eta: T(200) });
    ok(b.open.w.key === 'something else' && b.done.length === 1, 'a change of target is a new plan, not a finish');
    // two more jobs that ran late, then the stats
    for (const [s, e, end] of [[300, 360, 420], [500, 530, 560]]) { c.etaTrack(b, { id: 'w', updated: T(s), building: 'v' + s, eta: T(e) }); c.etaTrack(b, { id: 'w', updated: T(end), live: 'v' + s, done: true }); }
    const st = c.etaStats(b, 'w');
    ok(st && st.own && st.n === 3 && st.factor > 1.9 && st.factor < 2.1, 'three jobs: the project\'s own habit (' + (st && st.factor.toFixed(2)) + 'x)');
    ok(c.etaStats(b, 'new') === null, 'fewer than 5 jobs across the fleet: no guess for a new project');
    const L = c.etaLikely({ factor: 0.5, lo: 0.4, hi: 0.8 }, T0, T0 + 120 * 60000, T0);
    ok(L && L.at === T0 + 60 * 60000 && L.lo < L.at && L.hi > L.at, 'a project that finishes in half the time: likely at half the promise');
    ok(c.etaLikely({ factor: 0.5, lo: 0.4, hi: 0.8 }, T0, T0 + 120 * 60000, T0 + 90 * 60000).at === T0 + 90 * 60000, 'never likely in the past');
    ok(/early/.test(c.etaHabit({ factor: 0.5 })) && /late/.test(c.etaHabit({ factor: 1.6 })) && c.etaHabit({ factor: 1 }) === 'usually on time', 'the habit in words');
    // Fleet's own ETA from the pace of the reports
    const H = [{ at: T(0), pct: 90, done: true }, { at: T(10), pct: 10 }, { at: T(30), pct: 30 }, { at: T(50), pct: 50 }];
    const pc = c.etaPace(H, 50, T(50));
    ok(pc && pc.at === Date.parse(T(100)) && pc.p0 === 10, 'at 1% a minute, 50% done means about 50 more minutes; the last job is not counted');
    ok(c.etaPace(H, 50, T(51)) && c.etaPace([{ at: T(49), pct: 40 }], 50, T(50)) === null, 'two minutes of reports is too few to tell a pace');
    ok(c.etaPace(H, 100, T(50)) === null && c.etaPace(H, 0, T(50)) === null && c.etaPace([{ at: T(0), pct: 50 }], 50, T(30)) === null, 'nothing to say at 0%, at 100% or when it has not moved');
    // tiny promises are not counted (a 2-minute ETA tells nothing)
    const b2 = c.etaNewBook(); c.etaTrack(b2, { id: 'x', updated: T(0), building: 'q', eta: T(2) }); c.etaTrack(b2, { id: 'x', updated: T(30), done: true });
    ok(b2.done.length === 0, 'a promise under 5 minutes is not a measure');
  }

  console.log('data: ' + passed + ' checks passed');
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(0);
})().catch(e => { console.error('FAIL: ' + (e && e.stack || e)); process.exit(1); });
